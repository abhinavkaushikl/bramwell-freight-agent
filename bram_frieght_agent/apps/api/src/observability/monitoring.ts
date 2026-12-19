import { HUMAN_STATES, REQUEST_STATES } from "@bf/shared";
import type {
  BookingRequest, EventRecord, MonitorBucket, MonitorComponent, MonitorKpi, MonitorRange, MonitorStage, MonitoringResponse, RequestState,
} from "@bf/shared";
import type { UsageRecord } from "../ai/usage.ts";

/**
 * Operations Monitor metrics. A pure function over the append-only audit log (events), the Shipment Reader
 * API call log (llm_usage) and the current requests. Nothing here is sampled, estimated or invented:
 * a metric with no underlying records is null, and the UI shows "no data".
 */

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const MAX_BUCKETS = 240;
const AUTO_STEPS = [MIN, 5 * MIN, 15 * MIN, 30 * MIN, HOUR, 3 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 7 * DAY];
const FIXED_BUCKETS: Record<Exclude<MonitorBucket, "auto">, number> = { "5m": 5 * MIN, "15m": 15 * MIN, "1h": HOUR, "1d": DAY };
const RANGE_MS: Record<Exclude<MonitorRange, "all">, number> = { "1h": HOUR, "6h": 6 * HOUR, "24h": DAY, "7d": 7 * DAY };
const HUMAN = new Set<string>(HUMAN_STATES);
const STATES = new Set<string>(REQUEST_STATES);
/** States that mean "the pipeline has decided what happens next" (anything after PROCESSING). */
const CLEAN_FIRST = new Set<string>(["AWAITING_APPROVAL", "READY_TO_SUBMIT", "SUBMITTING", "CONFIRMED"]);

export const COMPONENTS: { id: MonitorComponent; label: string }[] = [
  { id: "intake", label: "Emails read" },
  { id: "dedupe", label: "Re-reads blocked" },
  { id: "reader", label: "Shipment Reader" },
  { id: "checks", label: "Rule checks" },
  { id: "workflow", label: "State changes" },
  { id: "people", label: "Human actions" },
  { id: "routegrid", label: "RouteGrid calls" },
  { id: "batch", label: "Batch runs" },
];

/** Which component an audit event belongs to (null for event types this view does not chart). */
export function componentOf(type: string): MonitorComponent | null {
  if (type === "intake") return "intake";
  if (type === "intake.skip") return "dedupe";
  if (type.startsWith("reader.") || type.startsWith("attachment.")) return "reader";
  if (type === "checks") return "checks";
  if (type === "state") return "workflow";
  if (type.startsWith("human.")) return "people";
  if (type.startsWith("routegrid") || type.startsWith("reconcile")) return "routegrid";
  if (type.startsWith("batch.")) return "batch";
  return null;
}
/** One occurrence per thing the panel counts: a batch run is its register event, not register + done. */
const countsFor = (c: MonitorComponent, e: EventRecord) => (c === "batch" ? e.type === "batch.register" : true);

const STATE_RE = /^([A-Z_]+|null|undefined|—) → ([A-Z_]+)/;
/** State events are written as "FROM → TO: why" by the orchestrator and the submission worker. */
export function parseStateChange(e: Pick<EventRecord, "type" | "summary">): { from: string | null; to: RequestState } | null {
  if (e.type !== "state") return null;
  const m = STATE_RE.exec(e.summary);
  if (!m || !STATES.has(m[2]!)) return null;
  return { from: STATES.has(m[1]!) ? m[1]! : null, to: m[2] as RequestState };
}

const postStatus = (e: EventRecord): number | null => {
  const s = (e.data as { status?: unknown } | null)?.status;
  return typeof s === "number" ? s : null;
};
/** Events that record something going wrong. Shared with the activity-log filter. */
export function isFailureEvent(e: EventRecord): boolean {
  if (e.type.endsWith(".error")) return true;
  if (e.type === "routegrid.create") return postStatus(e) !== 201;
  const s = parseStateChange(e);
  return !!s && (s.to === "OUTCOME_UNCERTAIN" || s.to === "UNCERTAIN_NEEDS_DECISION" || s.to === "REJECTED");
}

