import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { go } from "../hooks/useRoute.ts";
import { useToast } from "../components/Toast.tsx";
import { item, page } from "../motion.ts";
import { ColumnChart, Donut, LineChart, bucket } from "../components/charts.tsx";
import { Badge, BarList, Button, Card, EmptyState, ErrorState, Kpi, Segmented, SkeletonList, fmtTime, type Tone } from "../components/ui.tsx";

// ---------- API (Agent Monitor endpoints) ----------
async function get<T>(u: string): Promise<T> { const r = await fetch(u, { credentials: "same-origin" }); const b = await r.json(); if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`); return b; }
async function post<T>(u: string, body: unknown): Promise<T> { const r = await fetch(u, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); const b = await r.json(); if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`); return b; }
interface Run { id: string; status: "running" | "completed" | "failed"; startedAt: string; finishedAt: string | null; datasets: string[]; reader: string; datasetVersion: string; total: number; passed: number; failed: number; critical: number; error: string | null }
interface Diff { check: string; expected: unknown; actual: unknown; ok: boolean }
interface Result { evalId: string; dataset: string; category: string; severity: string; description: string; verdict: string; score: number; judge: string; semanticAssessment: { verdict: "pass" | "concern" | "inconclusive"; score: number | null; reason: string } | null; failureCategory: string | null; reason: string; diffs: Diff[]; input: unknown; expected: unknown; actual: unknown; traceRef: string | null; durationMs: number }
interface Dataset { dataset: string; version: string; description: string; groundTruth: string; cases: { id: string; category: string; severity: string; description: string }[] }
interface Exec { traceId: string; emailId: string | null; startedAt: string; durationMs: number; events: number; finalState: string | null; status: string; errorCount: number }
interface Span { id: string; component: string; type: string; actor: string; startedAt: string; durationMs: number; status: string; summary: string; requestId: string | null; data: unknown; children: Span[] }

const VERDICT_TONE: Record<string, Tone> = { pass: "ok", fail: "bad", partial: "warn", inconclusive: "muted" };
const SEV_TONE: Record<string, Tone> = { critical: "bad", high: "warn", medium: "info", low: "muted" };
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const dur = (r: Run) => (r.finishedAt ? `${((Date.parse(r.finishedAt) - Date.parse(r.startedAt)) / 1000).toFixed(1)} s` : "…");
const fmt = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "string" ? v : JSON.stringify(v));

type Tab = "overview" | "evals" | "traces" | "errors" | "tokens" | "insights";

export default function AgentMonitor({ sub }: { sub: string | null }) {
  const [kind, id] = (sub ?? "overview").split(":") as [string, string | undefined];
  const tab: Tab = kind === "run" || kind === "case" || kind === "compare" ? "evals" : kind === "trace" ? "traces" : (["overview", "evals", "traces", "errors", "tokens", "insights"].includes(kind) ? kind : "overview") as Tab;
  return (
    <motion.div className="page" variants={page} initial="initial" animate="enter">
      <motion.div variants={item} className="page-head">
        <div><h1>Agent Monitor</h1><p>How the Shipment Reader and the booking workflow behave: evaluation runs against hand-written ground truth, and the trace of every real execution.</p></div>
      </motion.div>
      <motion.div variants={item} style={{ marginBottom: 24 }}>
        <Segmented label="Agent Monitor section" value={tab} onChange={(t) => go("monitor", t)} options={[{ id: "overview", label: "Overview" }, { id: "evals", label: "Evaluations" }, { id: "traces", label: "Live traces" }, { id: "errors", label: "Errors" }, { id: "tokens", label: "Tokenomics" }, { id: "insights", label: "Judge Insights" }]} />
      </motion.div>
      {kind === "run" && id ? <RunDetail id={id} /> : kind === "case" && id ? <CaseDetail id={id} /> : kind === "compare" && id ? <Compare pair={id} /> : kind === "trace" && id ? <TraceDetail id={id} />
        : tab === "overview" ? <Overview /> : tab === "evals" ? <Evaluations /> : tab === "traces" ? <Traces /> : tab === "tokens" ? <Tokenomics /> : tab === "insights" ? <JudgeInsights /> : <Errors />}
    </motion.div>
  );
}

function useLoad<T>(url: string | null, pollWhile?: (d: T) => boolean) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => { if (!url) return; try { setData(await get<T>(url)); setErr(null); } catch (e) { setErr((e as Error).message); } }, [url]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (!data || !pollWhile?.(data)) return; const t = setInterval(load, 800); return () => clearInterval(t); }, [data, load, pollWhile]);
  return { data, err, reload: load };
}

