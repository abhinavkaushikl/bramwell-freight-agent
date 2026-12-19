import { describe, expect, it } from "vitest";
import type { BookingRequest, EventRecord } from "@bf/shared";
import type { UsageRecord } from "../src/ai/usage.ts";
import { componentOf, computeMonitoring, isFailureEvent, parseStateChange, percentile, resolveWindow } from "../src/observability/monitoring.ts";

// A hand-built audit log; every expected number below is worked out from it by hand.
const T0 = Date.UTC(2026, 11, 14, 7, 0, 0); // 07:00Z
const at = (min: number, sec = 0, ms = 0) => new Date(T0 + min * 60_000 + sec * 1000 + ms).toISOString();
let id = 0;
const ev = (ts: string, type: string, o: Partial<EventRecord> = {}): EventRecord => ({
  id: ++id, ts, type, traceId: o.traceId ?? "t", batchId: "B1", emailId: o.emailId ?? null, requestId: o.requestId ?? null,
  actor: o.actor ?? "system", summary: o.summary ?? type, data: o.data ?? null,
});
const A = { traceId: "trace-a", emailId: "email-01" };
const B = { traceId: "trace-b", emailId: "email-02" };
const events: EventRecord[] = [
  ev(at(0), "intake", A),
  ev(at(0, 2), "reader.email", A),
  ev(at(0, 2, 100), "checks", { ...A, requestId: "R1" }),
  ev(at(0, 2, 150), "state", { ...A, requestId: "R1", summary: "null → PROCESSING: created" }),
  ev(at(0, 2, 200), "state", { ...A, requestId: "R1", summary: "PROCESSING → AWAITING_APPROVAL: all checks passed" }),
  ev(at(12), "human.approve", { ...A, requestId: "R1", actor: "anna (dispatcher)" }),
  ev(at(12), "state", { ...A, requestId: "R1", summary: "AWAITING_APPROVAL → READY_TO_SUBMIT: approved" }), // same ms as the action
  ev(at(12, 1), "routegrid.create", { ...A, requestId: "R1", data: { kind: "201", status: 201, bookingId: "RG-1" } }),
  ev(at(12, 1, 500), "state", { ...A, requestId: "R1", summary: "SUBMITTING → CONFIRMED: RG-1" }),
  ev(at(20), "intake", B),
  ev(at(20, 3), "reader.email", B),
  ev(at(20, 3, 500), "checks", { ...B, requestId: "R2" }),
  ev(at(20, 4), "state", { ...B, requestId: "R2", summary: "PROCESSING → DISPATCHER_REVIEW: check values" }),
  ev(at(30), "intake.skip", { emailId: "email-01" }),
  ev(at(30), "batch.register", { traceId: "batch" }),
  ev(at(40, 4), "human.correct", { ...B, requestId: "R2", data: { field: "pallets" } }),
  ev(at(40, 4), "state", { ...B, requestId: "R2", summary: "DISPATCHER_REVIEW → AWAITING_APPROVAL: re-checked" }),
  ev(at(50), "human.approve", { ...B, requestId: "R2" }),
  ev(at(50), "state", { ...B, requestId: "R2", summary: "AWAITING_APPROVAL → READY_TO_SUBMIT: approved" }),
  ev(at(50, 2), "routegrid.create", { ...B, requestId: "R2", data: { kind: "503", status: 503, bookingId: null } }),
  ev(at(50, 2, 100), "state", { ...B, requestId: "R2", summary: "SUBMITTING → OUTCOME_UNCERTAIN: 503" }),
  ev(at(50, 6), "state", { ...B, requestId: "R2", summary: "OUTCOME_UNCERTAIN → UNCERTAIN_NEEDS_DECISION: not found" }),
];
const call = (ts: string, ok: boolean, latencyMs: number, kind: UsageRecord["kind"] = "email"): UsageRecord => ({
  ts, model: "m", kind, emailId: "email-01", attempt: 1, ok, error: ok ? null : "401 Invalid bearer token", inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, latencyMs, promptVersion: "email-v1",
});
const usage = [
  call(at(0, 1), true, 1500), call(at(20, 1), true, 2500), call(at(21), false, 400),
  call(at(22), true, 9000, "judge"), { ...call(at(23), false, 50), origin: "eval" as const }, // neither is pipeline traffic
];
const requests = [
  { id: "R1", state: "CONFIRMED", checks: [{ id: "SOP-1", label: "Account is active", status: "pass" }] },
  { id: "R2", state: "UNCERTAIN_NEEDS_DECISION", checks: [{ id: "SOP-2", label: "All required details present", status: "needs_clarification" }] },
] as unknown as BookingRequest[];
const run = () => computeMonitoring({ events, usage, requests, range: "1h", bucket: "5m", tzOffsetMin: 0, now: T0 + 60 * 60_000 });