/** Nearest-rank percentile; null for an empty sample. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]!;
}

export interface Window { from: number; to: number; size: number; previous: { from: number; to: number } | null }

/** Resolves a range preset and granularity to an aligned window. Buckets align to the viewer's local clock. */
export function resolveWindow(o: { range: MonitorRange; bucket: MonitorBucket; now: number; tzOffsetMin: number; earliest: number | null }): Window {
  const span = o.range === "all" ? Math.max(HOUR, o.now - (o.earliest ?? o.now - HOUR)) : RANGE_MS[o.range];
  let size = o.bucket === "auto" ? (AUTO_STEPS.find((s) => span / s <= 60) ?? 7 * DAY) : FIXED_BUCKETS[o.bucket];
  while (span / size > MAX_BUCKETS) size = AUTO_STEPS.find((s) => s > size) ?? size * 2;
  const off = o.tzOffsetMin * MIN;
  const align = (t: number) => Math.floor((t + off) / size) * size - off;
  const to = o.now;
  const from = align(o.range === "all" ? (o.earliest ?? to - HOUR) : to - span);
  return { from, to, size, previous: o.range === "all" ? null : { from: from - (to - from), to: from } };
}

interface Timed { t: number }
interface Sample extends Timed { ms: number }
type StageId = "read" | "checks" | "decide" | "wait" | "submit" | "confirm" | "readerApi";
const STAGES: { id: StageId; label: string }[] = [
  { id: "read", label: "Email received → AI read" },
  { id: "checks", label: "AI read → rule checks" },
  { id: "decide", label: "Rule checks → outcome" },
  { id: "wait", label: "Waiting → person acts" },
  { id: "submit", label: "Approved → RouteGrid answer" },
  { id: "confirm", label: "RouteGrid answer → confirmed" },
  { id: "readerApi", label: "Shipment Reader API call" },
];

/** Everything derived once from the raw records, then sliced by window. */
function prepare(events: EventRecord[], usage: UsageRecord[]) {
  // log order = time, then insertion id (an action and the state change it causes can share a millisecond)
  const ev = events.map((e) => ({ e, t: Date.parse(e.ts) })).filter((x) => Number.isFinite(x.t)).sort((a, b) => a.t - b.t || a.e.id - b.e.id);
  const changes: (Timed & { i: number; requestId: string; traceId: string; from: string | null; to: RequestState })[] = [];
  ev.forEach(({ e, t }, i) => {
    const s = parseStateChange(e);
    if (s && e.requestId) changes.push({ t, i, requestId: e.requestId, traceId: e.traceId, ...s });
  });
  const byRequest = new Map<string, typeof changes>();
  for (const c of changes) byRequest.set(c.requestId, [...(byRequest.get(c.requestId) ?? []), c]);

  // first state change = the request exists; first non-PROCESSING state = the pipeline's outcome for it
  const created: (Timed & { requestId: string; first: RequestState | null; decidedAt: number | null })[] = [];
  for (const [requestId, list] of byRequest) {
    const decided = list.find((c) => c.to !== "PROCESSING") ?? null;
    created.push({ t: list[0]!.t, requestId, first: decided?.to ?? null, decidedAt: decided?.t ?? null });
  }
  const createdById = new Map(created.map((c) => [c.requestId, c]));

  const stages: Record<StageId, Sample[]> = { read: [], checks: [], decide: [], wait: [], submit: [], confirm: [], readerApi: [] };
  const pipeline: Sample[] = [];
  const byTrace = new Map<string, typeof ev>();
  for (const x of ev) if (x.e.emailId) byTrace.set(x.e.traceId, [...(byTrace.get(x.e.traceId) ?? []), x]);
  for (const list of byTrace.values()) {
    const intake = list.find((x) => x.e.type === "intake");
    if (!intake) continue;
    const read = list.find((x) => x.t >= intake.t && (x.e.type === "reader.email" || x.e.type === "reader.error"));
    if (read) stages.read.push({ t: intake.t, ms: read.t - intake.t });
    const firstChecks = list.find((x) => x.e.type === "checks" && x.t >= intake.t);
    if (read && firstChecks && read.e.type === "reader.email") stages.checks.push({ t: read.t, ms: firstChecks.t - read.t });
    const decidedTimes: number[] = [];
    for (const req of new Set(list.map((x) => x.e.requestId).filter((r): r is string => !!r))) {
      const c = createdById.get(req);
      if (!c?.decidedAt) continue;
      decidedTimes.push(c.decidedAt);
      const chk = list.find((x) => x.e.type === "checks" && x.e.requestId === req) ?? firstChecks;
      if (chk && c.decidedAt >= chk.t) stages.decide.push({ t: chk.t, ms: c.decidedAt - chk.t });
    }
    if (decidedTimes.length) pipeline.push({ t: intake.t, ms: Math.max(...decidedTimes) - intake.t });
  }

  // human decision wait: from the state change that put the request in a person's queue to the first action on it
  const answered = new Set<string>();
  const posts: (Timed & { ok: boolean; status: number | null; requestId: string | null })[] = [];
  ev.forEach(({ e, t }, i) => {
    if (e.type.startsWith("human.") && e.requestId) {
      const prev = [...(byRequest.get(e.requestId) ?? [])].reverse().find((c) => c.i < i);
      const key = prev ? `${e.requestId}|${prev.t}` : "";
      if (prev && HUMAN.has(prev.to) && !answered.has(key)) { answered.add(key); stages.wait.push({ t, ms: t - prev.t }); }
      if (e.type === "human.approve" || e.type === "human.approveResubmit") {
        const post = ev.slice(i + 1).find((x) => x.e.type === "routegrid.create" && x.e.requestId === e.requestId);
        if (post) stages.submit.push({ t, ms: post.t - t });
      }
    }
    if (e.type === "routegrid.create") {
      const status = postStatus(e);
      posts.push({ t, ok: status === 201, status, requestId: e.requestId });
      const conf = (byRequest.get(e.requestId ?? "") ?? []).find((c) => c.i > i && c.to === "CONFIRMED");
      if (conf) stages.confirm.push({ t, ms: conf.t - t });
    }
  });

  // pipeline reader calls only: eval runs and the fixture recorder are tagged and left out; untagged rows predate the tag
  const calls = usage
    .filter((u) => (u.kind === "email" || u.kind === "attachment") && (u.origin === undefined || u.origin === "pipeline"))
    .map((u) => ({ t: Date.parse(u.ts), ms: u.latencyMs, ok: u.ok, error: u.error, untagged: u.origin === undefined }))
    .filter((u) => Number.isFinite(u.t));
  for (const c of calls) stages.readerApi.push({ t: c.t, ms: c.ms });

  // "calls" failures come from the reader call log and have no audit event; "audit" failures can be listed in the activity log
  const failures: (Timed & { category: string; component: MonitorComponent; source: "audit" | "calls" })[] = [];
  for (const c of calls) if (!c.ok) failures.push({ t: c.t, component: "reader", source: "calls", category: `Shipment Reader API · ${shortError(c.error)}` });
  for (const { e, t } of ev) if (e.type === "reader.error") failures.push({ t, component: "reader", source: "audit", category: "Shipment Reader · email could not be read" });
  for (const p of posts) if (!p.ok) failures.push({ t: p.t, component: "routegrid", source: "audit", category: p.status ? `RouteGrid · HTTP ${p.status}` : "RouteGrid · no response (timeout)" });
  for (const c of changes) if (c.to === "UNCERTAIN_NEEDS_DECISION") failures.push({ t: c.t, component: "routegrid", source: "audit", category: "RouteGrid · outcome unknown, needs a person" });

  return { ev, changes, byRequest, created, createdById, stages, pipeline, posts, calls, failures };
}

