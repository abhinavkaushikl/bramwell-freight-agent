import { motion } from "motion/react";
import { EmptyState } from "./ui.tsx";

// Small SVG chart set for monitoring views. Real data only; empty state when there is none.
export interface Series { name: string; color: string; values: number[] }
const fmtN = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : `${Math.round(n * 100) / 100}`);

export function ColumnChart({ labels, series, height = 180, unit = "", empty = "No data yet" }: { labels: string[]; series: Series[]; height?: number; unit?: string; empty?: string }) {
  const totals = labels.map((_, i) => series.reduce((a, s) => a + (s.values[i] ?? 0), 0));
  const max = Math.max(0, ...totals);
  if (labels.length === 0 || max === 0) return <EmptyState icon="chart" title={empty} />;
  const W = 600, H = height, pad = { l: 40, r: 8, t: 10, b: 22 };
  const bw = (W - pad.l - pad.r) / labels.length;
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`${series.map((s) => s.name).join(", ")} over ${labels.length} buckets`}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}><line x1={pad.l} x2={W - pad.r} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" /><text x={pad.l - 6} y={y(max * f) + 4} textAnchor="end" fontSize="10" fill="var(--text-3)">{fmtN(max * f)}{unit}</text></g>
        ))}
        {labels.map((l, i) => {
          let acc = 0;
          return (
            <g key={l + i}>
              {series.map((s, si) => {
                const v = s.values[i] ?? 0; const y0 = y(acc); acc += v; const y1 = y(acc);
                return v > 0 ? <motion.rect key={s.name} x={pad.l + i * bw + bw * 0.18} width={bw * 0.64} rx={3} fill={s.color} initial={{ y: y0, height: 0 }} animate={{ y: y1, height: y0 - y1 }} transition={{ delay: i * 0.02 + si * 0.05, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}><title>{`${l} · ${s.name}: ${fmtN(v)}${unit}`}</title></motion.rect> : null;
              })}
              {(labels.length <= 12 || i % Math.ceil(labels.length / 12) === 0) && <text x={pad.l + i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--text-3)">{l}</text>}
            </g>
          );
        })}
      </svg>
      {series.length > 1 && <div className="legend">{series.map((s) => <span key={s.name}><span className="dot" style={{ background: s.color }} />{s.name}</span>)}</div>}
    </div>
  );
}

export function LineChart({ labels, values, color = "var(--accent)", height = 160, unit = "", max: fixedMax, empty = "No data yet" }: { labels: string[]; values: number[]; color?: string; height?: number; unit?: string; max?: number; empty?: string }) {
  if (values.length === 0) return <EmptyState icon="chart" title={empty} />;
  const W = 600, H = height, pad = { l: 40, r: 12, t: 12, b: 22 };
  const max = fixedMax ?? Math.max(1, ...values);
  const x = (i: number) => pad.l + (values.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (values.length - 1));
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
  const area = `${d} L${x(values.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Trend: ${values.map((v) => fmtN(v)).join(", ")}`}>
      {[0, 0.5, 1].map((f) => <g key={f}><line x1={pad.l} x2={W - pad.r} y1={y(max * f)} y2={y(max * f)} stroke="var(--line)" /><text x={pad.l - 6} y={y(max * f) + 4} textAnchor="end" fontSize="10" fill="var(--text-3)">{fmtN(max * f)}{unit}</text></g>)}
      <motion.path d={area} fill={color} opacity={0.1} initial={{ opacity: 0 }} animate={{ opacity: 0.1 }} transition={{ duration: 0.6 }} />
      <motion.path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
      {values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={3} fill="var(--surface)" stroke={color} strokeWidth={2}><title>{`${labels[i]}: ${fmtN(v)}${unit}`}</title></circle>)}
      {labels.map((l, i) => (labels.length <= 8 || i % Math.ceil(labels.length / 8) === 0) && <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--text-3)">{l}</text>)}
    </svg>
  );
}

export function Donut({ parts, size = 140, center }: { parts: { label: string; value: number; color: string }[]; size?: number; center?: string }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (total === 0) return <EmptyState icon="chart" title="No data yet" />;
  const r = 52, c = 2 * Math.PI * r;
  let off = 0;
  return (
    <div className="row wrap" style={{ gap: 20 }}>
      <svg width={size} height={size} viewBox="0 0 140 140" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(", ")}>
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="14" />
        {parts.filter((p) => p.value > 0).map((p) => {
          const len = (p.value / total) * c; const el = (
            <motion.circle key={p.label} cx="70" cy="70" r={r} fill="none" stroke={p.color} strokeWidth="14" strokeDasharray={`${len} ${c - len}`} transform="rotate(-90 70 70)"
              initial={{ strokeDashoffset: -off + len }} animate={{ strokeDashoffset: -off }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }} />);
          off += len; return el;
        })}
        <text x="70" y="76" textAnchor="middle" fontSize="20" fontWeight="600" fill="var(--text)">{center ?? total}</text>
      </svg>
      <div className="legend" style={{ flexDirection: "column", gap: 6 }}>{parts.map((p) => <span key={p.label}><span className="dot" style={{ background: p.color }} />{p.label} <strong>{p.value}</strong></span>)}</div>
    </div>
  );
}

/** Groups timestamps into up to `n` equal time buckets between first and last. */
export function bucket<T>(rows: T[], ts: (r: T) => number, n = 12) {
  if (rows.length === 0) return { labels: [] as string[], groups: [] as T[][] };
  const min = Math.min(...rows.map(ts)), max = Math.max(...rows.map(ts));
  const span = Math.max(60_000, max - min), size = span / n;
  const groups: T[][] = Array.from({ length: n }, () => []);
  for (const r of rows) groups[Math.min(n - 1, Math.floor((ts(r) - min) / size))]!.push(r);
  const labels = groups.map((_, i) => new Date(min + i * size).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
  return { labels, groups };
}