interface Ev { id: number; ts: string; type: string; summary: string; data: unknown }
function Overview() {
  const runs = useLoad<Run[]>("/api/evals/runs");
  const ex = useLoad<Exec[]>("/api/traces");
  const ev = useLoad<Ev[]>("/api/events");
  if (runs.err || ex.err) return <ErrorState message={runs.err ?? ex.err ?? ""} />;
  if (!runs.data || !ex.data || !ev.data) return <SkeletonList />;
  const done = runs.data.filter((r) => r.status === "completed");
  const last = done[0], prev = done[1];
  const lat = ex.data.map((e) => e.durationMs).sort((a, b) => a - b);
  const p95 = lat.length ? lat[Math.min(lat.length - 1, Math.floor(lat.length * 0.95))]! : 0;
  const avg = lat.length ? Math.round(lat.reduce((a, b) => a + b, 0) / lat.length) : 0;
  const tb = bucket(ex.data, (e) => Date.parse(e.startedAt), 12);
  const posts = ev.data.filter((e) => e.type === "routegrid.create");
  const st = (e: Ev) => (e.data as { status?: number } | null)?.status;
  const rb = bucket(posts, (e) => Date.parse(e.ts), 10);
  const latBuckets = [50, 200, 1000, 5000, 30000, Infinity];
  const latLabels = ["<50ms", "<200ms", "<1s", "<5s", "<30s", "≥30s"];
  const hist = latBuckets.map((ub, i) => lat.filter((v) => v < ub && v >= (latBuckets[i - 1] ?? 0)).length);
  const trend = [...done].reverse().slice(-12);
  const rgOk = posts.filter((e) => st(e) === 201).length;
  return (
    <div className="stack" style={{ gap: 24 }}>
      <div className="grid kpis">
        <Kpi label="Agent executions" value={ex.data.length} hint={`${ex.data.filter((e) => e.status === "ok").length} clean · ${ex.data.filter((e) => e.status !== "ok").length} need attention`} onClick={() => go("monitor", "traces")} />
        <Kpi label="Eval pass rate %" value={last ? pct(last.passed, last.total) : 0} tone="ok" hint={last ? `${last.reader}${prev ? ` · prev ${pct(prev.passed, prev.total)}%` : ""}` : "no completed run"} onClick={() => go("monitor", "evals")} />
        <Kpi label="Critical failures" value={last?.critical ?? 0} tone="bad" hint="latest completed run" />
        <Kpi label="RouteGrid success %" value={pct(rgOk, posts.length)} tone="info" hint={`${rgOk}/${posts.length} POST /bookings returned 201`} />
      </div>
      <div className="grid two">
        <Card title="Executions over time" action={<span className="xs faint">stacked by outcome</span>}>
          <ColumnChart labels={tb.labels} series={[
            { name: "Clean", color: "var(--ok)", values: tb.groups.map((g) => g.filter((e) => e.status === "ok").length) },
            { name: "Needs attention", color: "var(--warn)", values: tb.groups.map((g) => g.filter((e) => e.status === "attention").length) },
            { name: "Error", color: "var(--bad)", values: tb.groups.map((g) => g.filter((e) => e.status === "error").length) },
          ]} empty="No executions yet" />
        </Card>
        <Card title="Execution status">
          <Donut parts={[{ label: "Clean", value: ex.data.filter((e) => e.status === "ok").length, color: "var(--ok)" }, { label: "Needs attention", value: ex.data.filter((e) => e.status === "attention").length, color: "var(--warn)" }, { label: "Error", value: ex.data.filter((e) => e.status === "error").length, color: "var(--bad)" }]} />
        </Card>
      </div>
      <div className="grid halves">
        <Card title="Evaluation pass rate trend" action={<span className="xs faint">last {trend.length} completed runs</span>}>
          <LineChart labels={trend.map((r) => r.id.slice(11, 15))} values={trend.map((r) => pct(r.passed, r.total))} max={100} unit="%" empty="No completed evaluation runs" />
        </Card>
        <Card title="Critical failures per run"><ColumnChart labels={trend.map((r) => r.id.slice(11, 15))} series={[{ name: "Critical", color: "var(--bad)", values: trend.map((r) => r.critical) }]} empty="No critical failures recorded" /></Card>
      </div>
      <div className="grid halves">
        <Card title="Execution latency distribution" action={<span className="xs faint">avg {avg.toLocaleString()} ms · P95 {p95.toLocaleString()} ms</span>}>
          <ColumnChart labels={latLabels} series={[{ name: "Executions", color: "var(--info)", values: hist }]} empty="No executions yet" />
          <div className="xs faint">From persisted timestamps; includes time waiting for people when a request was acted on later.</div>
        </Card>
        <Card title="RouteGrid calls over time" action={<span className="xs faint">POST /bookings by response</span>}>
          <ColumnChart labels={rb.labels} series={[
            { name: "201", color: "var(--ok)", values: rb.groups.map((g) => g.filter((e) => st(e) === 201).length) },
            { name: "429", color: "var(--warn)", values: rb.groups.map((g) => g.filter((e) => st(e) === 429).length) },
            { name: "400 / 503 / timeout", color: "var(--bad)", values: rb.groups.map((g) => g.filter((e) => [400, 503, 0].includes(st(e) ?? -1)).length) },
          ]} empty="Nothing sent to RouteGrid yet" />
        </Card>
      </div>
    </div>
  );
}

