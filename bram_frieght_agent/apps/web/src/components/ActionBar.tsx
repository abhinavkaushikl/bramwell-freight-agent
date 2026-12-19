import { useState } from "react";
import type { ActionInput, BookingRequest } from "@bf/shared";
import { FIELD_NAMES, STATE_LABELS } from "@bf/shared";
import { api } from "../api.ts";
import { useSession } from "../hooks/useSession.tsx";
import { useToast } from "./Toast.tsx";
import { Button, Dialog } from "./ui.tsx";

type Action = ActionInput["action"];
export const ACTION_LABELS: Record<Action, string> = {
  approve: "Approve & send", correct: "Correct a value", confirmFields: "Values checked", requestInfo: "Ask customer",
  escalate: "Escalate to Pieter", reject: "Close – don't book", pieterRelease: "Release for booking",
  approveResubmit: "Not in RouteGrid – resubmit", markConfirmed: "Found it – enter ID", recheck: "Check RouteGrid again", closeNotBooking: "Handled – close",
};
const PRIMARY: Action[] = ["approve", "pieterRelease", "confirmFields", "markConfirmed"];
const NEEDS_REASON: Action[] = ["reject", "escalate", "pieterRelease", "approveResubmit", "closeNotBooking"];

/**
 * Renders exactly the actions the backend allows for this state and role, and performs them through the review API.
 * The UI never decides whether something may be booked.
 */
export function ActionBar({ request, allowed, onDone, compact }: { request: BookingRequest; allowed: Action[]; onDone: () => Promise<void> | void; compact?: boolean }) {
  const { user, role } = useSession();
  const toast = useToast();
  const [busy, setBusy] = useState<Action | null>(null);
  const [dialog, setDialog] = useState<Action | null>(null);
  const [field, setField] = useState<string>(request.missing[0] ?? "delivery_address");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");

  const run = async (action: Action, extra: Partial<ActionInput> = {}) => {
    setBusy(action);
    try {
      const r = await api.act(request.id, { action, user, role, ...extra });
      toast.push(r.state === "CONFIRMED" ? "ok" : ["REJECTED", "UNCERTAIN_NEEDS_DECISION", "OUTCOME_UNCERTAIN"].includes(r.state) ? "warn" : "info",
        `${request.emailId}: ${STATE_LABELS[r.state]}${r.routegrid.bookingId && r.state === "CONFIRMED" ? ` · ${r.routegrid.bookingId}` : ""}`);
      setDialog(null); setValue(""); setReason("");
      await onDone();
    } catch (e) {
      toast.push("bad", (e as Error).message);
    } finally { setBusy(null); }
  };
  const click = (a: Action) => (a === "approve" || a === "correct" || a === "markConfirmed" || NEEDS_REASON.includes(a) ? setDialog(a) : run(a));

  const submitDialog = () => {
    if (!dialog) return;
    if (dialog === "correct") return run("correct", { payload: { field, value } });
    if (dialog === "markConfirmed") return run("markConfirmed", { payload: { bookingId: value.trim() } });
    return run(dialog, { reason: reason || undefined });
  };
  const dialogValid = dialog === "correct" ? value.trim() !== "" : dialog === "markConfirmed" ? /\S/.test(value) : true;

  if (allowed.length === 0) return <span className="small faint">No actions for {role === "pieter" ? "Pieter" : "a dispatcher"} in this state.</span>;
  return (
    <>
      <div className="row wrap">
        {allowed.filter((a) => !compact || ["approve", "reject", "pieterRelease", "escalate"].includes(a)).map((a) => (
          <Button key={a} size={compact ? "sm" : undefined} variant={PRIMARY.includes(a) && !(a === "confirmFields" && allowed.includes("approve")) ? "primary" : a === "reject" ? "danger" : undefined} loading={busy === a} disabled={busy !== null} onClick={() => click(a)}>
            {ACTION_LABELS[a]}
          </Button>
        ))}
      </div>
      <Dialog open={dialog !== null} title={dialog ? ACTION_LABELS[dialog] : ""} onClose={() => setDialog(null)}
        footer={<><Button variant="ghost" onClick={() => setDialog(null)}>Cancel</Button><Button variant="primary" disabled={!dialogValid} loading={busy !== null} onClick={submitDialog}>{dialog === "approve" ? "Send to RouteGrid" : "Confirm"}</Button></>}>
        {dialog === "approve" && (() => {
          const v = (n: string) => request.fields.find((f) => f.name === n)?.value ?? "—";
          return (
            <>
              <p className="small muted">This sends the booking to RouteGrid now. RouteGrid has no undo, so check the summary.</p>
              <dl className="kv" style={{ marginTop: 8 }}>
                <dt>Customer</dt><dd>{request.account?.companyName ?? "—"}</dd>
                <dt>Pickup</dt><dd>{v("pickup_address")} · {v("pickup_date")}</dd>
                <dt>Delivery</dt><dd>{v("delivery_address")} · {v("delivery_date")}</dd>
                <dt>Load</dt><dd>{v("pallets")} pallets · {v("gross_weight")} kg gross</dd>
                {request.notesPreview && <><dt>Driver notes</dt><dd>{request.notesPreview}</dd></>}
              </dl>
            </>
          );
        })()}
        {dialog === "correct" && (
          <>
            <p className="small muted">Every check runs again after the correction. The change is recorded under your name.</p>
            <label htmlFor="f-field">Field</label>
            <select id="f-field" className="select" value={field} onChange={(e) => setField(e.target.value)}>
              {[...FIELD_NAMES, "account_id"].map((f) => <option key={f} value={f}>{f.replace(/_/g, " ")}{request.missing.includes(f as never) ? " (missing)" : ""}</option>)}
            </select>
            <label htmlFor="f-value">New value</label>
            <input id="f-value" className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder={field.includes("date") ? "YYYY-MM-DD" : ""} />
          </>
        )}
        {dialog === "markConfirmed" && (
          <>
            <p className="small muted">Only if you found this booking in RouteGrid yourself.</p>
            <label htmlFor="f-bid">RouteGrid booking ID</label>
            <input id="f-bid" className="input mono" value={value} onChange={(e) => setValue(e.target.value)} placeholder="RG-BK-2026-…" />
          </>
        )}
        {dialog && NEEDS_REASON.includes(dialog) && (
          <>
            {dialog === "approveResubmit" && <p className="notice">Only resubmit after checking RouteGrid: the booking must NOT be there, or a second truck will be booked.</p>}
            <label htmlFor="f-reason">Reason (saved in the audit log)</label>
            <input id="f-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
          </>
        )}
      </Dialog>
    </>
  );
}
