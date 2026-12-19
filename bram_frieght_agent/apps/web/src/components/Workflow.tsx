import { motion } from "motion/react";
import type { BookingRequest, EventRecord } from "@bf/shared";
import { ease } from "../motion.ts";
import { Icon } from "./Icon.tsx";

type St = "done" | "current" | "blocked" | "failed" | "skipped" | "pending";
interface Stage { key: string; label: string; icon: string; st: St; sub: string; explain: string }

/**
 * The 9-stage booking journey, derived only from the request's real state and its audit events.
 * Nothing here is simulated: a stage is "done" only if the backend recorded it.
 */
export function deriveStages(r: BookingRequest, events: EventRecord[]): Stage[] {
  const has = (p: string) => events.some((e) => e.type.startsWith(p));
  const s = r.state;
  const fail = (ids: string[]) => r.checks.filter((c) => ids.some((i) => c.id.startsWith(i)) && c.status !== "pass" && c.status !== "warning");
  const dataIssues = fail(["SOP-2", "SOP-3"]);
  const ruleIssues = fail(["SOP-1", "SOP-4", "SOP-5", "SOP-6"]);
  const approved = has("human.approve") || has("human.approveResubmit") || ["READY_TO_SUBMIT", "SUBMITTING", "CONFIRMED", "OUTCOME_UNCERTAIN", "UNCERTAIN_NEEDS_DECISION", "REJECTED"].includes(s) && has("routegrid");
  const posted = has("routegrid.create");
  const reconciled = has("reconcile.check");
  const confirmed = s === "CONFIRMED";
  const notBooking = !r.isBooking;
  const stopped = notBooking || s === "ALREADY_BOOKED" || s === "CLOSED";

  const stages: Stage[] = [
    { key: "email", label: "Email received", icon: "mail", st: has("intake") ? "done" : "current", sub: r.emailId, explain: "The email was registered once (by checksum) so a re-run never processes it twice." },
    { key: "extract", label: "AI extraction", icon: "scan", st: has("reader.error") ? "failed" : has("reader.email") ? "done" : "current",
      sub: has("reader.attachment") ? "text + vision" : "text", explain: "The Shipment Reader (Claude) extracted each value with a verbatim quote; values it could not quote were dropped." },
    { key: "validate", label: "Data validation", icon: "list", st: notBooking ? "skipped" : !has("checks") ? "pending" : dataIssues.length ? "blocked" : "done",
      sub: notBooking ? "not a booking" : dataIssues.length ? `${dataIssues.length} issue(s)` : `${r.missing.length ? "missing" : "complete"}`, explain: dataIssues.length ? dataIssues.map((c) => c.reason).join(" ") : "All required details are present, dates are valid and weights are in kg." },
    { key: "rules", label: "Business rules", icon: "shield", st: notBooking ? "skipped" : !has("checks") ? "pending" : ruleIssues.some((c) => c.status === "fail") ? (s === "ALREADY_BOOKED" ? "done" : "blocked") : ruleIssues.length ? "blocked" : "done",
      sub: ruleIssues.length ? ruleIssues.map((c) => c.id).join(" · ") : "SOP §1–§6 pass", explain: ruleIssues.length ? ruleIssues.map((c) => `${c.id}: ${c.reason}`).join(" ") : "Account active, under 24,000 kg, no dangerous goods, not already booked." },
    { key: "approve", label: "Human approval", icon: "user", st: stopped ? "skipped" : approved ? "done" : ["AWAITING_APPROVAL", "DISPATCHER_REVIEW", "NEEDS_INFORMATION", "ESCALATED"].includes(s) ? "current" : "pending",
      sub: s === "ESCALATED" ? "Pieter decides" : approved ? "approved" : s === "AWAITING_APPROVAL" ? "waiting" : "", explain: "Nothing is sent to RouteGrid without a person approving it (interim approval-first default, OD-01)." },
    { key: "submit", label: "RouteGrid submission", icon: "send", st: stopped ? "skipped" : !posted ? (s === "SUBMITTING" || s === "READY_TO_SUBMIT" ? "current" : "pending") : s === "REJECTED" ? "failed" : "done",
      sub: posted ? `HTTP ${r.routegrid.lastHttpStatus ?? "—"} · ${r.routegrid.attempts}×` : "", explain: "POST /bookings is sent once, after a pre-submit check and a write-ahead ledger entry. It is never retried blindly." },
    { key: "reconcile", label: "Reconciliation", icon: "refresh", st: stopped ? "skipped" : reconciled ? (confirmed ? "done" : s === "UNCERTAIN_NEEDS_DECISION" ? "blocked" : "current") : confirmed ? "skipped" : s === "OUTCOME_UNCERTAIN" ? "current" : "pending",
      sub: reconciled ? "checked RouteGrid" : confirmed ? "not needed" : "", explain: "If RouteGrid's answer was unclear (503/timeout), the system checks RouteGrid instead of resending." },
    { key: "confirm", label: "Booking confirmed", icon: "check", st: confirmed || s === "ALREADY_BOOKED" ? "done" : s === "REJECTED" ? "failed" : notBooking || s === "CLOSED" ? "skipped" : "pending",
      sub: r.routegrid.bookingId ?? (s === "ALREADY_BOOKED" ? "existing" : ""), explain: confirmed ? `Confirmed by ${r.routegrid.confirmedBy} as ${r.routegrid.bookingId}.` : "Shown only with a RouteGrid booking ID." },
    { key: "analytics", label: "Analytics updated", icon: "chart", st: ["CONFIRMED", "ALREADY_BOOKED", "CLOSED", "REJECTED", "NOT_A_BOOKING", "ESCALATED"].includes(s) ? "done" : "pending",
      sub: "", explain: "Outcome counts, intervention rate and RouteGrid reliability are computed from this audit trail." },
  ];
  return stages;
}