interface Call { ts: string; model: string; kind: "email" | "attachment" | "judge"; emailId: string; attempt: number; ok: boolean; error: string | null; inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number; latencyMs: number; promptVersion: string }
function Tokenomics() {
  const { data, err } = useLoad<{ model: string; readerMode: string; pricing: { inputPerMTok: number | null; outputPerMTok: number | null; currency: string }; calls: Call[] }>("/api/usage");
  if (err) return <ErrorState message={err} />;
  if (!data) return <SkeletonList />;
  const c = data.calls, ok = c.filter((x) => x.ok);
  const sum = (f: (x: Call) => number, rows = c) => rows.reduce((a, x) => a + f(x), 0);
  const inT = sum((x) => x.inputTokens), outT = sum((x) => x.outputTokens);
  const priced = data.pricing.inputPerMTok != null && data.pricing.outputPerMTok != null;
  const cost = (x: Call) => (priced ? (x.inputTokens * data.pricing.inputPerMTok! + x.outputTokens * data.pricing.outputPerMTok!) / 1e6 : 0);
  const b = bucket(c, (x) => Date.parse(x.ts), 12);
  const emails = [...new Set(ok.map((x) => x.emailId))];
  const perEmail = emails.map((e) => ({ label: e, value: sum((x) => x.inputTokens + x.outputTokens, ok.filter((x) => x.emailId === e)), tone: "accent" as const }));
  const errKey = (x: Call) => (x.error ?? "unknown").replace(/\s*\(request_id[^)]*\)/, "").trim();
  const errors = [...c.filter((x) => !x.ok).reduce((m, x) => m.set(errKey(x), (m.get(errKey(x)) ?? 0) + 1), new Map<string, number>())];
  return (
    <div className="stack" style={{ gap: 24 }}>
      <Card>
        <div className="row wrap"><strong>LLM usage · {data.model}</strong><Badge tone="info">{data.readerMode} reader</Badge><span className="spacer" />
          <span className="xs faint">{priced ? `Pricing from .env: ${data.pricing.inputPerMTok} / ${data.pricing.outputPerMTok} ${data.pricing.currency} per 1M input / output tokens` : "No prices configured (LLM_PRICE_INPUT_PER_MTOK / LLM_PRICE_OUTPUT_PER_MTOK) – cost is not estimated"}</span></div>
        <div className="xs faint" style={{ marginTop: 6 }}>Token counts are the API's own `usage` figures per reader and judge call. Recorded-fixture runs make no reader API calls.</div>
      </Card>
      <div className="grid kpis">
        <Kpi label="API calls" value={c.length} hint={`${ok.length} succeeded · ${c.length - ok.length} failed`} />
        <Kpi label="Input tokens" value={inT} tone="accent" hint={`${sum((x) => x.cacheReadTokens)} from cache`} />
        <Kpi label="Output tokens" value={outT} tone="info" />
        <Kpi label={priced ? `Cost (${data.pricing.currency} ×1000)` : "Avg tokens / email"} value={priced ? Math.round(sum(cost) * 1000) : emails.length ? Math.round((inT + outT) / emails.length) : 0} tone="warn" hint={priced ? `${sum(cost).toFixed(4)} ${data.pricing.currency} total` : `${emails.length} emails read successfully`} />
      </div>
      {c.length === 0 ? <Card><EmptyState icon="chart" title="No Shipment Reader API calls recorded yet">Run the morning batch or an evaluation with the live Claude reader.</EmptyState></Card> : (
        <>
          <div className="grid two">
            <Card title="Tokens over time"><ColumnChart labels={b.labels} series={[{ name: "Input", color: "var(--accent)", values: b.groups.map((g) => sum((x) => x.inputTokens, g)) }, { name: "Output", color: "var(--info)", values: b.groups.map((g) => sum((x) => x.outputTokens, g)) }]} empty="Calls recorded, but no tokens were consumed (all failed)" /></Card>
            <Card title="Call outcomes"><Donut parts={[{ label: "Succeeded", value: ok.length, color: "var(--ok)" }, { label: "Failed", value: c.length - ok.length, color: "var(--bad)" }]} /></Card>
          </div>
          <div className="grid halves">
            <Card title="Calls over time by type"><ColumnChart labels={b.labels} series={[{ name: "Email text", color: "var(--accent)", values: b.groups.map((g) => g.filter((x) => x.kind === "email").length) }, { name: "Attachment (vision)", color: "var(--warn)", values: b.groups.map((g) => g.filter((x) => x.kind === "attachment").length) }, { name: "LLM judge", color: "var(--info)", values: b.groups.map((g) => g.filter((x) => x.kind === "judge").length) }]} /></Card>
            <Card title="API latency per call (ms)"><LineChart labels={c.map((x) => x.emailId.replace("email-", "#"))} values={c.map((x) => x.latencyMs)} unit="ms" /></Card>
          </div>
          <div className="grid halves">
            <Card title={priced ? "Cost per email" : "Tokens per email"}><BarList rows={priced ? perEmail.map((r) => ({ ...r, value: Math.round(sum(cost, ok.filter((x) => x.emailId === r.label)) * 1e6) / 1e6 })) : perEmail} emptyText="No successful calls yet" /></Card>
            <Card title="Failed calls by error">{errors.length === 0 ? <EmptyState icon="check" title="No failed calls" /> : <table className="table"><tbody>{errors.map(([e, n]) => <tr key={e}><td className="xs">{e}</td><td className="mono">{n}</td></tr>)}</tbody></table>}</Card>
          </div>
        </>
      )}
    </div>
  );
}

