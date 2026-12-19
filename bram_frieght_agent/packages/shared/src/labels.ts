import type { RequestState, ReviewReason } from "./types.ts";

/** Plain-language badge for each backend state (Agent_architecture.md §14.2). */
export const STATE_LABELS: Record<RequestState, string> = {
  RECEIVED: "Reading…",
  PROCESSING: "Reading…",
  NOT_A_BOOKING: "Not a booking",
  NEEDS_INFORMATION: "Needs customer info",
  DISPATCHER_REVIEW: "Needs your review",
  ESCALATED: "With Pieter",
  ALREADY_BOOKED: "Already booked",
  AWAITING_APPROVAL: "Ready – approve?",
  READY_TO_SUBMIT: "Queued",
  SUBMITTING: "Sending…",
  CONFIRMED: "Confirmed",
  REJECTED: "Rejected – nothing booked",
  OUTCOME_UNCERTAIN: "Outcome unknown – don't rebook",
  UNCERTAIN_NEEDS_DECISION: "Outcome unknown – decision needed",
  CLOSED: "Closed",
};

export const REVIEW_REASON_LABELS: Record<ReviewReason, string> = {
  account_unclear: "Account could not be matched with high confidence",
  possible_duplicate: "Possible duplicate of another booking",
  source_conflict: "Email and attachment disagree",
  check_attachment_values: "Values read from an attachment – please check against the document",
  carried_over_value: "Value taken from an earlier message in the thread – please confirm",
  could_not_read: "The email could not be read reliably",
  attachment_mapping: "Attachment could not be linked to one shipment",
  routegrid_rejected: "RouteGrid rejected the booking",
};

export const HUMAN_STATES: RequestState[] = [
  "NEEDS_INFORMATION",
  "DISPATCHER_REVIEW",
  "ESCALATED",
  "AWAITING_APPROVAL",
  "UNCERTAIN_NEEDS_DECISION",
  "OUTCOME_UNCERTAIN",
  "REJECTED",
  "NOT_A_BOOKING",
];
export const TERMINAL_STATES: RequestState[] = ["CONFIRMED", "ALREADY_BOOKED", "CLOSED"];
