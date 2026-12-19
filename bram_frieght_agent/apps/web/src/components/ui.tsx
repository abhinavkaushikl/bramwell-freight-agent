import { Component, useEffect, useRef, type ButtonHTMLAttributes, type ErrorInfo, type ReactNode } from "react";
import type { BookingRequest, EventRecord } from "@bf/shared";
import { STATE_LABELS } from "@bf/shared";
import { AnimatePresence, motion } from "motion/react";
import { Icon } from "./Icon.tsx";
import { fade, pop } from "../motion.ts";
import { useCountUp } from "../hooks/useCountUp.ts";

export type Tone = "ok" | "warn" | "bad" | "info" | "accent" | "muted";

// ---------- domain → presentation mapping (single place) ----------
export const STATE_TONE: Record<BookingRequest["state"], Tone> = {
  RECEIVED: "info", PROCESSING: "info", AWAITING_APPROVAL: "accent", READY_TO_SUBMIT: "info", SUBMITTING: "info", CONFIRMED: "ok",
  DISPATCHER_REVIEW: "warn", NEEDS_INFORMATION: "warn", ESCALATED: "bad", REJECTED: "bad", OUTCOME_UNCERTAIN: "bad",
  UNCERTAIN_NEEDS_DECISION: "bad", ALREADY_BOOKED: "muted", NOT_A_BOOKING: "muted", CLOSED: "muted",
};
export function eventTone(e: EventRecord): Tone {
  if (e.type.startsWith("human.")) return "accent";
  if (e.type.startsWith("reader")) return e.type === "reader.error" ? "bad" : "info";
  if (e.type.startsWith("routegrid") || e.type.startsWith("reconcile")) return /→ (4|5)\d\d|no response|unavailable/.test(e.summary) ? "warn" : "ok";
  if (e.type === "state") return /ESCALATED|UNCERTAIN|REJECTED/.test(e.summary) ? "bad" : /CONFIRMED/.test(e.summary) ? "ok" : "muted";
  return "muted";
}
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

