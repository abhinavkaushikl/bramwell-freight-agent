import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { MonitorKpi } from "@bf/shared";
import { Icon } from "./Icon.tsx";

/**
 * Monitoring charts. Rules (dataviz skill): one y-axis per plot, 2px lines, >=8px markers with a 2px surface ring,
 * columns <=24px with a 4px rounded data end, hairline solid grid, legend for >=2 series plus direct end labels,
 * text in text tokens (never series colours), crosshair + tooltip, keyboard parity, and a table twin for every chart.
 * Colours come only from tokens.css (--series-*, --viz-*).
 */

export type Unit = "count" | "ms" | "percent";
const DAY = 86_400_000;
const nf = new Intl.NumberFormat();

// ---------- formatting ----------
export function fmtDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s < 10 ? s.toFixed(1) : Math.round(s)} s`;
  const m = s / 60;
  if (m < 60) return `${m < 10 ? m.toFixed(1) : Math.round(m)} min`;
  const h = m / 60;
  if (h < 48) return `${h < 10 ? h.toFixed(1) : Math.round(h)} h`;
  return `${(h / 24).toFixed(1)} d`;
}
export function fmtValue(unit: Unit, v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "–";
  if (unit === "ms") return fmtDuration(v);
  if (unit === "percent") return `${v > 0 && v < 10 ? v.toFixed(1) : Math.round(v)}%`;
  return nf.format(Math.round(v * 10) / 10);
}
const fmtTick = (unit: Unit, v: number) => (v === 0 ? "0" : fmtValue(unit, v).replace(/\.0(?=\D|$)/, ""));
const hm = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
const dm = (d: Date) => d.toLocaleDateString([], { day: "numeric", month: "short" });
/** "19 Dec · 14:15–14:30" for one interval. */
export function fmtBucket(iso: string, bucketMs: number): string {
  const a = new Date(iso);
  if (bucketMs >= DAY) return a.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" });
  return `${dm(a)} · ${hm(a)}–${hm(new Date(a.getTime() + bucketMs))}`;
}
export function fmtInterval(ms: number): string {
  if (ms >= DAY) return `${ms / DAY} day${ms === DAY ? "" : "s"}`;
  if (ms >= 3_600_000) return `${ms / 3_600_000} h`;
  return `${ms / 60_000} min`;
}

// ---------- scales ----------
function niceStep(raw: number) {
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
export function niceTicks(max: number, unit: Unit, count = 4): number[] {
  if (unit === "percent" && max > 50) return [0, 25, 50, 75, 100];
  if (!(max > 0)) return unit === "count" ? [0, 1] : [0];
  const scale = unit === "ms" ? (max >= 7_200_000 ? 3_600_000 : max >= 120_000 ? 60_000 : max >= 2000 ? 1000 : 1) : 1;
  let step = niceStep(max / scale / count) * scale;
  if (unit === "count") step = Math.max(1, Math.ceil(step));
  const out: number[] = [];
  for (let v = 0; v < max + step; v += step) { out.push(v); if (v >= max) break; }
  return out;
}

// ---------- layout + shared hover ----------
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(Math.round(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}
type Hover = { key: string; index: number; source: string } | null;
let hoverState: Hover = null;
const hoverSubs = new Set<() => void>();
function setHover(h: Hover) {
  if (h?.index === hoverState?.index && h?.source === hoverState?.source && h?.key === hoverState?.key) return;
  hoverState = h;
  hoverSubs.forEach((f) => f());
}
/** Every chart with the same syncKey shows the crosshair at the same interval (charts on one page share buckets). */
function useHover(key: string) {
  const h = useSyncExternalStore((f) => (hoverSubs.add(f), () => void hoverSubs.delete(f)), () => hoverState);
  return h && h.key === key ? h : null;
}

/** Column with a rounded data end (top) and a square baseline. */
function colPath(x0: number, w: number, yTop: number, yBase: number, round: boolean) {
  const h = yBase - yTop;
  if (h <= 0 || w <= 0) return "";
  const r = round ? Math.min(4, w / 2, h) : 0;
  return r
    ? `M${x0},${yBase}V${yTop + r}A${r},${r} 0 0 1 ${x0 + r},${yTop}H${x0 + w - r}A${r},${r} 0 0 1 ${x0 + w},${yTop + r}V${yBase}Z`
    : `M${x0},${yBase}V${yTop}H${x0 + w}V${yBase}Z`;
}
const segmentsOf = (vals: (number | null)[]) => {
  const segs: [number, number][][] = [];
  let cur: [number, number][] = [];
  vals.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) { if (cur.length) segs.push(cur); cur = []; } else cur.push([i, v]);
  });
  if (cur.length) segs.push(cur);
  return segs;
};
const lastIndex = (vals: (number | null)[]) => { for (let i = vals.length - 1; i >= 0; i--) if (vals[i] !== null) return i; return -1; };

// ---------- time series ----------
export interface Line { id: string; name: string; color: string; values: (number | null)[] }
export interface Volume { name: string; stacks: { id: string; name: string; color: string; values: number[] }[] }

export function TimeSeries({
  label, buckets, bucketMs, lines, unit, height = 210, area, step, volume, footer, selected, onSelect, syncKey = "monitor", emptyText = "No measurements in this period",
}: {
  label: string; buckets: string[]; bucketMs: number; lines: Line[]; unit: Unit; height?: number; area?: boolean; step?: boolean;
  volume?: Volume; footer?: (i: number) => string | null; selected?: number | null; onSelect?: (i: number | null) => void; syncKey?: string; emptyText?: string;
}) {
  const uid = useId();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [kb, setKb] = useState<number | null>(null);
  const hover = useHover(syncKey);
  const n = buckets.length;
  const shown = lines.filter((l) => !hidden.has(l.id));
  const hasData = lines.some((l) => l.values.some((v) => v !== null));

  const maxV = Math.max(0, ...shown.flatMap((l) => l.values.filter((v): v is number => v !== null)));
  const ticks = niceTicks(maxV, unit);
  const top = ticks[ticks.length - 1] || 1;
  const tickText = ticks.map((t) => fmtTick(unit, t));
  const volTotals = volume ? buckets.map((_, i) => volume.stacks.reduce((a, s) => a + (s.values[i] ?? 0), 0)) : [];
  const volTop = volume ? niceTicks(Math.max(0, ...volTotals), "count", 1).at(-1) || 1 : 0;
  const ml = Math.max(30, ...tickText.map((t) => t.length * 6.6 + 12), volume ? String(volTop).length * 6.6 + 12 : 0);
  const nearEnd = n - 1 - Math.max(1, Math.floor(n * 0.05));
  const labelled = lines.length >= 2 ? shown.filter((l) => lastIndex(l.values) >= nearEnd) : [];
  const mr = labelled.length ? Math.max(...labelled.map((l) => l.name.length * 6.4)) + 30 : 12;
  const mt = 10, mb = 24, volH = volume ? 50 : 0, volGap = volume ? 24 : 0;
  const pw = Math.max(10, width - ml - mr);
  const ph = height - mt - mb - volH - volGap;
  const bw = pw / Math.max(1, n);
  const x = (i: number) => ml + (i + 0.5) * bw;
  const y = (v: number) => mt + ph - (v / top) * ph;
  const vBase = mt + ph + volGap + volH;

  const active = kb ?? (hover ? hover.index : null);
  const tipOn = active !== null && (kb !== null || hover?.source === uid);

  const pick = (e: MouseEvent<SVGRectElement>) => {
    const r = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
    return Math.min(n - 1, Math.max(0, Math.floor((e.clientX - r.left - ml) / bw)));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const cur = kb ?? Math.max(0, ...lines.map((l) => lastIndex(l.values)));
    let next: number | null = cur;
    if (e.key === "ArrowLeft") next = Math.max(0, cur - 1);
    else if (e.key === "ArrowRight") next = Math.min(n - 1, cur + 1);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else if (e.key === "Enter" || e.key === " ") { onSelect?.(selected === cur ? null : cur); e.preventDefault(); return; }
    else if (e.key === "Escape") { onSelect?.(null); return; }
    else return;
    e.preventDefault();
    setKb(next);
    setHover({ key: syncKey, index: next, source: uid });
  };

  // x ticks at interval boundaries: a date on the first label of each day, greedily dropped where labels would collide
  const multiDay = n > 0 && new Date(buckets[0]!).toDateString() !== new Date(buckets[n - 1]!).toDateString();
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(pw / 56))));
  const xTicks: { i: number; text: string }[] = [];
  let lastRight = -Infinity, lastDay = "";
  for (let i = 0; i < n; i += every) {
    const d = new Date(buckets[i]!);
    const newDay = xTicks.length === 0 ? multiDay : d.toDateString() !== lastDay;
    const text = bucketMs >= DAY ? dm(d) : newDay ? `${dm(d)} ${hm(d)}` : hm(d);
    const w = text.length * 6.2, cx = ml + i * bw, left = i === 0 ? cx : cx - w / 2;
    if (left < lastRight + 12 || left + w > width - 2) continue;
    xTicks.push({ i, text });
    lastRight = left + w;
    lastDay = d.toDateString();
  }

  // direct end labels, nudged apart
  const ends = labelled.map((l) => ({ l, i: lastIndex(l.values) }))
    .map((e) => ({ id: e.l.id, name: e.l.name, color: e.l.color, y: y(e.l.values[e.i]!) })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < ends.length; k++) if (ends[k]!.y - ends[k - 1]!.y < 14) ends[k]!.y = ends[k - 1]!.y + 14;
  const overflow = ends.length ? ends[ends.length - 1]!.y - (mt + ph) : 0;
  if (overflow > 0) for (const e of ends) e.y -= overflow;

  const tipRows = active === null ? [] : shown.map((l) => ({ l, v: l.values[active] ?? null }));
  const tipText = active === null ? "" : `${fmtBucket(buckets[active]!, bucketMs)}: ${tipRows.map((r) => `${r.l.name} ${fmtValue(unit, r.v)}`).join(", ")}${
    volume ? `, ${volume.stacks.map((s) => `${s.name} ${s.values[active] ?? 0}`).join(", ")}` : ""}${footer?.(active) ? `. ${footer(active)}` : ""}`;
  const toggle = (id: string) => setHidden((h) => {
    const next = new Set(h);
    if (next.has(id)) next.delete(id); else if (lines.length - next.size > 1) next.add(id);
    return next;
  });

  return (
    <div className="ts">
      {lines.length >= 2 && (
        <div className="viz-legend" role="group" aria-label={`${label}: show or hide series`}>
          {lines.map((l) => (
            <button key={l.id} type="button" aria-pressed={!hidden.has(l.id)} onClick={() => toggle(l.id)}>
              <i className="key-line" style={{ background: l.color }} />{l.name}
            </button>
          ))}
          {volume?.stacks.map((s) => <span key={s.id} className="viz-legend-static"><i className="key-box" style={{ background: s.color }} />{s.name}</span>)}
        </div>
      )}
      <div
        ref={ref} className="ts-plot" tabIndex={0} role="group"
        aria-label={`${label}. ${n} intervals. Arrow keys read each interval, Enter filters the activity log to it, Escape clears.`}
        onKeyDown={onKey} onBlur={() => { setKb(null); if (hoverState?.source === uid) setHover(null); }}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            {selected != null && selected >= 0 && selected < n && <rect className="viz-band" x={ml + selected * bw} y={mt} width={bw} height={vBase - mt} />}
            {ticks.map((t, k) => <line key={t} className={k === 0 ? "viz-base" : "viz-grid"} x1={ml} x2={ml + pw} y1={Math.round(y(t)) + 0.5} y2={Math.round(y(t)) + 0.5} />)}
            {ticks.map((t, k) => <text key={t} className="viz-tick" x={ml - 8} y={y(t)} dy="0.32em" textAnchor="end">{tickText[k]}</text>)}
            {xTicks.map((t) => <g key={t.i}><line className="viz-base" x1={ml + t.i * bw} x2={ml + t.i * bw} y1={vBase} y2={vBase + 4} />
              <text className="viz-tick" x={ml + t.i * bw} y={vBase + 16} textAnchor={t.i === 0 ? "start" : "middle"}>{t.text}</text></g>)}
            {shown.map((l) => segmentsOf(l.values).map((seg, k) => {
              const d = step
                ? seg.map(([i, v], j) => `${j ? "V" : "M" + (ml + i * bw) + ","}${y(v)}H${ml + (i + 1) * bw}`).join("")
                : seg.map(([i, v], j) => `${j ? "L" : "M"}${x(i)},${y(v)}`).join("");
              const first = seg[0]!, last = seg[seg.length - 1]!;
              const fill = step ? `${d}V${y(0)}H${ml + first[0] * bw}Z` : `${d}L${x(last[0])},${y(0)}L${x(first[0])},${y(0)}Z`;
              return (
                <g key={`${l.id}-${k}`}>
                  {area && seg.length > 1 && <path d={fill} fill={l.color} fillOpacity={0.1} />}
                  {seg.length > 1 || step ? <path d={d} className="viz-line" stroke={l.color} />
                    : <circle cx={x(first[0])} cy={y(first[1])} r={4} fill={l.color} className="viz-dot" />}
                </g>
              );
            }))}
            {volume && <>
              <line className="viz-base" x1={ml} x2={ml + pw} y1={vBase + 0.5} y2={vBase + 0.5} />
              <line className="viz-grid" x1={ml} x2={ml + pw} y1={Math.round(vBase - volH) + 0.5} y2={Math.round(vBase - volH) + 0.5} />
              <text className="viz-tick" x={ml} y={vBase - volH - 5}>{volTop} {volume.name.toLowerCase()}</text>
              {buckets.map((_, i) => {
                const w = Math.min(24, Math.max(1, bw - 2));
                let base = vBase;
                const parts = volume.stacks.map((s) => ({ s, v: s.values[i] ?? 0 })).filter((p) => p.v > 0);
                return parts.map((p, k) => {
                  const h = (p.v / volTop) * volH;
                  const top2 = base - h + (k < parts.length - 1 ? 1 : 0);
                  const path = colPath(x(i) - w / 2, w, top2, base - (k > 0 ? 1 : 0), k === parts.length - 1);
                  base -= h;
                  return <path key={`${i}-${p.s.id}`} d={path} fill={p.s.color} />;
                });
              })}
            </>}
            {ends.map((e) => <g key={e.id}><line x1={ml + pw + 8} x2={ml + pw + 20} y1={e.y} y2={e.y} stroke={e.color} strokeWidth={2} strokeLinecap="round" />
              <text className="viz-end" x={ml + pw + 25} y={e.y} dy="0.32em">{e.name}</text></g>)}
            {!hasData && <text className="viz-empty" x={ml + pw / 2} y={mt + ph / 2} textAnchor="middle">{emptyText}</text>}
            {active !== null && active < n && <>
              <line className="viz-cross" x1={x(active)} x2={x(active)} y1={mt} y2={vBase} />
              {shown.map((l) => l.values[active] != null && <circle key={l.id} cx={x(active)} cy={y(l.values[active]!)} r={4} fill={l.color} className="viz-dot" />)}
            </>}
            <rect
              x={ml} y={mt} width={pw} height={vBase - mt} fill="transparent" style={{ cursor: onSelect ? "pointer" : "default" }}
              onPointerMove={(e) => setHover({ key: syncKey, index: pick(e), source: uid })}
              onPointerLeave={() => { if (hoverState?.source === uid) setHover(null); }}
              onClick={(e) => { const i = pick(e); onSelect?.(selected === i ? null : i); }}
            />
          </svg>
        )}
        {tipOn && active !== null && active < n && (
          <div className="viz-tip" style={{ left: x(active), top: mt, transform: x(active) > width * 0.58 ? "translateX(calc(-100% - 14px))" : "translateX(14px)" }}>
            <div className="viz-tip-h">{fmtBucket(buckets[active]!, bucketMs)}</div>
            {tipRows.map((r) => <div key={r.l.id} className="viz-tip-r"><i className="key-line" style={{ background: r.l.color }} /><b>{fmtValue(unit, r.v)}</b><span>{r.l.name}</span></div>)}
            {volume?.stacks.map((s) => <div key={s.id} className="viz-tip-r"><i className="key-box" style={{ background: s.color }} /><b>{s.values[active] ?? 0}</b><span>{s.name}</span></div>)}
            {footer?.(active) && <div className="viz-tip-f">{footer(active)}</div>}
            {onSelect && <div className="viz-tip-f">{selected === active ? "Click to clear the filter" : "Click to see this interval's activity"}</div>}
          </div>
        )}
        <div className="sr-only" aria-live="polite">{kb !== null ? tipText : ""}</div>
      </div>
    </div>
  );
}

// ---------- small multiples (one per component, one hue) ----------
export function MiniColumns({
  label, buckets, bucketMs, values, active, onToggle, selected, onSelect, syncKey = "monitor", total,
}: {
  label: string; buckets: string[]; bucketMs: number; values: number[]; active: boolean; onToggle: () => void;
  selected?: number | null; onSelect?: (i: number | null) => void; syncKey?: string; total: number;
}) {
  const uid = useId();
  const [ref, width] = useWidth<HTMLDivElement>();
  const hover = useHover(syncKey);
  const n = buckets.length, h = 58;
  const max = Math.max(0, ...values);
  const bw = width / Math.max(1, n);
  const yv = (v: number) => h - (max ? (v / max) * (h - 4) : 0);
  const i = hover?.index ?? null;
  const pick = (e: MouseEvent<SVGRectElement>) => Math.min(n - 1, Math.max(0, Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / bw)));
  const dense = bw < 4;
  return (
    <div className={`multi ${active ? "on" : ""}`}>
      <button type="button" className="multi-h" aria-pressed={active} onClick={onToggle} title={active ? "Clear the component filter" : `Show only ${label} in the activity log`}>
        <span>{label}</span><b>{nf.format(total)}</b>
      </button>
      <div ref={ref} className="multi-plot">
        {width > 0 && (
          <svg width={width} height={h + 1} aria-hidden="true">
            {selected != null && selected >= 0 && <rect className="viz-band" x={selected * bw} y={0} width={bw} height={h} />}
            {i !== null && <rect className="viz-hover" x={i * bw} y={0} width={bw} height={h} />}
            {dense
              ? <path d={`M0,${h}${values.map((v, k) => `L${(k + 0.5) * bw},${yv(v)}`).join("")}L${width},${h}Z`} fill="var(--series-1)" fillOpacity={0.35} />
              : values.map((v, k) => v > 0 && <path key={k} d={colPath(k * bw + 1, Math.min(24, bw - 2), yv(v), h, true)} fill="var(--series-1)" />)}
            <line className="viz-base" x1={0} x2={width} y1={h + 0.5} y2={h + 0.5} />
            <rect x={0} y={0} width={width} height={h} fill="transparent" style={{ cursor: "pointer" }}
              onPointerMove={(e) => setHover({ key: syncKey, index: pick(e), source: uid })}
              onPointerLeave={() => { if (hoverState?.source === uid) setHover(null); }}
              onClick={(e) => { const k = pick(e); onSelect?.(selected === k ? null : k); }} />
          </svg>
        )}
        {hover?.source === uid && i !== null && (
          <div className="viz-tip" style={{ left: (i + 0.5) * bw, top: 0, transform: (i + 0.5) * bw > width * 0.5 ? "translateX(calc(-100% - 10px))" : "translateX(10px)" }}>
            <div className="viz-tip-h">{fmtBucket(buckets[i]!, bucketMs)}</div>
            <div className="viz-tip-r"><i className="key-box" style={{ background: "var(--series-1)" }} /><b>{values[i]}</b><span>{label}</span></div>
          </div>
        )}
        <span className="multi-max" aria-hidden="true">{max ? `max ${max}` : "none"}</span>
      </div>
    </div>
  );
}

// ---------- sparkline + stat tile ----------
export function Sparkline({ values, width = 92, height = 30 }: { values: (number | null)[]; width?: number; height?: number }) {
  const nums = values.filter((v): v is number => v !== null);
  if (nums.length === 0) return <svg width={width} height={height} aria-hidden="true" />;
  const max = Math.max(...nums), min = Math.min(0, ...nums);
  const n = values.length;
  const x = (i: number) => 3 + (i / Math.max(1, n - 1)) * (width - 8);
  const y = (v: number) => height - 4 - ((v - min) / (max - min || 1)) * (height - 8);
  const segs = segmentsOf(values);
  const li = lastIndex(values);
  const prev = li > 0 && values[li - 1] != null ? li - 1 : null;
  return (
    <svg width={width} height={height} aria-hidden="true" className="spark">
      {segs.map((s, k) => s.length > 1
        ? <path key={k} d={s.map(([i, v], j) => `${j ? "L" : "M"}${x(i)},${y(v)}`).join("")} className="spark-line" />
        : <circle key={k} cx={x(s[0]![0])} cy={y(s[0]![1])} r={1.75} fill="var(--viz-deemph)" />)}
      {prev !== null && <path d={`M${x(prev)},${y(values[prev]!)}L${x(li)},${y(values[li]!)}`} className="spark-now" />}
      <circle cx={x(li)} cy={y(values[li]!)} r={3.5} fill="var(--series-1)" stroke="var(--surface)" strokeWidth={2} />
    </svg>
  );
}

export function kpiDelta(k: MonitorKpi, period: string | null): { tone: "good" | "bad" | "flat"; dir: "up" | "down" | null; text: string } {
  if (!period) return { tone: "flat", dir: null, text: "all recorded time" };
  if (k.value === null || k.previous === null) return { tone: "flat", dir: null, text: `no data in the previous ${period}` };
  const d = k.value - k.previous;
  if (Math.abs(d) < 1e-9) return { tone: "flat", dir: null, text: `no change vs previous ${period}` };
  const dir = d > 0 ? "up" : "down";
  const tone = (dir === k.better) ? "good" : "bad";
  const sign = d > 0 ? "+" : "−";
  const abs = Math.abs(d);
  const body = k.unit === "percent" ? `${sign}${abs.toFixed(1)} pts`
    : k.unit === "ms" ? (k.previous > 0 ? `${sign}${Math.round((abs / k.previous) * 100)}%` : `${sign}${fmtDuration(abs)}`)
    : `${sign}${nf.format(abs)}${k.previous > 0 ? ` (${sign}${Math.round((abs / k.previous) * 100)}%)` : ""}`;
  return { tone, dir, text: `${body} vs previous ${period}` };
}

export function StatTile({ kpi, period }: { kpi: MonitorKpi; period: string | null }) {
  const d = kpiDelta(kpi, period);
  const value = fmtValue(kpi.unit, kpi.value);
  return (
    <div className="ktile" role="group" aria-label={`${kpi.label}: ${kpi.value === null ? "no data" : value}, ${d.text}`}>
      <div className="ktile-label">{kpi.label}</div>
      <div className="ktile-row">
        <div className={`ktile-value ${kpi.value === null ? "none" : ""}`}>{kpi.value === null ? "No data" : value}</div>
        <Sparkline values={kpi.spark} />
      </div>
      <div className={`ktile-delta ${d.tone}`}>
        {d.dir && <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d={d.dir === "up" ? "M5 1.5 9 8H1z" : "M5 8.5 1 2h8z"} fill="currentColor" /></svg>}
        <span>{d.text}</span>
      </div>
      <div className="ktile-hint">{kpi.hint}</div>
    </div>
  );
}

// ---------- ranked horizontal bars ----------
export function RankedBars({ rows, color = "var(--series-1)", empty, onSelect, isSelected = () => false, ariaLabel, stacked }: {
  rows: { id: string; label: string; value: number; meta?: string; selectable?: boolean }[]; color?: string; empty: string;
  onSelect?: (id: string) => void; isSelected?: (id: string) => boolean; ariaLabel: string; stacked?: boolean;
}) {
  if (rows.length === 0) return <p className="viz-none">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value));
  const total = rows.reduce((a, r) => a + r.value, 0);
  return (
    <ul className="rbars" aria-label={ariaLabel}>
      {rows.map((r) => {
        const share = total ? Math.round((r.value / total) * 100) : 0;
        const body = (
          <>
            <span className="rb-l" title={r.label}>{r.label}{r.meta && <small>{r.meta}</small>}</span>
            <span className="rb-t"><i style={{ width: `${max ? Math.max(2, (r.value / max) * 100) : 0}%`, background: color }} /></span>
            <span className="rb-v">{nf.format(r.value)}<small>{share}%</small></span>
          </>
        );
        return (
          <li key={r.id}>
            {onSelect && r.selectable !== false
              ? <button type="button" className={`rb ${stacked ? "stacked" : ""} ${isSelected(r.id) ? "on" : ""}`} aria-pressed={isSelected(r.id)} onClick={() => onSelect(r.id)}>{body}</button>
              : <div className={`rb ${stacked ? "stacked" : ""}`}>{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}

// ---------- card with a table twin and CSV export ----------
/** rows are shown formatted; csvColumns/csvRows (raw numbers, ISO times) go into the download. */
export interface TableData { columns: string[]; rows: (string | number | null)[][]; csvColumns?: string[]; csvRows?: (string | number | null)[][] }

function downloadCsv(name: string, columns: string[], rows: (string | number | null)[][]) {
  const esc = (v: string | number | null) => {
    let s = v === null ? "" : String(v);
    if (typeof v === "string" && /^[=+\-@]/.test(s)) s = `'${s}`; // never let a spreadsheet run a cell as a formula
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob([[columns, ...rows].map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ChartCard({ title, sub, table, csvName, className = "", children, actions }: {
  title: string; sub?: ReactNode; table?: TableData; csvName?: string; className?: string; children: ReactNode; actions?: ReactNode;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const hid = useId();
  return (
    <section className={`card vcard ${className}`} aria-labelledby={hid}>
      <header className="vcard-h">
        <div className="vcard-t"><h3 id={hid}>{title}</h3>{sub && <p>{sub}</p>}</div>
        <div className="vcard-a">
          {actions}
          {table && (
            <button type="button" className="vbtn" aria-pressed={view === "table"} onClick={() => setView(view === "table" ? "chart" : "table")}
              title={view === "table" ? "Show the chart" : "Show the data as a table"}>
              <Icon name={view === "table" ? "chart" : "list"} size={14} /><span>{view === "table" ? "Chart" : "Table"}</span>
            </button>
          )}
          {table && csvName && (
            <button type="button" className="vbtn" onClick={() => downloadCsv(csvName, table.csvColumns ?? table.columns, table.csvRows ?? table.rows)} title="Download the data as CSV">
              <Icon name="doc" size={14} /><span>CSV</span>
            </button>
          )}
        </div>
      </header>
      {view === "table" && table ? (
        <div className="vtable-wrap">
          <table className="table vtable">
            <thead><tr>{table.columns.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
            <tbody>{table.rows.map((r, k) => <tr key={k}>{r.map((v, j) => j === 0 ? <th key={j} scope="row">{v}</th> : <td key={j}>{v ?? "–"}</td>)}</tr>)}</tbody>
          </table>
        </div>
      ) : children}
    </section>
  );
}