describe("monitoring helpers", () => {
  it("parses state changes and classifies events", () => {
    expect(parseStateChange({ type: "state", summary: "PROCESSING → ESCALATED: SOP-5" })).toEqual({ from: "PROCESSING", to: "ESCALATED" });
    expect(parseStateChange({ type: "state", summary: "null → PROCESSING: x" })).toEqual({ from: null, to: "PROCESSING" });
    expect(parseStateChange({ type: "state", summary: "PROCESSING → MADE_UP: x" })).toBeNull();
    expect(componentOf("intake.skip")).toBe("dedupe");
    expect(componentOf("human.correct")).toBe("people");
    expect(componentOf("something.else")).toBeNull();
    expect(isFailureEvent(events[7]!)).toBe(false); // 201
    expect(isFailureEvent(events[19]!)).toBe(true); // 503
    expect(isFailureEvent(events[21]!)).toBe(true); // → UNCERTAIN_NEEDS_DECISION
  });
  it("uses nearest-rank percentiles", () => {
    expect(percentile([], 50)).toBeNull();
    expect(percentile([2200, 4000], 50)).toBe(2200);
    expect(percentile([2200, 4000], 95)).toBe(4000);
    expect(percentile([5, 1, 3], 50)).toBe(3);
  });
  it("aligns buckets to the viewer's local clock and sizes the previous period", () => {
    const now = Date.UTC(2026, 11, 19, 12, 10); // 17:40 in UTC+05:30
    const w = resolveWindow({ range: "6h", bucket: "1h", now, tzOffsetMin: 330, earliest: null });
    expect(new Date(w.from).toISOString()).toBe("2026-12-19T05:30:00.000Z"); // 11:00 local
    expect(w.size).toBe(3_600_000);
    expect(w.previous!.to - w.previous!.from).toBe(w.to - w.from);
    expect(resolveWindow({ range: "24h", bucket: "auto", now, tzOffsetMin: 0, earliest: null }).size).toBe(30 * 60_000);
    expect(resolveWindow({ range: "all", bucket: "auto", now, tzOffsetMin: 0, earliest: now - 7 * 3_600_000 }).previous).toBeNull();
  });
});