function shortError(err: string | null): string {
  if (!err) return "unknown error";
  const s = err.replace(/\s*\(request_id[^)]*\)/, "").split(/[\n(]/)[0]!.trim();
  return !s ? "unknown error" : s.length > 90 ? `${s.slice(0, 89).trimEnd()}…` : s;
}

type Prepared = ReturnType<typeof prepare>;
const within = (t: number, a: number, b: number) => t >= a && t < b;

function queueDepthAt(p: Prepared, at: number): number {
  let n = 0;
  for (const list of p.byRequest.values()) {
    let last: RequestState | null = null;
    for (const c of list) { if (c.t < at) last = c.to; else break; }
    if (last && HUMAN.has(last)) n++;
  }
  return n;
}

/** The six KPI values over one window [a, b). */
function kpiValues(p: Prepared, a: number, b: number): Record<MonitorKpi["id"], number | null> {
  const made = p.created.filter((c) => within(c.t, a, b) && c.first !== null && c.first !== "NOT_A_BOOKING");
  const calls = p.calls.filter((c) => within(c.t, a, b));
  const posts = p.posts.filter((x) => within(x.t, a, b));
  const ops = calls.length + posts.length;
  const fails = calls.filter((c) => !c.ok).length + posts.filter((x) => !x.ok).length;
  return {
    emails: p.ev.filter((x) => x.e.type === "intake" && within(x.t, a, b)).length,
    confirmed: p.changes.filter((c) => c.to === "CONFIRMED" && within(c.t, a, b)).length,
    clean: made.length ? (made.filter((c) => CLEAN_FIRST.has(c.first!)).length / made.length) * 100 : null,
    pipelineP95: percentile(p.pipeline.filter((s) => within(s.t, a, b)).map((s) => s.ms), 95),
    failureRate: ops ? (fails / ops) * 100 : null,
    waiting: queueDepthAt(p, b),
  };
}