function Evaluations() {
  const toast = useToast();
  const runs = useLoad<Run[]>("/api/evals/runs", (d) => d.some((r) => r.status === "running"));
  const ds = useLoad<Dataset[]>("/api/evals/datasets");
  const [selected, setSelected] = useState<string[]>([]);
  const [status, setStatus] = useState<"all" | "completed" | "failed" | "running">("all");
  const [cmp, setCmp] = useState<string[]>([]);
  const start = async (body: object) => {
    try { const r = await post<Run>("/api/evals/runs", body); toast.push("info", `Run ${r.id} queued`); await runs.reload(); } catch (e) { toast.push("bad", (e as Error).message); }
  };
  const list = (runs.data ?? []).filter((r) => status === "all" || r.status === status);
  return (
    <div className="stack" style={{ gap: 24 }}>
      <Card title="Run evaluations" action={<span className="xs faint">isolated pipeline · fake RouteGrid · never books for real</span>}>
        {!ds.data ? <SkeletonList rows={2} /> : (
          <>
            <div className="row wrap" style={{ marginBottom: 12 }}>
              {ds.data.map((d) => (
                <label key={d.dataset} className="seg" style={{ padding: "6px 10px", cursor: "pointer" }} title={d.description}>
                  <input type="checkbox" checked={selected.includes(d.dataset)} onChange={(e) => setSelected(e.target.checked ? [...selected, d.dataset] : selected.filter((x) => x !== d.dataset))} />
                  <span className="small">&nbsp;{d.dataset.replace(/_/g, " ")} <span className="faint">({d.cases.length})</span></span>
                </label>
              ))}
            </div>
            <div className="row wrap">
              <Button variant="primary" onClick={() => start({ datasets: selected.length ? selected : undefined })}>{selected.length ? `Run ${selected.length} dataset(s)` : `Run all ${ds.data.reduce((a, d) => a + d.cases.length, 0)} cases`}</Button>
              <Button onClick={() => start({ datasets: selected.length ? selected : undefined, reader: "live" })} title="Uses Claude for extraction instead of recorded fixtures">Run with live Claude reader</Button>
              <Button onClick={() => start({ datasets: selected.length ? selected : undefined, judge: "llm" })} title="Adds a semantic Claude assessment without changing deterministic verdicts">Run with LLM judge</Button>
              {runs.data?.[0] && runs.data[0].failed > 0 && <Button onClick={() => start({ rerunFailedOf: runs.data![0]!.id })}>Re-run failed of latest</Button>}
              <span className="spacer" />
              {cmp.length === 2 && <Button onClick={() => go("monitor", `compare:${cmp[1]}|${cmp[0]}`)}>Compare selected runs</Button>}
            </div>
          </>
        )}
      </Card>
      <Card title="Evaluation runs" action={<Segmented label="Status filter" value={status} onChange={setStatus} options={[{ id: "all", label: "All" }, { id: "completed", label: "Completed" }, { id: "running", label: "Running" }, { id: "failed", label: "Failed" }]} />}>
        {runs.err ? <ErrorState message={runs.err} /> : !runs.data ? <SkeletonList /> : list.length === 0 ? <EmptyState icon="chart" title="No runs yet">Start a run above.</EmptyState> : (
          <div style={{ overflow: "auto" }}>
            <table className="table">
              <thead><tr><th>Compare</th><th>Run</th><th>Datasets</th><th>Reader</th><th>Cases</th><th>Passed</th><th>Failed</th><th>Critical</th><th>Pass rate</th><th>Duration</th><th>Started</th><th>Status</th></tr></thead>
              <tbody>
                {list.map((r) => (
                  <tr key={r.id} className="click" onClick={() => go("monitor", `run:${r.id}`)}>
                    <td onClick={(e) => e.stopPropagation()}><input type="checkbox" aria-label={`Compare ${r.id}`} checked={cmp.includes(r.id)} onChange={(e) => setCmp(e.target.checked ? [...cmp, r.id].slice(-2) : cmp.filter((x) => x !== r.id))} /></td>
                    <td className="mono xs">{r.id}</td><td className="xs">{r.datasets.length === 6 ? "all" : r.datasets.join(", ")}</td><td className="xs">{r.reader}</td>
                    <td>{r.total}</td><td>{r.passed}</td><td>{r.failed}</td><td>{r.critical ? <Badge tone="bad">{r.critical}</Badge> : 0}</td><td><strong>{pct(r.passed, r.total)}%</strong></td>
                    <td className="xs">{dur(r)}</td><td className="xs">{fmtTime(r.startedAt)}</td>
                    <td><Badge tone={r.status === "completed" ? (r.critical ? "bad" : "ok") : r.status === "running" ? "info" : "bad"} pulse={r.status === "running"}>{r.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function RunDetail({ id }: { id: string }) {
  const { data, err } = useLoad<{ run: Run; results: Result[] }>(`/api/evals/runs/${encodeURIComponent(id)}`, (d) => d.run.status === "running");
  const [f, setF] = useState<"all" | "failed" | "critical">("all");
  const cats = useMemo(() => {
    const m = new Map<string, { p: number; t: number }>();
    for (const r of data?.results ?? []) { const c = m.get(r.category) ?? { p: 0, t: 0 }; c.t++; if (r.verdict === "pass") c.p++; m.set(r.category, c); }
    return [...m.entries()].map(([label, v]) => ({ label: `${label.replace(/_/g, " ")} (${v.p}/${v.t})`, value: pct(v.p, v.t), tone: (v.p === v.t ? "ok" : "warn") as Tone }));
  }, [data]);
  if (err) return <ErrorState message={err} />;
  if (!data) return <SkeletonList />;
  const { run, results } = data;
  const shown = results.filter((r) => f === "all" || (f === "failed" ? r.verdict !== "pass" : r.verdict !== "pass" && r.severity === "critical"));
  return (
    <div className="stack" style={{ gap: 24 }}>
      <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => go("monitor", "evals")}>← All runs</button>
      <div className="grid kpis">
        <Kpi label="Pass rate %" value={pct(run.passed, run.total)} tone={run.critical ? "bad" : "ok"} hint={`${run.passed}/${run.total} cases`} />
        <Kpi label="Failed" value={run.failed} tone="warn" />
        <Kpi label="Critical failures" value={run.critical} tone="bad" hint="fail the run whatever the average" />
        <Kpi label="Cases" value={run.total} hint={`${run.status} · ${dur(run)}`} />
      </div>
      <Card title={`Run ${run.id}`} action={<Badge tone={run.status === "completed" ? (run.critical ? "bad" : "ok") : run.status === "running" ? "info" : "bad"} pulse={run.status === "running"}>{run.critical ? "failed – critical" : run.status}</Badge>}>
        <div className="small muted">Reader: {run.reader} · dataset version {run.datasetVersion} · judge: {results.some((r) => r.judge === "llm") ? "deterministic + LLM semantic signal" : "deterministic"} · started {new Date(run.startedAt).toLocaleString()}{run.error ? ` · ${run.error}` : ""}</div>
      </Card>
      <Card title="Score by category"><BarList rows={cats} /></Card>
      <Card title="Cases" action={<Segmented label="Case filter" value={f} onChange={setF} options={[{ id: "all", label: `All ${results.length}` }, { id: "failed", label: `Failed ${results.filter((r) => r.verdict !== "pass").length}` }, { id: "critical", label: "Critical" }]} />}>
        {shown.length === 0 ? <EmptyState icon="check" title={f === "all" ? "No results yet" : "No failing cases"} /> : (
          <table className="table"><thead><tr><th>Case</th><th>Category</th><th>Severity</th><th>Verdict</th><th>Score</th><th>Reason</th></tr></thead>
            <tbody>{shown.map((r) => (
              <tr key={r.evalId} className="click" onClick={() => go("monitor", `case:${run.id}|${r.evalId}`)}>
                <td><div className="mono xs">{r.evalId}</div><div className="xs muted">{r.description}</div></td><td className="xs">{r.category.replace(/_/g, " ")}</td>
                <td><Badge tone={SEV_TONE[r.severity]}>{r.severity}</Badge></td><td><Badge tone={VERDICT_TONE[r.verdict]}>{r.verdict}</Badge></td>
                <td className="mono xs">{r.score.toFixed(2)}</td><td className="xs muted">{r.reason}</td>
              </tr>))}</tbody></table>
        )}
      </Card>
    </div>
  );
}

function CaseDetail({ id }: { id: string }) {
  const [runId, evalId] = id.split("|") as [string, string];
  const { data, err } = useLoad<{ run: Run; results: Result[] }>(`/api/evals/runs/${encodeURIComponent(runId)}`);
  if (err) return <ErrorState message={err} />;
  if (!data) return <SkeletonList />;
  const r = data.results.find((x) => x.evalId === evalId);
  if (!r) return <EmptyState title="Case not found in this run" />;
  return (
    <div className="stack" style={{ gap: 24 }}>
      <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => go("monitor", `run:${runId}`)}>← Run {runId}</button>
      <Card>
        <div className="row wrap"><h2 className="mono" style={{ fontSize: 20 }}>{r.evalId}</h2><Badge tone={VERDICT_TONE[r.verdict]} large>{r.verdict.toUpperCase()}</Badge><Badge tone={SEV_TONE[r.severity]} large>{r.severity}</Badge><span className="spacer" />
          {r.traceRef && <button className="btn sm" onClick={() => go("studio", r.traceRef)}>Open request in Studio</button>}</div>
        <p className="muted" style={{ margin: "8px 0 0" }}>{r.description}</p>
        <div className="small" style={{ marginTop: 12 }}><strong>Judge ({r.judge}):</strong> {r.reason}</div>
        {r.failureCategory && <div className="small" style={{ marginTop: 4 }}>Failure category: <code>{r.failureCategory}</code> · score {r.score.toFixed(2)} · {r.durationMs} ms</div>}
        {r.semanticAssessment && <div className="small" style={{ marginTop: 8 }}><strong>LLM semantic assessment:</strong> <Badge tone={r.semanticAssessment.verdict === "pass" ? "ok" : r.semanticAssessment.verdict === "concern" ? "warn" : "muted"}>{r.semanticAssessment.verdict}</Badge> {r.semanticAssessment.score == null ? "" : `· ${Math.round(r.semanticAssessment.score * 100)}% · `}{r.semanticAssessment.reason}</div>}
      </Card>
      <Card title="Expected vs actual">
        <table className="table"><thead><tr><th>Check</th><th>Expected (ground truth)</th><th>Actual (system)</th><th>Result</th></tr></thead>
          <tbody>{r.diffs.map((d, i) => (
            <tr key={i} className={d.ok ? "" : "f-conflict"}><td>{d.check}</td><td className="mono xs">{fmt(d.expected)}</td><td className="mono xs">{fmt(d.actual)}</td><td><Badge tone={d.ok ? "ok" : "bad"}>{d.ok ? "PASS" : "FAIL"}</Badge></td></tr>
          ))}</tbody></table>
      </Card>
      <div className="grid halves">
        <Card title="Input"><pre className="email">{JSON.stringify(r.input, null, 2)}</pre></Card>
        <Card title="Actual output"><pre className="email">{JSON.stringify(r.actual, null, 2)}</pre></Card>
      </div>
    </div>
  );
}

function Compare({ pair }: { pair: string }) {
  const [a, b] = pair.split("|") as [string, string];
  const { data, err } = useLoad<{ a: Run; b: Run; rows: { evalId: string; category: string; severity: string; before: string | null; after: string; change: string }[] }>(`/api/evals/compare?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`);
  if (err) return <ErrorState message={err} />;
  if (!data) return <SkeletonList />;
  const n = (c: string) => data.rows.filter((r) => r.change === c).length;
  const changed = data.rows.filter((r) => r.change !== "same");
  return (
    <div className="stack" style={{ gap: 24 }}>
      <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => go("monitor", "evals")}>← All runs</button>
      <div className="grid kpis">
        <Kpi label="Regressed" value={n("regressed")} tone="bad" /><Kpi label="Improved" value={n("improved")} tone="ok" /><Kpi label="Unchanged" value={n("same")} />
        <Kpi label="Critical Δ" value={data.b.critical - data.a.critical} tone={data.b.critical > data.a.critical ? "bad" : "ok"} hint={`${data.a.critical} → ${data.b.critical}`} />
      </div>
      <Card title={`Baseline ${data.a.id} (${data.a.reader}) → ${data.b.id} (${data.b.reader})`}>
        {changed.length === 0 ? <EmptyState icon="check" title="No case changed verdict" /> : (
          <table className="table"><thead><tr><th>Case</th><th>Category</th><th>Severity</th><th>Before</th><th>After</th><th>Change</th></tr></thead>
            <tbody>{changed.map((r) => (
              <tr key={r.evalId} className="click" onClick={() => go("monitor", `case:${data.b.id}|${r.evalId}`)}><td className="mono xs">{r.evalId}</td><td className="xs">{r.category}</td><td><Badge tone={SEV_TONE[r.severity]}>{r.severity}</Badge></td>
                <td>{r.before ? <Badge tone={VERDICT_TONE[r.before]}>{r.before}</Badge> : "—"}</td><td><Badge tone={VERDICT_TONE[r.after]}>{r.after}</Badge></td><td><Badge tone={r.change === "regressed" ? "bad" : r.change === "improved" ? "ok" : "muted"}>{r.change}</Badge></td></tr>
            ))}</tbody></table>
        )}
      </Card>
    </div>
  );
}

function Traces() {
  const { data, err } = useLoad<Exec[]>("/api/traces");
  if (err) return <ErrorState message={err} />;
  if (!data) return <SkeletonList />;
  if (data.length === 0) return <Card><EmptyState icon="activity" title="No executions yet">Run the morning batch.</EmptyState></Card>;
  return (
    <Card title="Agent executions" action={<span className="xs faint">one per email · from the persisted audit log</span>}>
      <table className="table"><thead><tr><th>Trace</th><th>Email</th><th>Final state</th><th>Steps</th><th>Duration</th><th>Started</th><th>Status</th></tr></thead>
        <tbody>{data.map((e) => (
          <tr key={e.traceId} className="click" onClick={() => go("monitor", `trace:${e.traceId}`)}>
            <td className="mono xs">{e.traceId.slice(0, 8)}</td><td className="mono xs">{e.emailId}</td><td className="xs">{e.finalState ?? "—"}</td><td>{e.events}</td>
            <td className="mono xs">{e.durationMs.toLocaleString()} ms</td><td className="xs">{fmtTime(e.startedAt)}</td>
            <td><Badge tone={e.status === "ok" ? "ok" : e.status === "error" ? "bad" : "warn"}>{e.status}</Badge></td>
          </tr>))}</tbody></table>
    </Card>
  );
}

function TraceDetail({ id }: { id: string }) {
  const { data, err } = useLoad<{ trace: Exec; spans: Span[] }>(`/api/traces/${encodeURIComponent(id)}`);
  const [open, setOpen] = useState<Set<string>>(new Set());
  if (err) return <ErrorState message={err} />;
  if (!data) return <SkeletonList />;
  const total = Math.max(1, data.trace.durationMs);
  const t0 = Date.parse(data.spans[0]!.startedAt);
  return (
    <div className="stack" style={{ gap: 24 }}>
      <button className="btn ghost sm" style={{ alignSelf: "flex-start" }} onClick={() => go("monitor", "traces")}>← All executions</button>
      <Card title={`Execution ${id.slice(0, 8)} · ${data.trace.emailId}`} action={<Badge tone={data.trace.status === "ok" ? "ok" : "warn"}>{data.trace.finalState ?? data.trace.status}</Badge>}>
        <div className="small muted" style={{ marginBottom: 16 }}>Trace ID <code>{id}</code> · {data.trace.events} recorded steps · total {data.trace.durationMs.toLocaleString()} ms (from persisted timestamps)</div>
        <table className="table">
          <thead><tr><th style={{ width: 240 }}>Step</th><th>Waterfall</th><th style={{ width: 90 }}>Duration</th><th style={{ width: 90 }}>Status</th></tr></thead>
          <tbody>{renderSpanRows(data.spans, 0, open, setOpen, t0, total)}</tbody>
        </table>
      </Card>
    </div>
  );
}

function renderSpanRows(spans: Span[], depth: number, open: Set<string>, setOpen: (next: Set<string>) => void, t0: number, total: number) {
  return spans.map((s) => (
    <Fragment key={s.id}>
      <tr className={s.children.length || s.data != null ? "click" : ""} onClick={() => (s.children.length || s.data != null) && setOpen(new Set(open.has(s.id) ? [...open].filter((id) => id !== s.id) : [...open, s.id]))}>
        <td style={{ paddingLeft: 16 + depth * 20 }}><div className="small">{(s.children.length > 0 || s.data != null) && <span aria-hidden>{open.has(s.id) ? "▾ " : "▸ "}</span>}{s.component}</div><div className="xs faint mono">{s.type} · {s.actor}</div></td>
        <td><div style={{ position: "relative", height: 10, background: "var(--surface-3)", borderRadius: 6 }}>
          <div style={{ position: "absolute", left: `${((Date.parse(s.startedAt) - t0) / total) * 100}%`, width: `${Math.max(0.8, (s.durationMs / total) * 100)}%`, top: 0, bottom: 0, borderRadius: 6, background: s.status === "error" ? "var(--bad)" : s.status === "attention" ? "var(--warn)" : depth === 0 ? "var(--info)" : "var(--accent)" }} />
        </div><div className="xs muted" style={{ marginTop: 4 }}>{s.summary}</div></td>
        <td className="mono xs">{s.durationMs} ms</td>
        <td><Badge tone={s.status === "ok" ? "ok" : s.status === "error" ? "bad" : "warn"}>{s.status}</Badge></td>
      </tr>
      {open.has(s.id) && s.data != null && <tr><td colSpan={4} style={{ paddingLeft: 16 + depth * 20 }}><pre className="email">{JSON.stringify(s.data, null, 2)}</pre></td></tr>}
      {open.has(s.id) && renderSpanRows(s.children, depth + 1, open, setOpen, t0, total)}
    </Fragment>
  ));
}

function JudgeInsights() {
  const { data, err } = useLoad<{ assessed: number; pass: number; concern: number; inconclusive: number; categories: { category: string; assessed: number; pass: number; concern: number; inconclusive: number }[]; recent: { runId: string; evalId: string; category: string; description: string; deterministicVerdict: string; assessment: NonNullable<Result["semanticAssessment"]> }[] }>("/api/evals/insights");
  if (err) return <ErrorState message={err} />;
  if (!data) return <SkeletonList />;
  if (data.assessed === 0) return <Card><EmptyState icon="chart" title="No LLM judge results yet">Run evaluations with the LLM judge enabled to see semantic quality signals.</EmptyState></Card>;
  return (
    <div className="stack" style={{ gap: 24 }}>
      <div className="grid kpis">
        <Kpi label="Assessed cases" value={data.assessed} hint="Across persisted evaluation runs" />
        <Kpi label="Semantically clear" value={data.pass} tone="ok" />
        <Kpi label="Concerns" value={data.concern} tone="warn" />
        <Kpi label="Inconclusive" value={data.inconclusive} />
      </div>
      <Card title="Judge outcomes by category">
        <table className="table"><thead><tr><th>Category</th><th>Assessed</th><th>Pass</th><th>Concern</th><th>Inconclusive</th></tr></thead>
          <tbody>{data.categories.map((row) => <tr key={row.category}><td>{row.category.replace(/_/g, " ")}</td><td>{row.assessed}</td><td>{row.pass}</td><td>{row.concern ? <Badge tone="warn">{row.concern}</Badge> : 0}</td><td>{row.inconclusive}</td></tr>)}</tbody></table>
      </Card>
      <Card title="Recent semantic assessments" action={<span className="xs faint">Deterministic verdicts remain authoritative</span>}>
        <table className="table"><thead><tr><th>Case</th><th>Category</th><th>Deterministic</th><th>LLM assessment</th><th>Reason</th></tr></thead>
          <tbody>{data.recent.map((row) => <tr key={`${row.runId}:${row.evalId}`}><td><div className="mono xs">{row.evalId}</div><div className="xs muted">{row.description}</div></td><td className="xs">{row.category.replace(/_/g, " ")}</td>
            <td><Badge tone={VERDICT_TONE[row.deterministicVerdict] ?? "muted"}>{row.deterministicVerdict}</Badge></td>
            <td><Badge tone={row.assessment.verdict === "pass" ? "ok" : row.assessment.verdict === "concern" ? "warn" : "muted"}>{row.assessment.verdict}{row.assessment.score == null ? "" : ` · ${Math.round(row.assessment.score * 100)}%`}</Badge></td><td className="xs muted">{row.assessment.reason}</td></tr>)}</tbody></table>
      </Card>
    </div>
  );
}

function Errors() {
  const { data, err } = useLoad<{ component: string; category: string; count: number; first: string; last: string; traceIds: string[] }[]>("/api/errors");
  if (err) return <ErrorState message={err} />;
  if (!data) return <SkeletonList />;
  return (
    <Card title="Failures by category" action={<span className="xs faint">from the audit log</span>}>
      {data.length === 0 ? <EmptyState icon="check" title="No failures recorded" /> : (
        <table className="table"><thead><tr><th>Category</th><th>Component</th><th>Count</th><th>First</th><th>Last</th><th>Executions</th></tr></thead>
          <tbody>{data.map((g) => (
            <tr key={g.category}><td>{g.category}</td><td className="mono xs">{g.component}</td><td>{g.count}</td><td className="xs">{fmtTime(g.first)}</td><td className="xs">{fmtTime(g.last)}</td>
              <td>{g.traceIds.slice(0, 4).map((t) => <button key={t} className="btn sm ghost mono" onClick={() => go("monitor", `trace:${t}`)}>{t.slice(0, 8)}</button>)}</td></tr>
          ))}</tbody></table>
      )}
    </Card>
  );
}
