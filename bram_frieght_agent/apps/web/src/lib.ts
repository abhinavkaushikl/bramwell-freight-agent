import type { BookingRequest, EventRecord } from "@bf/shared";

export const isException = (r: BookingRequest) => ["ESCALATED", "OUTCOME_UNCERTAIN", "UNCERTAIN_NEEDS_DECISION", "REJECTED"].includes(r.state);
export const isWaiting = (r: BookingRequest) => ["AWAITING_APPROVAL", "DISPATCHER_REVIEW", "NEEDS_INFORMATION", "ESCALATED", "UNCERTAIN_NEEDS_DECISION", "NOT_A_BOOKING"].includes(r.state);
/** Requests from the most recent batch that processed emails (older batches stay visible in Activity). */
export function currentRequests(all: BookingRequest[]): BookingRequest[] {
  return [...all].sort((a, b) => a.emailId.localeCompare(b.emailId) || a.index - b.index);
}
export const humanTouched = (events: EventRecord[]) => new Set(events.filter((e) => e.type.startsWith("human.") && e.requestId).map((e) => e.requestId!));