const KPI_META: Omit<MonitorKpi, "value" | "previous" | "spark" | "hint">[] = [
  { id: "emails", label: "Emails processed", unit: "count", better: "up" },
  { id: "confirmed", label: "Bookings confirmed", unit: "count", better: "up" },
  { id: "clean", label: "Clean on first read", unit: "percent", better: "up" },
  { id: "pipelineP95", label: "Pipeline latency p95", unit: "ms", better: "down" },
  { id: "failureRate", label: "External call failures", unit: "percent", better: "down" },
  { id: "waiting", label: "Waiting for a person", unit: "count", better: "down" },
];

export interface MonitoringInput {
  events: EventRecord[];
  usage: UsageRecord[];
  requests: BookingRequest[];
  range: MonitorRange;
  bucket: MonitorBucket;
  tzOffsetMin: number;
  now: number;
}

export function computeMonitoring(input: MonitoringInput): MonitoringResponse {
  const p = prepare(input.events, input.usage);
  const earliest = p.ev.length ? p.ev[0]!.t : null;
  const w = resolveWindow({ range: input.range, bucket: input.bucket, now: input.now, tzOffsetMin: input.tzOffsetMin, earliest });
  const n = Math.max(1, Math.ceil((w.to - w.from) / w.size));
  const starts = Array.from({ length: n }, (_, i) => w.from + i * w.size);
  const idx = (t: number) => (t < w.from || t >= w.to ? -1 : Math.floor((t - w.from) / w.size));
  const counts = <T extends Timed>(xs: T[], keep: (x: T) => boolean = () => true) => {
    const out = new Array<number>(n).fill(0);
    for (const x of xs) { const i = idx(x.t); if (i >= 0 && keep(x)) out[i]! += 1; }
    return out;
  };
  const binned = <T extends Timed>(xs: T[]) => {
    const out: T[][] = Array.from({ length: n }, () => []);
    for (const x of xs) { const i = idx(x.t); if (i >= 0) out[i]!.push(x); }
    return out;
  };
  const inRange = (t: number) => within(t, w.from, w.to);

  // KPIs: current window, previous window of equal length, and 12 slices of the current window for the sparkline
  const cur = kpiValues(p, w.from, w.to);
  const prev = w.previous ? kpiValues(p, w.previous.from, w.previous.to) : null;
  const slice = (w.to - w.from) / 12;
  const sparks = Array.from({ length: 12 }, (_, i) => kpiValues(p, w.from + i * slice, w.from + (i + 1) * slice));
  const skipped = p.ev.filter((x) => x.e.type === "intake.skip" && inRange(x.t)).length;
  const hints: Record<MonitorKpi["id"], string> = {
    emails: `${skipped} re-read${skipped === 1 ? "" : "s"} of known emails blocked`,
    confirmed: "with a RouteGrid booking ID",
    clean: "booking requests that needed no review, info or escalation",
    pipelineP95: "email received → outcome decided",
    failureRate: "Shipment Reader API calls + RouteGrid bookings",
    waiting: "requests in a person's queue at the end of the period",
  };
  const kpis: MonitorKpi[] = KPI_META.map((m) => ({ ...m, value: cur[m.id], previous: prev ? prev[m.id] : null, spark: sparks.map((s) => s[m.id]), hint: hints[m.id] }));

  const pipeBins = binned(p.pipeline);
  const callBins = binned(p.calls);
  const postBins = binned(p.posts);
  const waitBins = binned(p.stages.wait);
  const createdIn = p.created.filter((c) => inRange(c.t));
  const current = new Map(input.requests.map((r) => [r.id, r]));

  const outcomeCounts = new Map<RequestState, number>();
  for (const c of createdIn) {
    const state = current.get(c.requestId)?.state ?? p.byRequest.get(c.requestId)?.at(-1)?.to;
    if (state) outcomeCounts.set(state, (outcomeCounts.get(state) ?? 0) + 1);
  }
  const checkCounts = new Map<string, { id: string; label: string; count: number }>();
  for (const c of createdIn) for (const chk of current.get(c.requestId)?.checks ?? []) if (chk.status !== "pass") {
    const g = checkCounts.get(chk.id) ?? { id: chk.id, label: chk.label, count: 0 };
    g.count++;
    checkCounts.set(chk.id, g);
  }
  const corrCounts = new Map<string, number>();
  for (const { e, t } of p.ev) if (e.type === "human.correct" && inRange(t)) {
    const f = (e.data as { field?: unknown } | null)?.field;
    const key = typeof f === "string" ? f : "unknown";
    corrCounts.set(key, (corrCounts.get(key) ?? 0) + 1);
  }
  const failGroups = new Map<string, { category: string; component: MonitorComponent; source: "audit" | "calls"; count: number; last: number }>();
  for (const f of p.failures) if (inRange(f.t)) {
    const g = failGroups.get(f.category) ?? { category: f.category, component: f.component, source: f.source, count: 0, last: 0 };
    g.count++; g.last = Math.max(g.last, f.t);
    failGroups.set(f.category, g);
  }
  const stageRows: MonitorStage[] = STAGES.map((s) => {
    const xs = p.stages[s.id].filter((x) => inRange(x.t)).map((x) => x.ms);
    const failures = s.id === "read" ? p.ev.filter((x) => x.e.type === "reader.error" && inRange(x.t)).length
      : s.id === "submit" ? p.posts.filter((x) => !x.ok && inRange(x.t)).length
      : s.id === "readerApi" ? p.calls.filter((c) => !c.ok && inRange(c.t)).length : 0;
    return { id: s.id, label: s.label, samples: xs.length, p50: percentile(xs, 50), p95: percentile(xs, 95), max: xs.length ? Math.max(...xs) : null, failures };
  });

  const evIn = p.ev.filter((x) => inRange(x.t));
  return {
    generatedAt: new Date(input.now).toISOString(),
    range: {
      from: new Date(w.from).toISOString(), to: new Date(w.to).toISOString(), bucketMs: w.size,
      buckets: starts.map((s) => new Date(s).toISOString()),
      previous: w.previous ? { from: new Date(w.previous.from).toISOString(), to: new Date(w.previous.to).toISOString() } : null,
    },
    kpis,
    throughput: {
      emails: counts(p.ev, (x) => x.e.type === "intake"),
      requests: counts(p.created),
      confirmed: counts(p.changes, (c) => c.to === "CONFIRMED"),
    },
    pipelineLatency: { p50: pipeBins.map((b) => percentile(b.map((s) => s.ms), 50)), p95: pipeBins.map((b) => percentile(b.map((s) => s.ms), 95)), samples: pipeBins.map((b) => b.length) },
    readerCalls: {
      p50: callBins.map((b) => percentile(b.map((c) => c.ms), 50)), p95: callBins.map((b) => percentile(b.map((c) => c.ms), 95)),
      calls: callBins.map((b) => b.length), failed: callBins.map((b) => b.filter((c) => !c.ok).length),
    },
    failureRate: (() => {
      const operations = callBins.map((b, i) => b.length + postBins[i]!.length);
      const failures = callBins.map((b, i) => b.filter((c) => !c.ok).length + postBins[i]!.filter((x) => !x.ok).length);
      return { operations, failures, rate: operations.map((o, i) => (o ? (failures[i]! / o) * 100 : null)) };
    })(),
    queueDepth: starts.map((s) => queueDepthAt(p, Math.min(s + w.size, w.to))),
    decisionWait: { median: waitBins.map((b) => percentile(b.map((s) => s.ms), 50)), samples: waitBins.map((b) => b.length) },
    components: COMPONENTS.map((c) => {
      const cs = counts(p.ev, (x) => componentOf(x.e.type) === c.id && countsFor(c.id, x.e));
      return { id: c.id, label: c.label, counts: cs, total: cs.reduce((a, b) => a + b, 0) };
    }),
    stages: stageRows,
    outcomes: [...outcomeCounts].map(([state, count]) => ({ state, count })).sort((a, b) => b.count - a.count),
    failures: [...failGroups.values()].sort((a, b) => b.count - a.count).map((g) => ({ ...g, last: new Date(g.last).toISOString() })),
    checksStopped: [...checkCounts.values()].sort((a, b) => b.count - a.count),
    corrections: [...corrCounts].map(([field, count]) => ({ field, count })).sort((a, b) => b.count - a.count),
    totals: {
      events: evIn.length, emails: cur.emails ?? 0, requests: createdIn.length,
      batches: evIn.filter((x) => x.e.type === "batch.register").length,
      readerCalls: p.calls.filter((c) => inRange(c.t)).length, routegridPosts: p.posts.filter((x) => inRange(x.t)).length,
      untaggedReaderCalls: p.calls.filter((c) => c.untagged && inRange(c.t)).length,
    },
  };
}
