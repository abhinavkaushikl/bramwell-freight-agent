import type { BookingRequest, EventRecord } from "@bf/shared";
import { motion } from "motion/react";
import { deriveStages } from "../Workflow.tsx";
import { Icon } from "../Icon.tsx";

type St = "done" | "current" | "blocked" | "failed" | "skipped" | "pending";
const ICON: Record<St, string> = { done: "check", current: "dot", blocked: "alert", failed: "x", skipped: "dot", pending: "dot" };
const WORD: Record<St, string> = { done: "Done", current: "In progress", blocked: "Needs a person", failed: "Failed", skipped: "Not needed", pending: "Waiting" };

/** Seven-step booking timeline. Every status comes from deriveStages (request state + audit events); times from real events. */
export function FlowTimeline({ r, events }: { r: BookingRequest; events: EventRecord[] }) {
  const s = Object.fromEntries(deriveStages(r, events).map((x) => [x.key, x]));
  const at = (pred: (e: EventRecord) => boolean) => events.find(pred)?.ts ?? null;
  const worst = (...xs: (St | undefined)[]): St => (["failed", "blocked", "current", "done", "skipped", "pending"] as St[]).find((k) => xs.includes(k)) ?? "pending";
  const steps: { label: string; st: St; ts: string | null; hint: string }[] = [
    { label: "Email received", st: s.email?.st as St, ts: at((e) => e.type === "intake"), hint: s.email?.explain ?? "" },
    { label: "AI agent processing", st: s.extract?.st as St, ts: at((e) => e.type.startsWith("reader.")), hint: s.extract?.explain ?? "" },
    { label: "Fields extracted", st: s.validate?.st as St, ts: at((e) => e.type === "checks"), hint: s.validate?.explain ?? "" },
    { label: "Business rules validated", st: s.rules?.st as St, ts: at((e) => e.type === "checks"), hint: s.rules?.explain ?? "" },
    { label: "Human approval", st: s.approve?.st as St, ts: at((e) => e.type.startsWith("human.")), hint: s.approve?.explain ?? "" },
    { label: "Booking submitted", st: worst(s.submit?.st as St, s.reconcile?.st === "blocked" ? "blocked" : undefined), ts: at((e) => e.type === "routegrid.create"), hint: s.submit?.explain ?? "" },
    { label: "Booking confirmed", st: s.confirm?.st as St, ts: [...events].reverse().find((e) => e.type === "state" && /→ (CONFIRMED|ALREADY_BOOKED)/.test(e.summary))?.ts ?? null, hint: s.confirm?.explain ?? "" },
  ];
  return (
    <ol className="flowline" aria-label="Booking workflow">
      {steps.map((x, i) => (
        <motion.li key={x.label} className={`fl-step ${x.st}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04, duration: 0.3 }} title={x.hint}>
          <span className="fl-node" aria-hidden><Icon name={ICON[x.st]} size={x.st === "done" || x.st === "failed" || x.st === "blocked" ? 12 : 10} /></span>
          <span className="fl-label">{x.label}</span>
          <span className="fl-meta">{x.ts && x.st !== "pending" && x.st !== "skipped" ? new Date(x.ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : WORD[x.st]}</span>
          <span className="sr-only">{WORD[x.st]}</span>
        </motion.li>
      ))}
    </ol>
  );
}
