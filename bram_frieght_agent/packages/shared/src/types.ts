// Shared domain contracts for the API and the dispatcher screen.
// Architecture refs: Agent_architecture.md §6.4 (field contract), §8.9 (states).

export const REQUEST_STATES = [
  "RECEIVED",
  "PROCESSING",
  "NOT_A_BOOKING",
  "NEEDS_INFORMATION",
  "DISPATCHER_REVIEW",
  "ESCALATED",
  "ALREADY_BOOKED",
  "AWAITING_APPROVAL",
  "READY_TO_SUBMIT",
  "SUBMITTING",
  "CONFIRMED",
  "REJECTED",
  "OUTCOME_UNCERTAIN",
  "UNCERTAIN_NEEDS_DECISION",
  "CLOSED",
] as const;
export type RequestState = (typeof REQUEST_STATES)[number];

export type Role = "dispatcher" | "pieter" | "system";

/** Canonical shipment fields the Shipment Reader may extract. */
export const FIELD_NAMES = [
  "pickup_address",
  "pickup_date",
  "pickup_time_window",
  "delivery_address",
  "delivery_date",
  "cargo_description",
  "pallets",
  "gross_weight",
  "net_weight",
  "tare_weight",
  "po_number",
  "other_reference",
  "driver_notes",
  "handling_requirements",
] as const;
export type FieldName = (typeof FIELD_NAMES)[number];

export type SourceKind = "email_body" | "attachment" | "dispatcher";

export interface FieldSource {
  kind: SourceKind;
  file: string | null; // attachment file name
  page: number | null; // PDF page (1-based) or 1 for a single image
  fromEarlierMessage: boolean; // value taken from an older message quoted in the thread
}

export type ReadStatus = "clear" | "partially_legible" | "not_found" | "illegible";

/** One candidate value for a field, from one source. */
export interface FieldCandidate {
  value: string | null; // normalised value (ISO date, kg number as string, ...)
  rawText: string | null; // wording exactly as in the source
  evidenceText: string | null;
  readStatus: ReadStatus;
  grounded: boolean;
  source: FieldSource;
}

export type ReconcileStatus = "agree" | "single_source" | "conflict" | "missing";

export interface ConsolidatedField {
  name: FieldName;
  value: string | null; // null when missing OR when in conflict (never auto-chosen)
  status: ReconcileStatus;
  candidates: FieldCandidate[];
  needsCheck: boolean; // vision-sourced, carried over from an earlier message, ungrounded, ...
  checkReasons: string[];
  confirmedBy: string | null; // dispatcher who confirmed / corrected
}

export type CheckStatus = "pass" | "fail" | "needs_clarification" | "warning";
export interface CheckResult {
  id: string; // e.g. "SOP-1"
  label: string;
  status: CheckStatus;
  reason: string; // plain language
  escalate?: boolean;
}

export type MatchConfidence = "high" | "medium" | "unclear";
export interface AccountMatch {
  accountId: string | null;
  companyName: string | null;
  status: string | null;
  confidence: MatchConfidence;
  evidence: string[];
}

export type DuplicateClass = "exact" | "possible" | "none";
export interface DuplicateResult {
  classification: DuplicateClass;
  candidates: Array<{ ref: string; source: "routegrid" | "ledger" | "batch"; matchedFields: string[] }>;
}

export type ReviewReason =
  | "account_unclear"
  | "possible_duplicate"
  | "source_conflict"
  | "check_attachment_values"
  | "carried_over_value"
  | "could_not_read"
  | "attachment_mapping"
  | "routegrid_rejected";

export interface RouteGridInfo {
  bookingId: string | null;
  lastHttpStatus: number | null;
  message: string | null;
  confirmedBy: "response" | "reconciliation" | "manual" | null;
  attempts: number;
}

export interface BookingRequest {
  id: string; // e.g. "email-02#2"
  batchId: string;
  emailId: string;
  index: number; // 1-based position inside the email
  totalInEmail: number;
  state: RequestState;
  isBooking: boolean;
  nonBookingType: string | null;
  fields: ConsolidatedField[];
  account: AccountMatch | null;
  checks: CheckResult[];
  duplicate: DuplicateResult | null;
  reviewReasons: ReviewReason[];
  missing: FieldName[];
  questions: string[];
  notesPreview: string;
  hazardMentions: string[];
  urgencyMentions: string[];
  nextStep: string;
  owner: "dispatcher" | "pieter" | "none";
  routegrid: RouteGridInfo;
  pieterReleased: boolean;
  updatedAt: string;
}

export interface EmailRecord {
  id: string; // e.g. "email-01"
  batchId: string;
  file: string;
  checksum: string;
  from: string;
  subject: string;
  date: string;
  body: string;
  attachments: Array<{ name: string; mediaType: string | null; supported: boolean; missing: boolean }>;
}

export interface EventRecord {
  id: number;
  ts: string;
  traceId: string;
  batchId: string | null;
  emailId: string | null;
  requestId: string | null;
  type: string;
  actor: string;
  summary: string;
  data: unknown;
}

export interface AppConfigView {
  approvalMode: "approval" | "straight_through";
  pieterCanRelease: boolean;
  grossWeightPolicy: "lenient_with_warning" | "strict";
  dgNegativeMentions: "escalate" | "ignore";
  notesRequestRef: boolean;
  routegridMode: "fake" | "http";
  readerMode: "live" | "recorded";
  model: string;
  snapshotNote: string;
  interimNotice: string;
}