export function Workflow({ r, events }: { r: BookingRequest; events: EventRecord[] }) {
  const stages = deriveStages(r, events);
  const lastDone = stages.reduce((a, s, i) => (s.st === "done" || s.st === "skipped" ? i : a), 0);
  const focus = stages.find((s) => ["current", "blocked", "failed"].includes(s.st)) ?? stages[lastDone]!;
  return (
    <div>
      <div className="flow" role="list" aria-label="Booking workflow">
        <div className="flow-track" aria-hidden>
          <motion.div className="flow-fill" initial={{ scaleX: 0 }} animate={{ scaleX: lastDone / (stages.length - 1) }} transition={{ duration: 0.9, ease: ease.out }} />
        </div>
        {stages.map((s, i) => (
          <motion.div key={s.key} role="listitem" className={`flow-step ${s.st}`} aria-label={`${s.label}: ${s.st}`}
            initial={{ opacity: 0, y: 6 }} animate={{ opacity: s.st === "pending" || s.st === "skipped" ? 0.55 : 1, y: 0 }} transition={{ delay: 0.04 * i, duration: 0.3, ease: ease.out }}>
            <motion.div className="flow-node" layout key={s.st} initial={{ scale: 0.8 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 28 }}>
              <Icon name={s.st === "done" ? "check" : s.st === "failed" || s.st === "blocked" ? "alert" : s.icon} />
            </motion.div>
            <div className="flow-label">{s.label}</div>
            {s.sub && <div className="flow-sub">{s.sub}</div>}
          </motion.div>
        ))}
      </div>
      <motion.div className="flow-explain" key={focus.key + focus.st} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: ease.out }}>
        <div>
          <div className="k">{focus.label} · {focus.st === "current" ? "in progress" : focus.st}</div>
          <div className="small muted" style={{ marginTop: 2 }}>{focus.explain}</div>
        </div>
      </motion.div>
    </div>
  );
}
