import type { BookingRequest, MailSuggestion, RequestState } from "@bf/shared";

/**
 * Reply templates built only from what the backend already knows about the linked requests: the SOP §3
 * questions drafted by the checks, the RouteGrid booking ID, the duplicate match. Nothing is guessed, no
 * booking is promised before RouteGrid confirms it, and internal reasons (escalation, credit, DG, weight)
 * are never mentioned. A dispatcher reviews and sends every reply (SOP §3: no auto-reply).
 */
export const SIGN_OFF = "Kind regards,\nBramwell Freight – Dispatch";
const IN_REVIEW: RequestState[] = ["PROCESSING", "DISPATCHER_REVIEW", "ESCALATED", "AWAITING_APPROVAL", "READY_TO_SUBMIT", "SUBMITTING", "OUTCOME_UNCERTAIN", "UNCERTAIN_NEEDS_DECISION", "REJECTED"];
const DONE: RequestState[] = ["CONFIRMED", "CLOSED", "ALREADY_BOOKED", "NOT_A_BOOKING"];

const field = (r: BookingRequest, name: string) => r.fields.find((f) => f.name === name)?.value ?? null;
const shipment = (r: BookingRequest) => (r.totalInEmail > 1 ? `Shipment ${r.index} of ${r.totalInEmail}` : "Your shipment");

export function suggestReplies(requests: BookingRequest[]): MailSuggestion[] {
  const reqs = [...requests].sort((a, b) => a.index - b.index);
  const out: MailSuggestion[] = [];

  const asking = reqs.filter((r) => r.questions.length > 0 && !DONE.includes(r.state));
  if (asking.length) {
    const blocks = asking.map((r) => `${reqs.length > 1 ? `${shipment(r)}:\n` : ""}${r.questions.map((q, i) => `${i + 1}. ${q}`).join("\n")}`);
    out.push({
      id: "ask-missing", label: "Ask for the missing details", basis: "Questions drafted by the SOP §3 checks",
      body: `Hello,\n\nThank you for your booking request. Before we can book it, we need a little more information:\n\n${blocks.join("\n\n")}\n\nAs soon as we have these details we will process your booking.\n\n${SIGN_OFF}`,
    });
  }

  const confirmed = reqs.filter((r) => r.state === "CONFIRMED" && r.routegrid.bookingId);
  if (confirmed.length) {
    const lines = confirmed.map((r) => {
      const dates = [field(r, "pickup_date") && `pickup ${field(r, "pickup_date")}`, field(r, "delivery_date") && `delivery ${field(r, "delivery_date")}`].filter(Boolean).join(", ");
      return `- ${shipment(r)}: booking reference ${r.routegrid.bookingId}${dates ? ` (${dates})` : ""}`;
    });
    out.push({
      id: "confirm", label: "Confirm the booking", basis: "Booking reference returned by RouteGrid",
      body: `Hello,\n\nThank you for your request. We have booked your transport:\n\n${lines.join("\n")}\n\nPlease quote the booking reference in any follow-up.\n\n${SIGN_OFF}`,
    });
  }

  const dup = reqs.filter((r) => r.state === "ALREADY_BOOKED");
  if (dup.length) {
    const refs = [...new Set(dup.flatMap((r) => r.duplicate?.candidates.filter((c) => c.source === "routegrid").map((c) => c.ref) ?? []))];
    out.push({
      id: "duplicate", label: "Point to the existing booking", basis: "Duplicate check (SOP §6)",
      body: `Hello,\n\nThank you for your message. We already have this transport booked${refs.length ? ` under reference ${refs.join(", ")}` : ""}, so we have not created a second booking. If you need an additional truck, just let us know.\n\n${SIGN_OFF}`,
    });
  }

  if (reqs.some((r) => IN_REVIEW.includes(r.state))) {
    out.push({
      id: "acknowledge", label: "Acknowledge receipt", basis: "Request still being reviewed – nothing is promised",
      body: `Hello,\n\nThank you for your booking request. We have received it and are reviewing the details now. We will confirm as soon as the booking is in place.\n\n${SIGN_OFF}`,
    });
  }
  if (reqs.some((r) => r.state === "NOT_A_BOOKING")) {
    out.push({ id: "noted", label: "Thank them for the update", basis: "Classified as not a booking request", body: `Hello,\n\nThank you for letting us know – we have noted this.\n\n${SIGN_OFF}` });
  }
  if (out.length === 0) {
    out.push({ id: "acknowledge", label: "Acknowledge receipt", basis: "No booking linked to this conversation", body: `Hello,\n\nThank you for your message. We will come back to you shortly.\n\n${SIGN_OFF}` });
  }
  return out;
}