// ---------- primitives ----------
export function Button({ variant, size, loading, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "danger" | "ghost"; size?: "sm"; loading?: boolean }) {
  return (
    <button {...rest} className={["btn", variant, size, rest.className].filter(Boolean).join(" ")} disabled={rest.disabled || loading} aria-busy={loading || undefined}>
      {loading && <span className="spinner" aria-hidden />}
      {children}
    </button>
  );
}
export function Badge({ tone = "muted", children, large, pulse }: { tone?: Tone; children: ReactNode; large?: boolean; pulse?: boolean }) {
  return <span className={`badge tone-${tone}${large ? " lg" : ""}${pulse ? " pulse" : ""}`}><span className="dot" />{children}</span>;
}
export function StateBadge({ state, large }: { state: BookingRequest["state"]; large?: boolean }) {
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span key={state} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.2 }} style={{ display: "inline-flex" }}>
        <Badge tone={STATE_TONE[state]} large={large} pulse={state === "SUBMITTING" || state === "OUTCOME_UNCERTAIN"}>{STATE_LABELS[state]}</Badge>
      </motion.span>
    </AnimatePresence>
  );
}
export function Card({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${className ?? ""}`}>
      {(title || action) && <div className="card-head">{title && <h3>{title}</h3>}<span className="spacer" />{action}</div>}
      {children}
    </section>
  );
}
export function Kpi({ label, value, hint, tone, onClick }: { label: string; value: number; hint?: string; tone?: Tone; onClick?: () => void }) {
  const v = useCountUp(value);
  const Tag = onClick ? "button" : "div";
  return (
    <Tag className={`card kpi${onClick ? " clickable" : ""}`} onClick={onClick} style={onClick ? { textAlign: "left", font: "inherit", color: "inherit" } : undefined}>
      <div className="label">{tone && <span className={`dot tone-${tone}`} />}{label}</div>
      <div className="value" aria-label={`${label}: ${value}`}>{v}</div>
      {hint && <div className="hint">{hint}</div>}
    </Tag>
  );
}
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => <button key={o.id} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  );
}
export function Skeleton({ h = 14, w = "100%" }: { h?: number; w?: number | string }) {
  return <div className="skeleton" style={{ height: h, width: w }} aria-hidden />;
}
export function SkeletonList({ rows = 5 }: { rows?: number }) {
  return <div className="stack" style={{ padding: 16 }} aria-label="Loading">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} h={38} />)}</div>;
}
export function EmptyState({ icon = "inbox", title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return <div className="empty"><Icon name={icon} /><strong>{title}</strong>{children && <div className="small">{children}</div>}</div>;
}
export function ErrorState({ message }: { message: string }) {
  return <div className="error-box" role="alert"><strong>Something went wrong.</strong> {message}</div>;
}

// ---------- charts (real data only; CSS-animated) ----------
export function BarList({ rows, emptyText = "No data yet" }: { rows: { label: string; value: number; tone?: Tone }[]; emptyText?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.length === 0) return <EmptyState icon="chart" title={emptyText} />;
  return (
    <div className="bars" role="list">
      {rows.map((r, i) => (
        <div key={r.label} className="bar-row" role="listitem" aria-label={`${r.label}: ${r.value}`}>
          <span className="muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.label}</span>
          <div className="bar-track"><div className={`bar-fill tone-${r.tone ?? "accent"}`} style={{ width: `${(r.value / max) * 100}%`, animationDelay: `${i * 50}ms` }} /></div>
          <span className="mono" style={{ textAlign: "right" }}>{r.value}</span>
        </div>
      ))}
    </div>
  );
}
export function StackBar({ parts }: { parts: { label: string; value: number; tone: Tone }[] }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  if (total === 0) return <EmptyState icon="chart" title="No requests yet" />;
  return (
    <div>
      <div className="stackbar" role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(", ")}>
        {parts.filter((p) => p.value > 0).map((p, i) => <span key={p.label} className={`tone-${p.tone}`} style={{ width: `${(p.value / total) * 100}%`, animationDelay: `${i * 60}ms` }} />)}
      </div>
      <div className="legend">{parts.map((p) => <span key={p.label}><span className={`dot tone-${p.tone}`} />{p.label} <strong>{p.value}</strong></span>)}</div>
    </div>
  );
}
export function Ring({ percent, label, tone = "accent" }: { percent: number; label: string; tone?: Tone }) {
  const v = useCountUp(Math.round(percent));
  return (
    <div className="row" style={{ gap: 16 }}>
      <div className={`ring tone-${tone}`} style={{ ["--p" as string]: v, background: `conic-gradient(var(--tone) ${v}%, var(--surface-3) 0)` }} role="img" aria-label={`${label}: ${Math.round(percent)}%`}>
        <div>{v}%</div>
      </div>
      <div className="small muted" style={{ maxWidth: 160 }}>{label}</div>
    </div>
  );
}

// ---------- timeline ----------
export function Timeline({ events, showRequest }: { events: EventRecord[]; showRequest?: boolean }) {
  if (events.length === 0) return <EmptyState icon="clock" title="No activity yet" />;
  return (
    <ol className="timeline">
      {events.map((e) => (
        <li key={e.id}>
          <span className={`dot tone-${eventTone(e)}`} />
          <div>
            <div className="small">{e.summary}</div>
            <div className="tl-meta">
              <span className="mono">{fmtTime(e.ts)}</span><span>{e.actor}</span><span className="mono">{e.type}</span>
              {showRequest && e.emailId && <span className="mono">{e.emailId}</span>}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

// ---------- dialog ----------
export function Dialog({ open, title, children, onClose, footer }: { open: boolean; title: string; children: ReactNode; onClose: () => void; footer: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input,select,textarea,button")?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); prev?.focus(); };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="scrim" variants={fade} initial="initial" animate="enter" exit="exit" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
          <motion.div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title" ref={ref} variants={pop} initial="initial" animate="enter" exit="exit">
            <h2 id="dlg-title" style={{ fontSize: "var(--fs-lg)" }}>{title}</h2>
            {children}
            <div className="row" style={{ justifyContent: "flex-end", marginTop: 20 }}>{footer}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ---------- error boundary ----------
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("[ui]", error.message, info.componentStack?.split("\n")[1]); }
  render() {
    if (this.state.error) return <div style={{ padding: 24 }}><ErrorState message={this.state.error.message} /><Button onClick={() => this.setState({ error: null })} style={{ marginTop: 12 }}>Try again</Button></div>;
    return this.props.children;
  }
}
