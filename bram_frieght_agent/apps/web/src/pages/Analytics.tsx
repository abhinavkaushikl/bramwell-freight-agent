import { useMemo } from "react";
import type { EventRecord } from "@bf/shared";
import { STATE_LABELS } from "@bf/shared";
import { useData } from "../hooks/useData.tsx";
import { humanTouched } from "../lib.ts";
import { BarList, Card, EmptyState, Ring, STATE_TONE } from "../components/ui.tsx";

const rgStatus = (e: EventRecord) => (e.data as { status?: number } | null)?.status;

export default function Analytics() {
  const { requests, events, config } = useData();
  const m = useMemo(() => {
    const byState = Object.entries(requests.reduce<Record<string, number>>((a, r) => ((a[r.state] = (a[r.state] ?? 0) + 1), a), {}))
      .map(([s, n]) => ({ label: STATE_LABELS[s as keyof typeof STATE_LABELS], value: n, tone: STATE_TONE[s as keyof typeof STATE_TONE] }))
      .sort((a, b) => b.value - a.value);
    const posts = events.filter((e) => e.type === "routegrid.create");
    const rg = [201, 400, 429, 503, 0].map((s) => ({ label: s === 0 ? "No response / timeout" : `HTTP ${s}`, value: posts.filter((e) => rgStatus(e) === s).length,
      tone: s === 201 ? ("ok" as const) : s === 429 ? ("warn" as const) : ("bad" as const) })).filter((x) => x.value > 0);
    const checks = requests.flatMap((r) => r.checks.filter((c) => c.status !== "pass").map((c) => c.id));
    const checkRows = Object.entries(checks.reduce<Record<string, number>>((a, c) => ((a[c] = (a[c] ?? 0) + 1), a), {})).map(([label, value]) => ({ label, value, tone: "warn" as const })).sort((a, b) => b.value - a.value);
    const corrections = events.filter((e) => e.type === "human.correct").map((e) => (e.data as { field?: string } | null)?.field ?? "?");
    const corrRows = Object.entries(corrections.reduce<Record<string, number>>((a, c) => ((a[c] = (a[c] ?? 0) + 1), a), {})).map(([label, value]) => ({ label: label.replace(/_/g, " "), value, tone: "accent" as const }));
    // processing time: first and last event per email trace, up to the first decision
    const traces = new Map<string, { email: string; start: number; decided: number | null }>();
    for (const e of events) {
      if (!e.emailId || e.traceId === "batch") continue;
      const t = traces.get(e.traceId) ?? { email: e.emailId, start: Date.parse(e.ts), decided: null };
      if (e.type === "state" && !/→ PROCESSING/.test(e.summary) && t.decided == null) t.decided = Date.parse(e.ts);
      traces.set(e.traceId, t);
    }
    const times = [...traces.values()].filter((t) => t.decided != null).map((t) => ({ label: t.email, value: Math.max(0, (t.decided! - t.start)), tone: "info" as const }));
    const booking = requests.filter((r) => r.isBooking);
    const touched = humanTouched(events);
    const auto = booking.filter((r) => !touched.has(r.id) && ["AWAITING_APPROVAL", "CONFIRMED"].includes(r.state)).length;
    const decided = posts.length ? (posts.filter((e) => rgStatus(e) === 201).length / posts.length) * 100 : 0;
    const batches = events.filter((e) => e.type === "batch.done").map((e) => ({ id: e.batchId ?? "?", by: (e.data ?? {}) as Record<string, number> }));
    const throughput = batches.map((b) => ({ label: b.id.slice(2), value: Object.values(b.by).reduce((a, n) => a + n, 0), tone: "accent" as const }));
    const exceptionTrend = batches.map((b) => ({ label: b.id.slice(2), value: (b.by.ESCALATED ?? 0) + (b.by.OUTCOME_UNCERTAIN ?? 0) + (b.by.UNCERTAIN_NEEDS_DECISION ?? 0) + (b.by.REJECTED ?? 0), tone: "bad" as const }));
    return { throughput, exceptionTrend, byState, rg, checkRows, corrRows, times: times.slice(-12), booking: booking.length, touched: booking.filter((r) => touched.has(r.id)).length, auto, posts: posts.length, rgSuccess: decided };
  }, [requests, events]);

  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Analytics & Intelligence</h1><p>Computed live from this system's requests and audit log – no illustrative numbers.</p></div>
        <span className="spacer" />
        {config?.readerMode === "recorded" && <span className="notice">Source: recorded Shipment Reader fixtures (offline), fake RouteGrid – pilot data, not production.</span>}
      </div>
      {requests.length === 0 ? <Card><EmptyState icon="chart" title="No data yet">Run a batch first.</EmptyState></Card> : (
        <div className="stack stagger">
          <div className="grid halves">
            <Card title="Manual intervention">
              <div className="row wrap" style={{ gap: 32 }}>
                <Ring percent={m.booking ? (m.touched / m.booking) * 100 : 0} label={`${m.touched} of ${m.booking} booking requests needed a human action`} tone="warn" />
                <Ring percent={m.booking ? (m.auto / m.booking) * 100 : 0} label={`${m.auto} of ${m.booking} cleared all checks with no correction`} tone="ok" />
              </div>
            </Card>
            <Card title="RouteGrid integration reliability" action={<span className="xs faint">{m.posts} POST /bookings</span>}>
              {m.posts === 0 ? <EmptyState icon="activity" title="Nothing sent to RouteGrid yet">Approve a request to see calls here.</EmptyState> : (
                <div className="stack">
                  <Ring percent={m.rgSuccess} label="of POST calls returned 201 directly" tone="ok" />
                  <BarList rows={m.rg} />
                </div>
              )}
            </Card>
          </div>
          <div className="grid halves">
            <Card title="Outcome by state"><BarList rows={m.byState} /></Card>
            <Card title="Checks that stopped a request"><BarList rows={m.checkRows} emptyText="Every check passed" /></Card>
          </div>
          <div className="grid halves">
            <Card title="AI extraction quality · fields corrected by people" action={<span className="xs faint">lower is better</span>}>
              <BarList rows={m.corrRows} emptyText="No corrections recorded yet" />
            </Card>
            <Card title="Time from intake to decision (ms) per email"><BarList rows={m.times} emptyText="No timings yet" /></Card>
          </div>
          <div className="grid halves">
            <Card title="Throughput per batch" action={<span className="xs faint">requests created</span>}><BarList rows={m.throughput} emptyText="No batch has created requests yet" /></Card>
            <Card title="Exceptions per batch" action={<span className="xs faint">escalated · uncertain · rejected at batch end</span>}><BarList rows={m.exceptionTrend} emptyText="No batch data" /></Card>
          </div>
          <p className="xs faint">Not shown: carrier performance (no carrier data exists – Bramwell is the carrier) and day-over-day trends (batches are shown individually until there is more than one day of data).</p>
        </div>
      )}
    </div>
  );
}
