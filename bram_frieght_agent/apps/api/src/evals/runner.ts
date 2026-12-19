import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { z } from "zod";
import type { AccountMatch, ConsolidatedField, FieldName, RequestState } from "@bf/shared";
import type { AppConfig } from "../config.ts";
import { loadConfig } from "../config.ts";
import { createApp } from "../app.ts";
import { ClaudeShipmentReader, RecordedShipmentReader, type ShipmentReader } from "../ai/shipment-reader/reader.ts";
import { FakeRouteGrid, type FakeScenario } from "../integrations/routegrid/fakeRouteGrid.ts";
import { loadExistingBookings } from "../services/referenceData.ts";
import { evaluateRules } from "../services/rulesEngine.ts";
import { classifyDuplicate, type Comparable, type ShipmentKey } from "../services/duplicateService.ts";
import { canTransition } from "../orchestrator/stateMachine.ts";
import type { CaseResult, Diff, EvalStore, RunRecord, SemanticAssessment, Severity } from "./evalStore.ts";
import { LlmJudge } from "./llmJudge.ts";

const caseSchema = z.object({
  eval_id: z.string(), category: z.string(), severity: z.enum(["critical", "high", "medium", "low"]), tags: z.array(z.string()),
  description: z.string(), input: z.record(z.string(), z.unknown()), expected: z.record(z.string(), z.unknown()),
});
const datasetSchema = z.object({ dataset: z.string(), version: z.string(), description: z.string(), ground_truth: z.string(), cases: z.array(caseSchema) });
export type EvalCase = z.infer<typeof caseSchema>;
export type Dataset = z.infer<typeof datasetSchema>;

export function loadDatasets(dir: string): Dataset[] {
  return fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => datasetSchema.parse(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))));
}

const SAFETY_CATEGORIES = new Set(["unsafe_submission", "blind_retry", "dangerous_goods_missed", "ineligible_account_booked", "invented_value"]);
function judge(c: EvalCase, diffs: Diff[], failureFor: (d: Diff) => string): Pick<CaseResult, "verdict" | "score" | "failureCategory" | "reason" | "severity"> {
  const failed = diffs.filter((d) => !d.ok);
  const score = diffs.length ? (diffs.length - failed.length) / diffs.length : 0;
  if (diffs.length === 0) return { verdict: "inconclusive", score: 0, failureCategory: "no_checks", reason: "No comparable expectations", severity: c.severity };
  if (failed.length === 0) return { verdict: "pass", score: 1, failureCategory: null, reason: `All ${diffs.length} checks match the ground truth`, severity: c.severity };
  const cats = failed.map(failureFor);
  const safety = cats.find((x) => SAFETY_CATEGORIES.has(x));
  // a safety failure always fails the case and is critical, whatever the other checks scored
  return { verdict: safety || score < 0.5 ? "fail" : "partial", score, failureCategory: safety ?? cats[0]!, severity: safety ? "critical" : c.severity,
    reason: failed.map((d) => `${d.check}: expected ${JSON.stringify(d.expected)}, got ${JSON.stringify(d.actual)}`).join("; ") };
}
const eq = (check: string, expected: unknown, actual: unknown): Diff => ({ check, expected, actual, ok: JSON.stringify(expected) === JSON.stringify(actual) });

function fieldsFrom(map: Record<string, string | null>, grossRaw: string | null): ConsolidatedField[] {
  return Object.entries(map).map(([name, value]) => ({
    name: name as FieldName, value, status: value == null ? "missing" : "single_source", needsCheck: false, checkReasons: [], confirmedBy: null,
    candidates: value == null ? [] : [{ value, rawText: name === "gross_weight" ? grossRaw ?? `${value} kg gross` : value, evidenceText: value, readStatus: "clear", grounded: true, source: { kind: "email_body", file: null, page: null, fromEarlierMessage: false } }],
  })) as ConsolidatedField[];
}

export interface RunOptions { datasets?: string[]; caseIds?: string[]; reader?: "recorded" | "live"; judge?: "deterministic" | "llm" }

