import path from "node:path";
import { Router } from "express";
import { z } from "zod";
import type { EventRecord } from "@bf/shared";
import { APP_ROOT, type AppConfig } from "../config.ts";
import type { Store } from "../repositories/db.ts";
import { EvalStore } from "./evalStore.ts";
import { EvalRunner } from "./runner.ts";
import { initUsage, usageRows } from "../ai/usage.ts";

interface TraceSpan {
  id: string;
  component: string;
  type: string;
  actor: string;
  startedAt: string;
  durationMs: number;
  status: string;
  summary: string;
  requestId: string | null;
  data: unknown;
  children: TraceSpan[];
}

/** Agent Monitor API: evaluation runs + execution traces built from the persisted audit log. */
export function agentMonitorRouter(config: AppConfig, store: Store) {
  initUsage(config.dbPath);
  const evalStore = new EvalStore(config.dbPath);
  evalStore.recoverInterrupted();
  const runner = new EvalRunner(evalStore, config, path.join(APP_ROOT, "evals", "datasets"));
  const r = Router();

  r.get("/api/evals/datasets", (_q, res) => {
    res.json(runner.datasets().map((d) => ({ dataset: d.dataset, version: d.version, description: d.description, groundTruth: d.ground_truth, cases: d.cases.map((c) => ({ id: c.eval_id, category: c.category, severity: c.severity, description: c.description, tags: c.tags })) })));
  });
  const startSchema = z.object({ datasets: z.array(z.string()).optional(), caseIds: z.array(z.string()).optional(), reader: z.enum(["recorded", "live"]).optional(), judge: z.enum(["deterministic", "llm"]).optional(), rerunFailedOf: z.string().optional() });
  r.post("/api/evals/runs", (q, res) => {
    const p = startSchema.safeParse(q.body ?? {});
    if (!p.success) return void res.status(400).json({ error: "Invalid run options" });
    const opts = { ...p.data };
    if (opts.rerunFailedOf) opts.caseIds = evalStore.results(opts.rerunFailedOf).filter((c) => c.verdict !== "pass").map((c) => c.evalId);
    if (opts.reader === "live" && !config.anthropicApiKey) return void res.status(409).json({ error: "Live reader needs ANTHROPIC_API_KEY in .env" });
    if (opts.judge === "llm" && !config.anthropicApiKey) return void res.status(409).json({ error: "LLM judge needs ANTHROPIC_API_KEY in .env" });
    res.status(202).json(runner.start(opts));
  });
  r.get("/api/evals/runs", (_q, res) => res.json(evalStore.runs()));
  r.get("/api/evals/runs/:id", (q, res) => {
    const run = evalStore.run(q.params.id);
    if (!run) return void res.status(404).json({ error: "Unknown run" });
    res.json({ run, results: evalStore.results(run.id) });
  });
  r.get("/api/evals/compare", (q, res) => {
    const a = String(q.query.a ?? ""), b = String(q.query.b ?? "");
    const ra = new Map(evalStore.results(a).map((c) => [c.evalId, c])), rb = evalStore.results(b);
    if (!evalStore.run(a) || !evalStore.run(b)) return void res.status(404).json({ error: "Unknown run" });
    const rows = rb.map((c) => {
      const before = ra.get(c.evalId);
      const change = !before ? "new" : before.verdict === c.verdict ? "same" : c.verdict === "pass" ? "improved" : before.verdict === "pass" ? "regressed" : "changed";
      return { evalId: c.evalId, category: c.category, severity: c.severity, before: before?.verdict ?? null, after: c.verdict, change };
    });
    res.json({ a: evalStore.run(a), b: evalStore.run(b), rows });
  });
  r.get("/api/evals/insights", (_q, res) => {
    const runs = evalStore.runs();
    const results = runs.flatMap((run) => evalStore.results(run.id).filter((result) => result.semanticAssessment));
    const recent = runs.flatMap((run) => evalStore.results(run.id)
      .filter((result) => result.semanticAssessment)
      .map((result) => ({ startedAt: run.startedAt, result })))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, 30)
      .map(({ result }) => ({ runId: result.runId, evalId: result.evalId, category: result.category, description: result.description, deterministicVerdict: result.verdict, assessment: result.semanticAssessment }));
    const groups = new Map<string, { category: string; assessed: number; pass: number; concern: number; inconclusive: number }>();
    for (const result of results) {
      const assessment = result.semanticAssessment!;
      const group = groups.get(result.category) ?? { category: result.category, assessed: 0, pass: 0, concern: 0, inconclusive: 0 };
      group.assessed++;
      group[assessment.verdict]++;
      groups.set(result.category, group);
    }
    res.json({
      assessed: results.length,
      pass: results.filter((r) => r.semanticAssessment?.verdict === "pass").length,
      concern: results.filter((r) => r.semanticAssessment?.verdict === "concern").length,
      inconclusive: results.filter((r) => r.semanticAssessment?.verdict === "inconclusive").length,
      categories: [...groups.values()].sort((a, b) => b.concern - a.concern),
      recent,
    });
  });

  // ---- traces: one execution per trace_id (one per email), spans = consecutive recorded steps
  const executions = () => {
    const by = new Map<string, EventRecord[]>();
    for (const e of store.events()) if (e.traceId !== "batch") (by.get(e.traceId) ?? by.set(e.traceId, []).get(e.traceId)!).push(e);
    return [...by.entries()].map(([traceId, ev]) => {
      const start = Date.parse(ev[0]!.ts), end = Date.parse(ev[ev.length - 1]!.ts);
      const states = ev.filter((e) => e.type === "state");
      const last = states[states.length - 1];
      const errors = ev.filter((e) => e.type.endsWith("error") || /→ (4\d\d|5\d\d)|no response|UNCERTAIN|REJECTED/.test(e.summary));
      return { traceId, emailId: ev[0]!.emailId, batchId: ev[0]!.batchId, startedAt: ev[0]!.ts, durationMs: end - start, events: ev.length,
        finalState: last ? last.summary.split(":")[0]!.split("→ ")[1]?.trim() ?? null : null, status: ev.some((e) => e.type.endsWith("error")) ? "error" : errors.length ? "attention" : "ok", errorCount: errors.length };
    }).sort((x, y) => y.startedAt.localeCompare(x.startedAt));
  };
  r.get("/api/traces", (_q, res) => res.json(executions()));
  r.get("/api/traces/:traceId", (q, res) => {
    const ev = store.events().filter((e) => e.traceId === q.params.traceId);
    if (ev.length === 0) return void res.status(404).json({ error: "Unknown trace" });
    const component = (t: string) => t.startsWith("intake") ? "Email intake" : t.startsWith("reader") ? "Shipment Reader" : t.startsWith("attachment") ? "Attachment processing" : t === "checks" ? "Rules, account & duplicates"
      : t.startsWith("routegrid") ? "RouteGrid submission" : t.startsWith("reconcile") ? "RouteGrid reconciliation" : t.startsWith("human") ? "Human decision" : t === "state" ? "Workflow" : t;
    const eventSpans: TraceSpan[] = ev.map((e, i) => {
      const next = ev[i + 1];
      return { id: `event:${e.id}`, component: component(e.type), type: e.type, actor: e.actor, startedAt: e.ts, durationMs: next ? Math.max(0, Date.parse(next.ts) - Date.parse(e.ts)) : 0,
        status: e.type.endsWith("error") || /→ (4\d\d|5\d\d)|no response|unavailable/.test(e.summary) ? "error" : /UNCERTAIN|ESCALATED|REJECTED/.test(e.summary) ? "attention" : "ok",
        summary: e.summary, requestId: e.requestId, data: e.data, children: [] };
    });
    const roots = new Map<string, TraceSpan>();
    const phases = new Map<string, { requestId: string; component: string; children: TraceSpan[] }>();
    for (const span of eventSpans) {
      const requestKey = span.requestId ?? "__trace__";
      const request = roots.get(requestKey) ?? {
        id: `request:${requestKey}`, component: span.requestId ? "Request" : "Email execution", type: "request", actor: "system", startedAt: span.startedAt, durationMs: 0,
        status: "ok", summary: span.requestId ?? q.params.traceId, requestId: span.requestId, data: null, children: [],
      };
      const phaseKey = JSON.stringify([requestKey, span.component]);
      const phase = phases.get(phaseKey) ?? { requestId: requestKey, component: span.component, children: [] };
      const children = phase.children;
      children.push(span);
      phases.set(phaseKey, phase);
      roots.set(requestKey, request);
    }
    for (const phase of phases.values()) {
      const request = roots.get(phase.requestId)!;
      const children = phase.children;
      const first = children[0]!;
      const last = children[children.length - 1]!;
      request.children.push({
        id: `phase:${phase.requestId}:${phase.component}`, component: phase.component, type: "phase", actor: first.actor, startedAt: first.startedAt,
        durationMs: Math.max(0, Date.parse(last.startedAt) + last.durationMs - Date.parse(first.startedAt)),
        status: children.some((s) => s.status === "error") ? "error" : children.some((s) => s.status === "attention") ? "attention" : "ok",
        summary: `${children.length} step${children.length === 1 ? "" : "s"}`, requestId: first.requestId, data: null, children,
      });
    }
    for (const request of roots.values()) {
      const last = request.children.reduce((latest, child) => Date.parse(child.startedAt) + child.durationMs > Date.parse(latest.startedAt) + latest.durationMs ? child : latest, request.children[0]!);
      request.durationMs = Math.max(0, Date.parse(last.startedAt) + last.durationMs - Date.parse(request.startedAt));
      request.status = request.children.some((s) => s.status === "error") ? "error" : request.children.some((s) => s.status === "attention") ? "attention" : "ok";
    }
    res.json({ trace: executions().find((x) => x.traceId === q.params.traceId), spans: [...roots.values()] });
  });
  r.get("/api/errors", (_q, res) => {
    const groups = new Map<string, { component: string; category: string; count: number; first: string; last: string; traceIds: string[] }>();
    for (const e of store.events()) {
      const m = e.type.endsWith("error") ? "Extraction / reader error" : /→ 503|no response/.test(e.summary) ? "RouteGrid uncertain response" : /→ 400/.test(e.summary) ? "RouteGrid rejection"
        : /→ 429/.test(e.summary) ? "RouteGrid rate limit" : /UNCERTAIN_NEEDS_DECISION/.test(e.summary) ? "Reconciliation uncertainty" : /unavailable/.test(e.summary) ? "RouteGrid unavailable" : null;
      if (!m) continue;
      const g = groups.get(m) ?? { component: e.type.split(".")[0]!, category: m, count: 0, first: e.ts, last: e.ts, traceIds: [] };
      g.count++; g.last = e.ts; if (!g.traceIds.includes(e.traceId)) g.traceIds.push(e.traceId);
      groups.set(m, g);
    }
    res.json([...groups.values()].sort((a, b) => b.count - a.count));
  });
  // Tokenomics: real per-call usage reported by the Anthropic API. Prices only if configured (never guessed).
  r.get("/api/usage", (_q, res) => {
    const num = (v: string | undefined) => (v && !Number.isNaN(Number(v)) ? Number(v) : null);
    const pricing = { inputPerMTok: num(process.env.LLM_PRICE_INPUT_PER_MTOK), outputPerMTok: num(process.env.LLM_PRICE_OUTPUT_PER_MTOK), currency: process.env.LLM_PRICE_CURRENCY || "USD" };
    res.json({ model: config.model, readerMode: config.readerMode, pricing, calls: usageRows() });
  });
  return r;
}