describe("computeMonitoring", () => {
  const m = run();
  it("builds twelve 5-minute buckets for the last hour", () => {
    expect(m.range.buckets).toHaveLength(12);
    expect(m.range.buckets[0]).toBe(at(0));
  });
  it("counts throughput per bucket", () => {
    expect(m.throughput.emails).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
    expect(m.throughput.requests[0]).toBe(1);
    expect(m.throughput.requests[4]).toBe(1);
    expect(m.throughput.confirmed[2]).toBe(1);
  });
  it("measures pipeline latency from intake to the outcome", () => {
    expect(m.pipelineLatency.p50[0]).toBe(2200);
    expect(m.pipelineLatency.p50[4]).toBe(4000);
    expect(m.pipelineLatency.p50[1]).toBeNull();
  });
  it("rebuilds the human queue from state changes", () => {
    expect(m.queueDepth[0]).toBe(1); // R1 awaiting approval
    expect(m.queueDepth[2]).toBe(0); // R1 confirmed
    expect(m.queueDepth[4]).toBe(1); // R2 in review
    expect(m.queueDepth[11]).toBe(1); // R2 uncertain, needs a person
  });
  it("measures the wait for a person in log order, not by timestamp ties", () => {
    expect(m.decisionWait.median[2]).toBe(12 * 60_000 - 2200); // approve R1
    expect(m.decisionWait.median[8]).toBe(20 * 60_000); // correct R2 (not 0: the re-check shares its millisecond)
    expect(m.decisionWait.median[10]).toBe(10 * 60_000 - 4000); // approve R2 after the re-check
  });
  it("computes the external call failure rate from pipeline traffic only (no judge, no eval runs)", () => {
    expect(m.failureRate.operations.reduce((a, b) => a + b, 0)).toBe(5); // 3 reader calls + 2 RouteGrid POSTs
    expect(m.failureRate.rate[4]).toBe(50);
    expect(m.failureRate.rate[10]).toBe(100);
    expect(m.readerCalls.calls.reduce((a, b) => a + b, 0)).toBe(3);
  });
  it("reports KPIs against the previous period", () => {
    const k = Object.fromEntries(m.kpis.map((x) => [x.id, x]));
    expect(k.emails!.value).toBe(2);
    expect(k.confirmed!.value).toBe(1);
    expect(k.clean!.value).toBe(50);
    expect(k.pipelineP95!.value).toBe(4000);
    expect(k.failureRate!.value).toBe(40);
    expect(k.waiting!.value).toBe(1);
    expect(k.emails!.previous).toBe(0);
    expect(k.clean!.previous).toBeNull();
    expect(k.emails!.spark).toHaveLength(12);
  });
  it("groups failures and stage timings", () => {
    expect(m.failures.map((f) => [f.category, f.source, f.count])).toEqual([
      ["Shipment Reader API · 401 Invalid bearer token", "calls", 1], ["RouteGrid · HTTP 503", "audit", 1], ["RouteGrid · outcome unknown, needs a person", "audit", 1],
    ]);
    const s = Object.fromEntries(m.stages.map((x) => [x.id, x]));
    expect([s.read!.samples, s.read!.p50, s.read!.p95]).toEqual([2, 2000, 3000]);
    expect(s.submit!.samples).toBe(2);
    expect([s.confirm!.samples, s.confirm!.p50]).toEqual([1, 500]);
    expect([s.readerApi!.samples, s.readerApi!.failures]).toEqual([3, 1]);
    expect(s.wait!.samples).toBe(3);
  });
  it("derives outcomes, corrections and component counts", () => {
    expect(m.outcomes).toEqual(expect.arrayContaining([{ state: "CONFIRMED", count: 1 }, { state: "UNCERTAIN_NEEDS_DECISION", count: 1 }]));
    expect(m.corrections).toEqual([{ field: "pallets", count: 1 }]);
    expect(m.checksStopped).toEqual([{ id: "SOP-2", label: "All required details present", count: 1 }]);
    const c = Object.fromEntries(m.components.map((x) => [x.id, x.total]));
    expect([c.dedupe, c.batch, c.people, c.routegrid]).toEqual([1, 1, 3, 2]);
    expect(m.totals).toMatchObject({ emails: 2, requests: 2, readerCalls: 3, routegridPosts: 2, untaggedReaderCalls: 3 });
  });
  it("returns nulls, not zeros, when a period has no data", () => {
    const empty = computeMonitoring({ events: [], usage: [], requests: [], range: "1h", bucket: "auto", tzOffsetMin: 0, now: T0 });
    const k = Object.fromEntries(empty.kpis.map((x) => [x.id, x.value]));
    expect([k.clean, k.pipelineP95, k.failureRate]).toEqual([null, null, null]);
    expect(empty.pipelineLatency.p95.every((v) => v === null)).toBe(true);
  });
});
