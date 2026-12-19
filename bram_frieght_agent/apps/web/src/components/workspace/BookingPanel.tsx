import { useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { STATE_LABELS } from "@bf/shared";
import { useRequestDetail } from "../../hooks/useRequestDetail.ts";
import { useSession } from "../../hooks/useSession.tsx";
import { useData } from "../../hooks/useData.tsx";
import { usePersistentState } from "../../hooks/usePersistentState.ts";
import { useToast } from "../Toast.tsx";
import { spring } from "../../motion.ts";
import { ActionBar, ACTION_LABELS } from "../ActionBar.tsx";
import { Icon } from "../Icon.tsx";
import { Badge, ErrorState, Skeleton, STATE_TONE, Timeline } from "../ui.tsx";
import { FlowTimeline } from "./FlowTimeline.tsx";
import { OriginalMail, type Evidence } from "./OriginalMail.tsx";
import { AgentAnalysis } from "./AgentAnalysis.tsx";
import { attentionFlags, fieldValue, routeLabel, shortRef, fmtDateTime } from "./format.ts";

type Tab = "summary" | "mail" | "analysis" | "actions" | "audit";
const TABS: { id: Tab; label: string }[] = [
  { id: "summary", label: "Summary" }, { id: "mail", label: "Original Mail" }, { id: "analysis", label: "Agent Analysis" },
  { id: "actions", label: "Actions" }, { id: "audit", label: "Audit Trail" },
];

export function BookingPanel({ id, onBack }: { id: string; onBack: () => void }) {
  const { detail: d, error, reload } = useRequestDetail(id);
  const { role } = useSession();
  const { refresh } = useData();
  const toast = useToast();
  const [tab, setTab] = usePersistentState<Tab>("bf.ws.tab", "summary");
  const [evidence, setEvidence] = useState<Evidence | null>(null);

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((t) => t.id === tab);
    const n = e.key === "ArrowRight" ? (i + 1) % TABS.length : e.key === "ArrowLeft" ? (i - 1 + TABS.length) % TABS.length : -1;
    if (n < 0) return;
    e.preventDefault(); setTab(TABS[n]!.id);
    document.getElementById(`tab-${TABS[n]!.id}`)?.focus();
  };
  const showEvidence = (ev: Evidence) => { setEvidence(ev); setTab("mail"); };

  if (error && !d) return <div className="panel-pad"><ErrorState message={error} /></div>;
  if (!d || d.request.id !== id) return <PanelSkeleton />;
  const r = d.request;
  const allowed = d.allowedActions[role];
  const other = role === "dispatcher" ? "pieter" : "dispatcher";
  const flags = attentionFlags(r);
  const done = async () => { await reload(); await refresh(); };

  return (
    <div className="panel">
      <div className="panel-hero">
        <button className="icon-btn ws-back" aria-label="Back to the request list" onClick={onBack}><Icon name="arrow" size={16} /></button>
        <div className="hero-main">
          <div className="hero-ref mono">{shortRef(r)}</div>
          <h2 className="hero-title">{r.account?.companyName ?? (r.isBooking ? "Customer not matched" : "Not a booking")}</h2>
          <div className="hero-sub"><Icon name="route" size={14} />{r.isBooking ? routeLabel(r) : d.email?.subject ?? r.emailId}</div>
        </div>
        <div className="hero-side"><motion.span key={r.state} initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1 }} className={`hero-state tone-${STATE_TONE[r.state]}`}><i aria-hidden />{STATE_LABELS[r.state]}</motion.span>{r.routegrid.bookingId && <span className="xs mono muted">{r.routegrid.bookingId}</span>}</div>
      </div>

      <div className="tabs" role="tablist" aria-label="Booking detail" onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button key={t.id} id={`tab-${t.id}`} role="tab" aria-selected={tab === t.id} aria-controls={`panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1} className="tab" onClick={() => setTab(t.id)}>
            {t.label}
            {t.id === "actions" && allowed.length > 0 && <span className="tab-count">{allowed.length}</span>}
            {t.id === "analysis" && flags.some((f) => f.tone !== "info") && <span className="tab-dot" aria-label="needs attention" />}
            {tab === t.id && <motion.span layoutId="tab-ink" className="tab-ink" transition={spring} />}
          </button>
        ))}
      </div>

      <div className="panel-scroll">
        <AnimatePresence mode="wait">
          <motion.div key={tab} id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="panel-body"
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { duration: 0.22 } }} exit={{ opacity: 0, transition: { duration: 0.1 } }}>
            {tab === "summary" && (
              <div className="stack" style={{ gap: 22 }}>
                <FlowTimeline r={r} events={d.events} />
                <div className="next-card">
                  <div className="next-ic" aria-hidden><Icon name="sparkle" size={16} /></div>
                  <div className="next-text"><div className="xs upper faint">Next step</div><div>{r.nextStep}</div></div>
                  {allowed.length > 0 ? <button className="btn primary" onClick={() => setTab("actions")}>Review &amp; act<Icon name="arrow" size={14} /></button>
                    : d.allowedActions[other].length > 0 ? <span className="xs muted">Waiting for {other === "pieter" ? "Pieter" : "a dispatcher"}</span> : null}
                </div>
                {flags.length > 0 && <div className="flags">{flags.map((f) => <span key={f.key} className={`flag ${f.tone}`}>{f.label}</span>)}</div>}
                {r.isBooking ? (
                  <div className="facts2">
                    <Fact k="Pickup" v={fieldValue(r, "pickup_address")} s={[fieldValue(r, "pickup_date"), fieldValue(r, "pickup_time_window")].filter(Boolean).join(" · ") || "date missing"} />
                    <Fact k="Delivery" v={fieldValue(r, "delivery_address")} s={fieldValue(r, "delivery_date") ?? "date missing"} />
                    <Fact k="Load" v={[fieldValue(r, "pallets") && `${fieldValue(r, "pallets")} pallets`, fieldValue(r, "gross_weight") && `${Number(fieldValue(r, "gross_weight")).toLocaleString()} kg gross`].filter(Boolean).join(" · ") || null} s={fieldValue(r, "cargo_description") ?? "cargo not described"} />
                    <Fact k="Customer reference" v={fieldValue(r, "po_number")} s={r.account?.accountId ? `Account ${r.account.accountId}` : "no account match"} />
                    <Fact k="RouteGrid" v={r.routegrid.bookingId} s={r.routegrid.confirmedBy ? `confirmed by ${r.routegrid.confirmedBy}` : r.routegrid.lastHttpStatus ? `last response HTTP ${r.routegrid.lastHttpStatus}` : "nothing sent yet"} empty="Not booked" />
                    <Fact k="Email" v={d.email?.subject ?? r.emailId} s={d.email ? fmtDateTime(d.email.date) : ""} onClick={() => setTab("mail")} />
                  </div>
                ) : <div className="next-card subtle"><div className="next-text small">{STATE_LABELS[r.state]}: the agent classified this email as {r.nonBookingType ?? "not a booking"}. Read it in Original Mail.</div><button className="btn sm" onClick={() => setTab("mail")}>Open mail</button></div>}
              </div>
            )}
            {tab === "mail" && <OriginalMail email={d.email} threadNote={d.threadNote} evidence={evidence} onClear={() => setEvidence(null)} />}
            {tab === "analysis" && <AgentAnalysis d={d} onEvidence={showEvidence} />}
            {tab === "actions" && (
              <div className="stack" style={{ gap: 18 }}>
                <div className="next-card"><div className="next-ic" aria-hidden><Icon name="sparkle" size={16} /></div><div className="next-text"><div className="xs upper faint">Next step</div><div>{r.nextStep}</div></div></div>
                <section className="an-block">
                  <header className="an-head"><div><h4>Available to you</h4><p>Only the actions the server allows for {role === "pieter" ? "Pieter" : "a dispatcher"} in state “{STATE_LABELS[r.state]}”.</p></div></header>
                  {allowed.length ? <ActionBar request={r} allowed={allowed} onDone={done} /> : (
                    <div className="small muted">No actions for your role right now.{d.allowedActions[other].length > 0 && <> {other === "pieter" ? "Pieter" : "A dispatcher"} can: {d.allowedActions[other].map((a) => ACTION_LABELS[a]).join(", ")}. Switch role in the profile menu.</>}</div>
                  )}
                </section>
                {r.questions.length > 0 && (
                  <section className="an-block">
                    <header className="an-head"><div><h4>Questions for the customer</h4><p>Drafted from the missing or unclear details. Nothing is sent automatically.</p></div>
                      <button className="btn sm" onClick={async () => { try { await navigator.clipboard.writeText(r.questions.join("\n")); toast.push("ok", "Questions copied"); } catch { toast.push("bad", "Copy failed – select the text instead"); } }}><Icon name="copy" size={13} />Copy</button></header>
                    <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>{r.questions.map((q, i) => <li key={i} style={{ marginBottom: 4 }}>{q}</li>)}</ol>
                  </section>
                )}
                {r.isBooking && (
                  <section className="an-block">
                    <header className="an-head"><div><h4>RouteGrid</h4><p>What will be, or was, sent.</p></div><Badge tone={r.routegrid.bookingId ? "ok" : "muted"}>{r.routegrid.bookingId ?? "Not booked"}</Badge></header>
                    <dl className="kv">
                      <dt>Driver notes</dt><dd>{r.notesPreview || <span className="faint">none</span>}</dd>
                      <dt>Attempts</dt><dd>{r.routegrid.attempts}{r.routegrid.lastHttpStatus ? ` · last HTTP ${r.routegrid.lastHttpStatus}` : ""}</dd>
                      {r.routegrid.message && <><dt>Message</dt><dd>{r.routegrid.message}</dd></>}
                    </dl>
                  </section>
                )}
              </div>
            )}
            {tab === "audit" && (
              <section className="an-block">
                <header className="an-head"><div><h4>Audit trail</h4><p>{d.events.length} events, append-only. Trace {d.events[0]?.traceId.slice(0, 8) ?? "—"}.</p></div></header>
                <Timeline events={d.events} />
              </section>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function Fact({ k, v, s, empty = "Not given", onClick }: { k: string; v: string | null; s: string; empty?: string; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag className={`fact2${onClick ? " link" : ""}`} onClick={onClick}>
      <div className="f-k">{k}</div>
      <div className={`f-v${v ? "" : " is-none"}`}>{v ?? empty}</div>
      <div className="f-s">{s}</div>
    </Tag>
  );
}

function PanelSkeleton() {
  return (
    <div className="panel panel-pad" aria-busy="true" aria-label="Loading booking">
      <Skeleton h={12} w={120} /><div style={{ height: 10 }} /><Skeleton h={26} w="55%" /><div style={{ height: 8 }} /><Skeleton h={14} w="35%" />
      <div style={{ height: 28 }} /><Skeleton h={36} /><div style={{ height: 22 }} /><Skeleton h={64} /><div style={{ height: 16 }} />
      <div className="facts2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={72} />)}</div>
    </div>
  );
}
