import { useMemo } from "react";
import { motion } from "motion/react";
import { useData } from "../hooks/useData.tsx";
import { go } from "../hooks/useRoute.ts";
import { isException, isWaiting } from "../lib.ts";
import { item, page } from "../motion.ts";
import { deriveStages } from "../components/Workflow.tsx";
import { Icon } from "../components/Icon.tsx";
import { Button, Card, EmptyState, Kpi, SkeletonList, StackBar, StateBadge, Timeline } from "../components/ui.tsx";

const FUNNEL = ["Email received", "AI extraction", "Data validation", "Business rules", "Human approval", "RouteGrid submission", "Booking confirmed"];

export default function CommandCentre() {
  const { requests, events, loading, runBatch, batchRunning, config } = useData();
  const k = useMemo(() => ({
    total: requests.length,
    waiting: requests.filter(isWaiting).length,
    confirmed: requests.filter((r) => r.state === "CONFIRMED").length,
    exceptions: requests.filter(isException).length,
  }), [requests]);
  // How far each request got through the real workflow (from its audit events)
  const funnel = useMemo(() => {
    const done = FUNNEL.map(() => 0);
    for (const r of requests.filter((x) => x.isBooking)) {
      const ev = events.filter((e) => e.requestId === r.id || (e.emailId === r.emailId && !e.requestId));
      const st = deriveStages(r, ev);
      FUNNEL.forEach((label, i) => { const s = st.find((x) => x.label === label); if (label === "Booking confirmed" ? r.state === "CONFIRMED" : s?.st === "done") done[i]! += 1; });
    }
    return done;
  }, [requests, events]);
  const alerts = requests.filter(isException);
  const mix = [
    { label: "Ready to approve", value: requests.filter((r) => r.state === "AWAITING_APPROVAL").length, tone: "accent" as const },
    { label: "Needs review or info", value: requests.filter((r) => ["DISPATCHER_REVIEW", "NEEDS_INFORMATION"].includes(r.state)).length, tone: "warn" as const },
    { label: "Exceptions", value: k.exceptions, tone: "bad" as const },
    { label: "Confirmed", value: k.confirmed, tone: "ok" as const },
    { label: "Closed or already booked", value: requests.filter((r) => ["ALREADY_BOOKED", "CLOSED", "NOT_A_BOOKING"].includes(r.state)).length, tone: "muted" as const },
  ];
  const booking = requests.filter((r) => r.isBooking).length || 1;

  return (
    <motion.div className="page" variants={page} initial="initial" animate="enter">
      <motion.div variants={item} className="page-head">
        <div>
          <h1>Good morning</h1>
          <p>{requests.length ? `${k.waiting} of ${k.total} requests need a person. ${k.exceptions ? `${k.exceptions} exception${k.exceptions > 1 ? "s" : ""} first.` : "No exceptions."}` : "Run the morning batch to read today's inbox."}</p>
        </div>
        <span className="spacer" />
        <Button variant="primary" loading={batchRunning} onClick={runBatch}><Icon name="play" size={14} />{batchRunning ? (config?.readerMode === "live" ? "Claude is reading the inbox…" : "Reading the inbox…") : "Run morning batch"}</Button>
      </motion.div>
      {loading ? <SkeletonList rows={4} /> : requests.length === 0 ? (
        <Card><EmptyState icon="inbox" title="Inbox not read yet">The AI reads every email, checks it against the SOP and prepares bookings for your approval.</EmptyState></Card>
      ) : (
        <div className="stack" style={{ gap: 24 }}>
          <motion.div variants={item} className="grid kpis">
            <Kpi label="Requests" value={k.total} onClick={() => go("studio")} />
            <Kpi label="Waiting for you" value={k.waiting} tone="warn" onClick={() => go("approvals")} />
            <Kpi label="Confirmed" value={k.confirmed} tone="ok" hint="with RouteGrid ID" />
            <Kpi label="Exceptions" value={k.exceptions} tone="bad" hint="escalated · uncertain · rejected" onClick={() => go("studio")} />
          </motion.div>

          <motion.div variants={item}>
            <Card title="Today's booking flow" action={<span className="xs faint">booking requests reaching each stage</span>}>
              <div className="bars">
                {FUNNEL.map((label, i) => (
                  <div key={label} className="bar-row">
                    <span className="muted">{label}</span>
                    <div className="bar-track"><div className="bar-fill tone-accent" style={{ width: `${(funnel[i]! / booking) * 100}%`, animationDelay: `${i * 70}ms` }} /></div>
                    <span className="mono" style={{ textAlign: "right" }}>{funnel[i]}</span>
                  </div>
                ))}
              </div>
            </Card>
          </motion.div>

          <motion.div variants={item} className="grid two">
            <Card title="Where requests stand"><StackBar parts={mix} /></Card>
            <Card title="Needs attention">
              {alerts.length === 0 ? <EmptyState icon="check" title="No exceptions" /> : (
                <ul className="list" style={{ margin: "0 -6px" }}>
                  {alerts.map((r) => (
                    <li key={r.id} className="list-item" tabIndex={0} onClick={() => go("studio", r.id)} onKeyDown={(e) => e.key === "Enter" && go("studio", r.id)}>
                      <div className="row"><strong className="small">{r.account?.companyName ?? r.emailId}</strong><span className="spacer" /><StateBadge state={r.state} /></div>
                      <div className="xs muted" style={{ marginTop: 2 }}>{r.nextStep}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </motion.div>

          <motion.div variants={item}>
            <Card title="Latest activity" action={<button className="btn sm ghost" onClick={() => go("activity")}>View all</button>}>
              <Timeline events={[...events].reverse().filter((e) => e.type !== "intake.skip").slice(0, 6)} showRequest />
            </Card>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}