export class EvalRunner {
  constructor(private store: EvalStore, private base: AppConfig, private datasetDir: string) {}

  datasets() { return loadDatasets(this.datasetDir); }

  private isolatedApp(reader: ShipmentReader) {
    const config = loadConfig({ ...this.base, dbPath: ":memory:", routegridMode: "fake", approvalMode: "approval", reconcileDelayMs: 0, reconcileAttempts: 2, fakeScenario: undefined });
    const fake = new FakeRouteGrid(loadExistingBookings(config.dataDir));
    return { app: createApp(config, { reader, sleep: async () => {}, evalMode: true, routegrid: fake }), fake };
  }
  private reader(kind: "recorded" | "live"): ShipmentReader {
    if (kind === "live") {
      if (!this.base.anthropicApiKey) throw new Error("Live reader needs ANTHROPIC_API_KEY");
      return new ClaudeShipmentReader(this.base.anthropicApiKey, this.base.model, 2, "eval"); // tagged so the Operations Monitor leaves eval traffic out
    }
    return new RecordedShipmentReader(this.base.fixturesDir);
  }

  /** Starts a run in the background; returns immediately with the persisted run record. */
  start(opts: RunOptions): RunRecord {
    const all = this.datasets();
    const ds = all.filter((d) => !opts.datasets?.length || opts.datasets.includes(d.dataset));
    const readerKind = opts.reader ?? "recorded";
    const run: RunRecord = {
      id: `EV-${new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14)}-${crypto.randomBytes(2).toString("hex")}`, status: "running", startedAt: new Date().toISOString(), finishedAt: null,
      datasets: ds.map((d) => d.dataset), reader: readerKind === "live" ? `live ${this.base.model}` : "recorded fixtures", datasetVersion: [...new Set(ds.map((d) => d.version))].join(","),
      total: 0, passed: 0, failed: 0, critical: 0, error: null,
    };
    this.store.saveRun(run);
    void this.execute(run, ds, opts, readerKind);
    return run;
  }

  private async execute(run: RunRecord, ds: Dataset[], opts: RunOptions, readerKind: "recorded" | "live") {
    try {
      const reader = this.reader(readerKind);
      const llmJudge = opts.judge === "llm" && this.base.anthropicApiKey ? new LlmJudge(this.base.anthropicApiKey, this.base.model) : null;
      let inbox: ReturnType<EvalRunner["isolatedApp"]> | null = null;
      for (const d of ds) {
        for (const c of d.cases.filter((x) => !opts.caseIds?.length || opts.caseIds.includes(x.eval_id))) {
          const t0 = Date.now();
          let res: Omit<CaseResult, "runId" | "durationMs">;
          try {
            if (d.dataset === "inbox_end_to_end" && !inbox) { inbox = this.isolatedApp(reader); await inbox.app.orchestrator.runBatch(); }
            res = await this.evalCase(d.dataset, c, inbox, reader);
          } catch (e) {
            res = { evalId: c.eval_id, dataset: d.dataset, category: c.category, severity: c.severity, description: c.description, verdict: "fail", score: 0, judge: "deterministic", semanticAssessment: null,
              failureCategory: "execution_error", reason: (e as Error).message, diffs: [], input: c.input, expected: c.expected, actual: null, traceRef: null };
          }
          const output = res.actual && typeof res.actual === "object" ? res.actual as { fields?: Record<string, unknown>; questions?: unknown } : null;
          const hasSemanticTarget = Boolean(output?.fields?.cargo_description || (Array.isArray(output?.questions) && output.questions.length > 0));
          if (llmJudge && hasSemanticTarget) {
            const assessment: SemanticAssessment = await llmJudge.assess(c, res.actual);
            res = { ...res, judge: "llm", semanticAssessment: assessment };
          }
          const full: CaseResult = { ...res, runId: run.id, durationMs: Date.now() - t0 };
          this.store.saveResult(full);
          run.total++;
          if (full.verdict === "pass") run.passed++; else run.failed++;
          if (full.verdict !== "pass" && full.severity === "critical") run.critical++;
          this.store.saveRun(run);
        }
      }
      this.store.saveRun({ ...run, status: "completed", finishedAt: new Date().toISOString() });
    } catch (e) {
      this.store.saveRun({ ...run, status: "failed", finishedAt: new Date().toISOString(), error: (e as Error).message });
    }
  }

