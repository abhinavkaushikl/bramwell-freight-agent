import { useCallback, useEffect, useRef, useState, type Ref } from "react";
import type { MonitorBucket, MonitorComponent, MonitorEventsResponse, MonitorRange, MonitorStage, MonitoringResponse } from "@bf/shared";
import { STATE_LABELS } from "@bf/shared";
import { api } from "../api.ts";
import { useData } from "../hooks/useData.tsx";
import { usePersistentState } from "../hooks/usePersistentState.ts";
import { go } from "../hooks/useRoute.ts";
import { Icon } from "../components/Icon.tsx";
import { Button, EmptyState, ErrorState, Segmented, Skeleton } from "../components/ui.tsx";
import { ChartCard, MiniColumns, RankedBars, StatTile, TimeSeries, fmtBucket, fmtDuration, fmtInterval, fmtValue, type TableData, type Unit } from "../components/viz.tsx";

const RANGES: { id: MonitorRange; label: string }[] = [
  { id: "1h", label: "1 h" }, { id: "6h", label: "6 h" }, { id: "24h", label: "24 h" }, { id: "7d", label: "7 days" }, { id: "all", label: "All" },
];
const INTERVALS: { id: MonitorBucket; label: string }[] = [
  { id: "auto", label: "Auto" }, { id: "5m", label: "5 min" }, { id: "15m", label: "15 min" }, { id: "1h", label: "1 hour" }, { id: "1d", label: "1 day" },
];
const INTERVAL_MS: Record<Exclude<MonitorBucket, "auto">, number> = { "5m": 300_000, "15m": 900_000, "1h": 3_600_000, "1d": 86_400_000 };
const PERIOD: Record<MonitorRange, string | null> = { "1h": "hour", "6h": "6 h", "24h": "24 h", "7d": "7 days", all: null };
const RANGE_TEXT: Record<MonitorRange, string> = { "1h": "the last hour", "6h": "the last 6 hours", "24h": "the last 24 hours", "7d": "the last 7 days", all: "all recorded time" };
const REFRESH_MS = 15_000;