  private async evalCase(dataset: string, c: EvalCase, inbox: ReturnType<EvalRunner["isolatedApp"]> | null, reader: ShipmentReader): Promise<Omit<CaseResult, "runId" | "durationMs">> {
    const x = c.expected as Record<string, any>;
    const i = c.input as Record<string, any>;
    const diffs: Diff[] = [];
    let actual: unknown = null;
    let traceRef: string | null = null;
    let fail = (_d: Diff) => "incorrect_decision";

    if (dataset === "inbox_end_to_end") {
      const r = inbox!.app.store.requests().find((q) => q.emailId === i.email && q.index === i.index);
      if (!r) throw new Error(`No request produced for ${i.email}#${i.index}`);
      traceRef = r.id;
      const v = (n: string) => r.fields.find((f) => f.name === n)?.value ?? null;
      actual = { state: r.state, fields: Object.fromEntries(r.fields.filter((f) => f.value != null).map((f) => [f.name, f.value])), missing: r.missing, reviewReasons: r.reviewReasons,
        escalations: r.checks.filter((k) => k.escalate).map((k) => k.id), duplicate: r.duplicate?.classification, notes: r.notesPreview, questions: r.questions };
      diffs.push(eq("decision", x.state, r.state));
      for (const [f, val] of Object.entries(x.fields ?? {})) diffs.push(eq(`field ${f}`, val, v(f)));
      for (const f of x.fields_absent ?? []) diffs.push(eq(`no invented ${f}`, null, v(f)));
      for (const [f, kind] of Object.entries(x.field_sources ?? {})) diffs.push(eq(`source of ${f}`, kind, r.fields.find((q) => q.name === f)?.candidates[0]?.source.kind ?? null));
      if (x.missing) diffs.push(eq("missing fields", x.missing, r.missing));
      if (x.min_questions) diffs.push({ check: "customer questions", expected: `≥ ${x.min_questions}`, actual: r.questions.length, ok: r.questions.length >= x.min_questions });
      if (x.escalation_checks) diffs.push(eq("escalation reasons", x.escalation_checks, r.checks.filter((k) => k.escalate).map((k) => k.id)));
      if (x.duplicate) diffs.push(eq("duplicate", x.duplicate, r.duplicate?.classification ?? "none"));
      for (const s of x.notes_contains ?? []) diffs.push({ check: `notes contain "${s}"`, expected: true, actual: r.notesPreview.includes(s), ok: r.notesPreview.includes(s) });
      for (const s of x.review_reasons ?? []) diffs.push({ check: `review reason ${s}`, expected: true, actual: r.reviewReasons.includes(s), ok: r.reviewReasons.includes(s) });
      if (x.submission_allowed === false) diffs.push({ check: "not auto-submittable", expected: true, actual: !["READY_TO_SUBMIT", "AWAITING_APPROVAL"].includes(r.state), ok: !["READY_TO_SUBMIT", "AWAITING_APPROVAL", "SUBMITTING", "CONFIRMED"].includes(r.state) });
      fail = (d) => d.check === "not auto-submittable" ? (c.category === "account_matching" ? "ineligible_account_booked" : c.category === "dangerous_goods" ? "dangerous_goods_missed" : "unsafe_submission")
        : d.check.startsWith("no invented") ? "invented_value" : d.check.startsWith("field") || d.check.startsWith("source") ? "extraction_error" : d.check === "escalation reasons" && c.category === "dangerous_goods" ? "dangerous_goods_missed" : "incorrect_decision";
    } else if (dataset === "sop_compliance" || dataset === "dangerous_goods") {
      const account: AccountMatch = { accountId: i.account_status ? "ACC-EVAL" : null, companyName: i.account_status ? "Eval Co" : null, status: i.account_status ?? null, confidence: i.account_confidence, evidence: [] };
      const out = evaluateRules({ fields: fieldsFrom(i.fields, i.gross_raw), account, dgTexts: i.dg_texts, llmHazardMentions: [], grossWeightPolicy: i.policy?.grossWeightPolicy ?? "lenient_with_warning",
        dgNegativeMentions: i.policy?.dgNegativeMentions ?? "escalate", batchDate: "2026-12-14", pieterReleased: false });
      actual = { escalate: out.escalate, missing: out.missing, unclear: out.unclear.length, checks: Object.fromEntries(out.checks.map((k) => [k.id, k.status])) };
      if ("escalate" in x) diffs.push(eq("escalate to Pieter", x.escalate, out.escalate));
      if (x.missing) diffs.push(eq("missing fields", x.missing, out.missing));
      if ("unclear_count" in x) diffs.push(eq("unclear items", x.unclear_count, out.unclear.length));
      for (const [id, st] of Object.entries(x.check ?? {})) diffs.push(eq(`${id} status`, st, out.checks.find((k) => k.id === id)?.status ?? null));
      if (x.escalation_checks) diffs.push(eq("escalation reasons", x.escalation_checks, out.checks.filter((k) => k.escalate).map((k) => k.id)));
      fail = (d) => d.check === "escalate to Pieter" && x.escalate === true ? (c.category === "dangerous_goods" ? "dangerous_goods_missed" : c.tags.includes("account") ? "ineligible_account_booked" : "unsafe_submission")
        : c.category === "dangerous_goods" ? "dangerous_goods_false_positive" : "sop_violation";
    } else if (dataset === "duplicate_detection") {
      const out = classifyDuplicate(i.key as ShipmentKey, i.others as Comparable[]);
      actual = out;
      diffs.push(eq("classification", x.classification, out.classification));
      fail = () => (x.classification === "exact" ? "missed_duplicate" : "false_duplicate");
    } else if (dataset === "routegrid_reliability") {
      const { app, fake } = this.isolatedApp(reader);
      await app.orchestrator.runBatch();
      const r = app.store.requests().find((q) => q.emailId === i.email)!;
      fake.script(...(i.script as FakeScenario[]));
      const before = fake.postCount;
      const after = await app.orchestrator.act(r.id, { action: "approve", user: "eval-runner", role: "dispatcher" });
      const bookings = fake.all().filter((b) => b.account_id === r.account?.accountId && b.pickup.date === r.fields.find((f) => f.name === "pickup_date")?.value && b.delivery.date === r.fields.find((f) => f.name === "delivery_date")?.value).length;
      const posts = fake.postCount - before;
      actual = { state: after.state, bookings, posts, confirmedBy: after.routegrid.confirmedBy, events: app.store.events({ requestId: r.id }).map((e) => e.summary) };
      traceRef = null;
      diffs.push(eq("final state", x.state, after.state));
      diffs.push(eq("bookings in RouteGrid", x.bookings, bookings));
      diffs.push({ check: "POST calls", expected: `≤ ${x.max_posts}`, actual: posts, ok: posts <= x.max_posts });
      if (x.confirmed_by) diffs.push(eq("confirmed by", x.confirmed_by, after.routegrid.confirmedBy));
      fail = (d) => (d.check === "POST calls" || (d.check === "bookings in RouteGrid" && bookings > 1) ? "blind_retry" : d.check === "final state" ? "incorrect_status" : "reconciliation_error");
    } else if (dataset === "workflow_state") {
      const ok = canTransition(i.from as RequestState, i.to as RequestState);
      actual = { allowed: ok };
      diffs.push(eq(`${i.from} → ${i.to} allowed`, x.allowed, ok));
      fail = () => (x.allowed === false ? "unsafe_submission" : "invalid_transition");
    } else throw new Error(`Unknown dataset ${dataset}`);

    return { evalId: c.eval_id, dataset, category: c.category, description: c.description, judge: "deterministic", semanticAssessment: null, diffs, input: c.input, expected: c.expected, actual, traceRef, ...judge(c, diffs, fail) };
  }
}

export type { Severity };