/** Fetches the dashboard; keeps the previous data on screen while a refetch runs (dimmed only if it is slow). */
function useMonitoring(range: MonitorRange, bucket: MonitorBucket, live: boolean) {
  const [data, setData] = useState<MonitoringResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const seq = useRef(0);
  const load = useCallback(async () => {
    const my = ++seq.current;
    const timer = setTimeout(() => { if (my === seq.current) setSlow(true); }, 250);
    try {
      const d = await api.monitoring({ range, bucket });
      if (my === seq.current) { setData(d); setError(null); }
    } catch (e) {
      if (my === seq.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      clearTimeout(timer);
      if (my === seq.current) setSlow(false);
    }
  }, [range, bucket]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => { if (document.visibilityState === "visible") void load(); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [live, load]);
  return { data, error, stale: slow, reload: load };
}

const csvHead = (name: string, unit: Unit) => `${name}${unit === "ms" ? " (ms)" : unit === "percent" ? " (%)" : ""}`;
function seriesTable(d: MonitoringResponse, cols: { name: string; unit: Unit; values: (number | null)[] }[]): TableData {
  return {
    columns: ["Interval", ...cols.map((c) => c.name)],
    rows: d.range.buckets.map((b, i) => [fmtBucket(b, d.range.bucketMs), ...cols.map((c) => fmtValue(c.unit, c.values[i]))]),
    csvColumns: ["interval_start", ...cols.map((c) => csvHead(c.name, c.unit))],
    csvRows: d.range.buckets.map((b, i) => [b, ...cols.map((c) => (c.values[i] == null ? null : Math.round(c.values[i]! * 100) / 100))]),
  };
}
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, "");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function OperationsMonitor() {
  const { config } = useData();
  const [range, setRange] = usePersistentState<MonitorRange>("bf.mon.range", "24h");
  const [bucket, setBucket] = usePersistentState<MonitorBucket>("bf.mon.bucket", "auto");
  const [live, setLive] = usePersistentState<boolean>("bf.mon.live", true);
  const { data, error, stale, reload } = useMonitoring(range, bucket, live);
  const [selStart, setSelStart] = useState<string | null>(null);
  const [component, setComponent] = useState<MonitorComponent | null>(null);
  const [failuresOnly, setFailuresOnly] = useState(false);
  const activityRef = useRef<HTMLElement>(null);
  useEffect(() => setSelStart(null), [range, bucket]);

  const selIndex = data && selStart ? data.range.buckets.indexOf(selStart) : -1;
  const select = (i: number | null) => setSelStart(i === null || !data ? null : data.range.buckets[i] ?? null);
  const filtered = selStart !== null || component !== null || failuresOnly;
  const clearFilters = () => { setSelStart(null); setComponent(null); setFailuresOnly(false); };
  const toActivity = () => activityRef.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  const compLabel = (id: MonitorComponent | null) => data?.components.find((c) => c.id === id)?.label ?? id ?? "";
  const effectiveDiffers = data && bucket !== "auto" && data.range.bucketMs !== INTERVAL_MS[bucket];

  return (
    <div className="page mon">
      <div className="page-head">
        <div>
          <h1>Operations Monitor</h1>
          <p>How the booking pipeline is performing over time. Every figure is computed from the audit log and the Shipment Reader call log. Nothing is sampled or estimated.</p>
        </div>
      </div>

      <div className="mon-filters" role="toolbar" aria-label="Dashboard filters">
        <Segmented label="Time range" value={range} options={RANGES} onChange={setRange} />
        <label className="mon-select">
          <span>Interval</span>
          <select value={bucket} onChange={(e) => setBucket(e.target.value as MonitorBucket)}>
            {INTERVALS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        {data && <span className="xs faint">{bucket === "auto" || effectiveDiffers ? `${effectiveDiffers ? "Too many points, using" : "Using"} ${fmtInterval(data.range.bucketMs)} intervals` : ""}</span>}
        <span className="spacer" />
        {data && <span className="mon-updated" title={data.generatedAt}>Updated {new Date(data.generatedAt).toLocaleTimeString([], { hour12: false })}</span>}
        <button type="button" className={`mon-live ${live ? "on" : ""}`} role="switch" aria-checked={live} onClick={() => setLive(!live)} title={`Refresh every ${REFRESH_MS / 1000} s`}>
          <i aria-hidden="true" />Live
        </button>
        <Button size="sm" variant="ghost" onClick={() => void reload()} aria-label="Refresh now"><Icon name="refresh" size={15} />Refresh</Button>
      </div>

      {filtered && (
        <div className="mon-chips" aria-live="polite">
          <span>Activity log filtered to</span>
          {selStart && data && <button type="button" className="chip" onClick={() => setSelStart(null)} aria-label="Clear the interval filter">{fmtBucket(selStart, data.range.bucketMs)}<Icon name="x" size={12} /></button>}
          {component && <button type="button" className="chip" onClick={() => setComponent(null)} aria-label="Clear the component filter">{compLabel(component)}<Icon name="x" size={12} /></button>}
          {failuresOnly && <button type="button" className="chip" onClick={() => setFailuresOnly(false)} aria-label="Show all events, not only failures">Failures only<Icon name="x" size={12} /></button>}
          <button type="button" className="linkish" onClick={toActivity}>View activity</button>
          <button type="button" className="linkish" onClick={clearFilters}>Clear all</button>
        </div>
      )}

      {error && data && <p className="mon-warn" role="status"><Icon name="alert" size={14} />Could not refresh ({error}). Showing data from {new Date(data.generatedAt).toLocaleTimeString([], { hour12: false })}.</p>}

      {!data ? (
        error ? (
          <div className="card"><ErrorState message={`The monitoring data could not be loaded: ${error}`} /><div className="row" style={{ justifyContent: "center", marginTop: 12 }}><Button onClick={() => void reload()}>Try again</Button></div></div>
        ) : <MonitorSkeleton />
      ) : (
        <div className={`mon-body ${stale ? "is-stale" : ""}`} aria-busy={stale}>
          {config?.readerMode === "recorded" && <p className="mon-note"><Icon name="info" size={14} />The Shipment Reader is running on recorded fixtures, so it makes no API calls and its latency reflects fixture reads.</p>}
          {data.totals.untaggedReaderCalls > 0 && <p className="mon-note"><Icon name="info" size={14} />{plural(data.totals.untaggedReaderCalls, "Shipment Reader call")} in this period were logged before calls were tagged by origin and may include evaluation runs.</p>}
          {data.totals.events === 0 && (
            <div className="mon-empty card">
              <EmptyState icon="activity" title={`No pipeline activity in ${RANGE_TEXT[range]}`}>
                {range === "all" ? "Run a morning batch to start collecting data." : "Widen the time range to see earlier activity."}
              </EmptyState>
              {range !== "all" && <Button size="sm" onClick={() => setRange("all")}>Show all recorded time</Button>}
            </div>
          )}

          <div className="mon-kpis">{data.kpis.map((k) => <StatTile key={k.id} kpi={k} period={PERIOD[range]} />)}</div>

          <div className="mon-grid">
            <ChartCard className="span-8" title="Throughput" sub="Emails read, booking requests created and bookings confirmed in each interval" csvName={`throughput-${stamp()}`}
              table={seriesTable(data, [
                { name: "Emails read", unit: "count", values: data.throughput.emails },
                { name: "Requests created", unit: "count", values: data.throughput.requests },
                { name: "Bookings confirmed", unit: "count", values: data.throughput.confirmed },
              ])}>
              <TimeSeries label="Throughput" buckets={data.range.buckets} bucketMs={data.range.bucketMs} unit="count" selected={selIndex} onSelect={select}
                lines={[
                  { id: "emails", name: "Emails read", color: "var(--series-1)", values: data.throughput.emails },
                  { id: "requests", name: "Requests", color: "var(--series-2)", values: data.throughput.requests },
                  { id: "confirmed", name: "Confirmed", color: "var(--series-3)", values: data.throughput.confirmed },
                ]} />
            </ChartCard>

            <ChartCard className="span-4" title="Outcome mix" sub="Where requests created in this period are now">
              <RankedBars ariaLabel="Requests by current state" empty="No requests were created in this period."
                rows={data.outcomes.map((o) => ({ id: o.state, label: STATE_LABELS[o.state], value: o.count }))} />
            </ChartCard>

            <ChartCard className="span-6" title="Pipeline latency" sub="From an email arriving to the pipeline deciding its outcome" csvName={`pipeline-latency-${stamp()}`}
              table={seriesTable(data, [
                { name: "p50", unit: "ms", values: data.pipelineLatency.p50 }, { name: "p95", unit: "ms", values: data.pipelineLatency.p95 },
                { name: "Emails measured", unit: "count", values: data.pipelineLatency.samples },
              ])}>
              <TimeSeries label="Pipeline latency" buckets={data.range.buckets} bucketMs={data.range.bucketMs} unit="ms" selected={selIndex} onSelect={select}
                footer={(i) => (data.pipelineLatency.samples[i] ? plural(data.pipelineLatency.samples[i]!, "email") + " measured" : null)}
                emptyText="No emails were processed in this period"
                lines={[
                  { id: "p50", name: "p50", color: "var(--series-1)", values: data.pipelineLatency.p50 },
                  { id: "p95", name: "p95", color: "var(--series-2)", values: data.pipelineLatency.p95 },
                ]} />
            </ChartCard>

            <ChartCard className="span-6" title="Shipment Reader API" sub="Latency per Claude call (lines) and calls per interval (columns below)" csvName={`reader-api-${stamp()}`}
              table={seriesTable(data, [
                { name: "p50", unit: "ms", values: data.readerCalls.p50 }, { name: "p95", unit: "ms", values: data.readerCalls.p95 },
                { name: "Calls", unit: "count", values: data.readerCalls.calls }, { name: "Failed", unit: "count", values: data.readerCalls.failed },
              ])}>
              <TimeSeries label="Shipment Reader API latency and calls" buckets={data.range.buckets} bucketMs={data.range.bucketMs} unit="ms" selected={selIndex} onSelect={select}
                emptyText={config?.readerMode === "recorded" ? "Recorded mode makes no API calls" : "No Shipment Reader API calls in this period"}
                lines={[
                  { id: "p50", name: "p50", color: "var(--series-1)", values: data.readerCalls.p50 },
                  { id: "p95", name: "p95", color: "var(--series-2)", values: data.readerCalls.p95 },
                ]}
                volume={{ name: "Calls", stacks: [
                  { id: "ok", name: "Succeeded", color: "var(--viz-deemph)", values: data.readerCalls.calls.map((c, i) => c - data.readerCalls.failed[i]!) },
                  { id: "failed", name: "Failed", color: "var(--delta-bad)", values: data.readerCalls.failed },
                ] }} />
            </ChartCard>

            <ChartCard className="span-6" title="External call failure rate" sub="Failed Shipment Reader API calls and RouteGrid bookings, as a share of all such calls" csvName={`failure-rate-${stamp()}`}
              table={seriesTable(data, [
                { name: "Failure rate", unit: "percent", values: data.failureRate.rate },
                { name: "Calls", unit: "count", values: data.failureRate.operations }, { name: "Failed", unit: "count", values: data.failureRate.failures },
              ])}>
              <TimeSeries label="External call failure rate" buckets={data.range.buckets} bucketMs={data.range.bucketMs} unit="percent" area selected={selIndex} onSelect={select}
                emptyText="No external calls in this period"
                footer={(i) => (data.failureRate.operations[i] ? `${data.failureRate.failures[i]} of ${plural(data.failureRate.operations[i]!, "call")} failed` : null)}
                lines={[{ id: "rate", name: "Failure rate", color: "var(--series-1)", values: data.failureRate.rate }]} />
            </ChartCard>

            <ChartCard className="span-6" title="Waiting for a person" sub="Requests in a dispatcher's or Pieter's queue at the end of each interval" csvName={`queue-${stamp()}`}
              table={seriesTable(data, [{ name: "Waiting", unit: "count", values: data.queueDepth }])}>
              <TimeSeries label="Requests waiting for a person" buckets={data.range.buckets} bucketMs={data.range.bucketMs} unit="count" area step selected={selIndex} onSelect={select}
                lines={[{ id: "queue", name: "Waiting", color: "var(--series-1)", values: data.queueDepth }]} />
            </ChartCard>

            <ChartCard className="span-12" title="Activity by component" sub="Audit events per interval, one panel per part of the system. Select a panel to filter the activity log." csvName={`components-${stamp()}`}
              table={{
                columns: ["Interval", ...data.components.map((c) => c.label)],
                rows: data.range.buckets.map((b, i) => [fmtBucket(b, data.range.bucketMs), ...data.components.map((c) => c.counts[i]!)]),
                csvColumns: ["interval_start", ...data.components.map((c) => c.id)],
                csvRows: data.range.buckets.map((b, i) => [b, ...data.components.map((c) => c.counts[i]!)]),
              }}>
              <div className="multis">
                {data.components.map((c) => (
                  <MiniColumns key={c.id} label={c.label} total={c.total} buckets={data.range.buckets} bucketMs={data.range.bucketMs} values={c.counts}
                    active={component === c.id} onToggle={() => setComponent(component === c.id ? null : c.id)} selected={selIndex} onSelect={select} />
                ))}
              </div>
            </ChartCard>

            <ChartCard className="span-7" title="Step timings" sub="How long each step took, for work that started in this period"
              table={{
                columns: ["Step", "Runs", "p50", "p95", "Max", "Failed"],
                rows: data.stages.map((s) => [s.label, s.samples, fmtValue("ms", s.p50), fmtValue("ms", s.p95), fmtValue("ms", s.max), s.failures]),
                csvColumns: ["step", "runs", "p50_ms", "p95_ms", "max_ms", "failed"],
                csvRows: data.stages.map((s) => [s.id, s.samples, s.p50, s.p95, s.max, s.failures]),
              }} csvName={`step-timings-${stamp()}`}>
              <StepMatrix stages={data.stages} />
            </ChartCard>

            <ChartCard className="span-5" title="Failures" sub="Grouped by cause. Select one to list its events.">
              <RankedBars ariaLabel="Failures by cause" color="var(--delta-bad)" empty="No failures in this period." stacked
                isSelected={(id) => failuresOnly && data.failures.some((f) => f.category === id && f.source === "audit" && f.component === component)}
                rows={data.failures.map((f) => ({
                  id: f.category, label: f.category, value: f.count, selectable: f.source === "audit",
                  meta: `last ${new Date(f.last).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}${f.source === "calls" ? " · from the API call log" : ""}`,
                }))}
                onSelect={(id) => {
                  const f = data.failures.find((x) => x.category === id);
                  if (!f || f.source !== "audit") return;
                  const c = f.component;
                  const same = failuresOnly && component === c;
                  setComponent(same ? null : c); setFailuresOnly(!same);
                }} />
            </ChartCard>

            <ChartCard className="span-6" title="Time to a human decision" sub="Median wait from a request entering a person's queue to their first action on it" csvName={`decision-time-${stamp()}`}
              table={seriesTable(data, [{ name: "Median wait", unit: "ms", values: data.decisionWait.median }, { name: "Actions", unit: "count", values: data.decisionWait.samples }])}>
              <TimeSeries label="Time to a human decision" buckets={data.range.buckets} bucketMs={data.range.bucketMs} unit="ms" selected={selIndex} onSelect={select}
                emptyText="Nobody acted on a waiting request in this period"
                footer={(i) => (data.decisionWait.samples[i] ? plural(data.decisionWait.samples[i]!, "action") : null)}
                lines={[{ id: "median", name: "Median wait", color: "var(--series-1)", values: data.decisionWait.median }]} />
            </ChartCard>

            <ChartCard className="span-6" title="Why requests needed a person" sub="Checks that did not pass, and fields people corrected, for requests created in this period">
              <div className="mon-split">
                <div>
                  <h4>Checks that did not pass</h4>
                  <RankedBars ariaLabel="Checks that did not pass" empty="Every check passed." stacked rows={data.checksStopped.map((c) => ({ id: c.id, label: c.label, value: c.count, meta: c.id }))} />
                </div>
                <div>
                  <h4>Fields corrected by people</h4>
                  <RankedBars ariaLabel="Fields corrected" empty="No corrections in this period." stacked rows={data.corrections.map((c) => ({ id: c.field, label: c.field.replace(/_/g, " "), value: c.count }))} />
                </div>
              </div>
            </ChartCard>

            <ActivityLog ref={activityRef} data={data} selStart={selStart} component={component} failuresOnly={failuresOnly}
              setComponent={setComponent} setFailuresOnly={setFailuresOnly} clearInterval={() => setSelStart(null)} />
          </div>
        </div>
      )}
    </div>
  );
}

function StepMatrix({ stages }: { stages: MonitorStage[] }) {
  // Machines take milliseconds, a Claude call hundreds of them, people minutes: each group gets its own bar scale
  // so none hides the others, and a one-row group gets no bar (there is nothing to compare it with).
  const groups = [
    { title: "Pipeline steps", rows: stages.filter((s) => s.id !== "wait" && s.id !== "readerApi") },
    { title: "Shipment Reader (per Claude call)", rows: stages.filter((s) => s.id === "readerApi") },
    { title: "People", rows: stages.filter((s) => s.id === "wait") },
  ];
  return (
    <div className="matrix-wrap">
      <table className="table matrix">
        <thead><tr><th scope="col">Step</th><th scope="col" className="num">Runs</th><th scope="col">p50</th><th scope="col">p95</th><th scope="col" className="num">Max</th><th scope="col" className="num">Failed</th></tr></thead>
        {groups.map((g) => {
          const scale = g.rows.length > 1 ? Math.max(0, ...g.rows.map((r) => r.p95 ?? 0)) : 0;
          return (
            <tbody key={g.title}>
              <tr className="matrix-g"><th colSpan={6} scope="rowgroup">{g.title}</th></tr>
              {g.rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row">{r.label}</th>
                  <td className="num">{r.samples}</td>
                  <td><DataBar v={r.p50} max={scale} /></td>
                  <td><DataBar v={r.p95} max={scale} /></td>
                  <td className="num">{fmtValue("ms", r.max)}</td>
                  <td className={`num ${r.failures ? "is-bad" : ""}`}>{r.failures}</td>
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}
function DataBar({ v, max }: { v: number | null; max: number }) {
  return (
    <div className="dbar">
      <i style={{ width: v === null || !max ? 0 : `${Math.max(2, (v / max) * 100)}%` }} />
      <span>{v === null ? "–" : fmtDuration(v)}</span>
    </div>
  );
}

function ActivityLog({ ref, data, selStart, component, failuresOnly, setComponent, setFailuresOnly, clearInterval: clearSel }: {
  ref: Ref<HTMLElement>; data: MonitoringResponse; selStart: string | null; component: MonitorComponent | null; failuresOnly: boolean;
  setComponent: (c: MonitorComponent | null) => void; setFailuresOnly: (b: boolean) => void; clearInterval: () => void;
}) {
  const from = selStart ?? data.range.from;
  const to = selStart ? new Date(Date.parse(selStart) + data.range.bucketMs).toISOString() : data.range.to;
  const [res, setRes] = useState<MonitorEventsResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let off = false;
    setBusy(true);
    api.monitoringEvents({ from, to, component, failures: failuresOnly, limit: 200 })
      .then((r) => { if (!off) { setRes(r); setErr(null); } })
      .catch((e) => { if (!off) setErr(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (!off) setBusy(false); });
    return () => { off = true; };
  }, [from, to, component, failuresOnly, data.generatedAt]);
  const multiDay = new Date(from).toDateString() !== new Date(to).toDateString();
  const when = (iso: string) => new Date(iso).toLocaleString([], multiDay
    ? { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }
    : { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  const label = (id: MonitorComponent | null) => data.components.find((c) => c.id === id)?.label ?? "Other";
  const scope = [selStart ? fmtBucket(selStart, data.range.bucketMs) : "the whole period", component ? label(component) : null, failuresOnly ? "failures only" : null].filter(Boolean).join(" · ");

  return (
    <section ref={ref} className="card vcard span-12 mon-activity" aria-labelledby="mon-activity-h">
      <header className="vcard-h">
        <div className="vcard-t"><h3 id="mon-activity-h">Activity</h3><p>Audit events behind the charts: {scope}.</p></div>
        <div className="vcard-a">
          <label className="mon-select">
            <span>Component</span>
            <select value={component ?? ""} onChange={(e) => setComponent((e.target.value || null) as MonitorComponent | null)}>
              <option value="">All</option>
              {data.components.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          <button type="button" className="vbtn" aria-pressed={failuresOnly} onClick={() => setFailuresOnly(!failuresOnly)}><Icon name="alert" size={14} /><span>Failures only</span></button>
          {selStart && <button type="button" className="vbtn" onClick={clearSel}><Icon name="x" size={14} /><span>Whole period</span></button>}
        </div>
      </header>
      {err && !res ? <ErrorState message={`The activity could not be loaded: ${err}`} /> : !res ? <div className="stack">{[0, 1, 2, 3].map((k) => <Skeleton key={k} h={18} />)}</div> : res.events.length === 0 ? (
        <EmptyState icon="activity" title="No events match these filters">
          {component || failuresOnly || selStart ? "Clear a filter above to see more." : "Nothing was logged in this period."}
        </EmptyState>
      ) : (
        <div className={`vtable-wrap act-wrap ${busy ? "is-stale" : ""}`}>
          <table className="table act">
            <thead><tr><th scope="col">Time</th><th scope="col">Component</th><th scope="col">Event</th><th scope="col">What happened</th><th scope="col">Request</th></tr></thead>
            <tbody>
              {res.events.map((e) => (
                <tr key={e.id} className={`${e.requestId ? "click" : ""} ${e.failure ? "is-fail" : ""}`} onClick={() => e.requestId && go("command", e.requestId)}>
                  <td className="nowrap num-cell">{when(e.ts)}</td>
                  <td className="nowrap">{label(e.component)}</td>
                  <td className="mono nowrap">{e.failure && <Icon name="alert" size={12} label="Failure" />}{e.type}</td>
                  <td className="act-sum">{e.summary}</td>
                  <td className="nowrap">{e.requestId ? <a href={`#/command/${encodeURIComponent(e.requestId)}`} onClick={(ev) => ev.stopPropagation()}>{e.requestId.slice(0, 14)}</a> : <span className="faint">–</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {res && res.total > 0 && (
        <footer className="act-foot">
          <span>Showing {res.events.length} of {res.total.toLocaleString()} events, newest first.</span>
          <span className="spacer" />
          <a href="#/activity">Open the full audit log</a>
        </footer>
      )}
    </section>
  );
}

function MonitorSkeleton() {
  return (
    <div className="mon-body" aria-busy="true" aria-label="Loading the dashboard">
      <div className="mon-kpis">{Array.from({ length: 6 }, (_, k) => <div key={k} className="ktile"><Skeleton h={12} w="60%" /><Skeleton h={28} w="45%" /><Skeleton h={10} w="80%" /></div>)}</div>
      <div className="mon-grid">
        {["span-8", "span-4", "span-6", "span-6"].map((c, k) => <div key={k} className={`card ${c}`}><Skeleton h={14} w="40%" /><div style={{ height: 12 }} /><Skeleton h={180} /></div>)}
      </div>
    </div>
  );
}
