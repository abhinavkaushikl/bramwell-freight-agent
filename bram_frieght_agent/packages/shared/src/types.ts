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
  to?: string; // recipient header; absent on emails stored before it was recorded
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

// ---------- Operations Monitor (GET /api/monitoring) ----------
export type MonitorComponent = "intake" | "dedupe" | "reader" | "checks" | "workflow" | "people" | "routegrid" | "batch";
export type MonitorRange = "1h" | "6h" | "24h" | "7d" | "all";
export type MonitorBucket = "auto" | "5m" | "15m" | "1h" | "1d";

export interface MonitorKpi {
  id: "emails" | "confirmed" | "clean" | "pipelineP95" | "failureRate" | "waiting";
  label: string;
  unit: "count" | "percent" | "ms";
  value: number | null; // null = no data in the period
  previous: number | null; // same metric over the previous period of equal length; null when not comparable
  better: "up" | "down";
  spark: (number | null)[]; // 12 equal slices of the current period
  hint: string;
}
export interface MonitorStage { id: string; label: string; samples: number; p50: number | null; p95: number | null; max: number | null; failures: number }
export interface MonitoringResponse {
  generatedAt: string;
  range: { from: string; to: string; bucketMs: number; buckets: string[]; previous: { from: string; to: string } | null };
  kpis: MonitorKpi[];
  throughput: { emails: number[]; requests: number[]; confirmed: number[] };
  pipelineLatency: { p50: (number | null)[]; p95: (number | null)[]; samples: number[] };
  readerCalls: { p50: (number | null)[]; p95: (number | null)[]; calls: number[]; failed: number[] };
  failureRate: { rate: (number | null)[]; operations: number[]; failures: number[] };
  queueDepth: number[];
  decisionWait: { median: (number | null)[]; samples: number[] };
  components: { id: MonitorComponent; label: string; counts: number[]; total: number }[];
  stages: MonitorStage[];
  outcomes: { state: RequestState; count: number }[];
  failures: { category: string; component: MonitorComponent; source: "audit" | "calls"; count: number; last: string }[];
  checksStopped: { id: string; label: string; count: number }[];
  corrections: { field: string; count: number }[];
  /** untaggedReaderCalls: reader calls logged before calls were tagged by origin; they may include evaluation runs. */
  totals: { events: number; emails: number; requests: number; batches: number; readerCalls: number; routegridPosts: number; untaggedReaderCalls: number };
}
/** One audit event as the Operations Monitor lists it. */
export interface MonitorEvent extends EventRecord { component: MonitorComponent | null; failure: boolean }
export interface MonitorEventsResponse { total: number; events: MonitorEvent[] }

// ---------- Communication Centre (/api/mail) ----------
export type MailFolder = "inbox" | "unread" | "sent" | "drafts" | "starred" | "archived";
export type MailFilter = "all" | "unread" | "booking" | "attachments";
export type MailSort = "newest" | "oldest" | "company";
export type ComposeMode = "reply" | "replyAll" | "forward" | "new";

export interface MailBookingRef { requestId: string; state: RequestState; index: number; total: number; routegridBookingId: string | null }
export interface MailConversationSummary {
  id: string;
  company: string; // matched account name, else the sender's address
  counterparty: string; // customer address (sender of the inbound mail, or the first recipient of a new message)
  subject: string;
  preview: string;
  lastAt: string | null;
  unread: boolean;
  starred: boolean;
  archived: boolean;
  hasAttachments: boolean;
  messageCount: number;
  bookings: MailBookingRef[];
  status: RequestState | null; // the most urgent state among the linked requests
  replied: boolean; // a reply is in the outbox
  hasDraft: boolean;
}
export interface MailAttachment { name: string; url: string | null; mediaType: string | null; available: boolean }
export interface MailMessage {
  id: string;
  direction: "in" | "out";
  /** received: an inbound email · quoted: an earlier message reconstructed from the quoted history inside one · draft · outbox: saved for sending, not delivered */
  kind: "received" | "quoted" | "draft" | "outbox";
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  date: string | null; // ISO when the source date could be read
  dateText: string;
  body: string;
  attachments: MailAttachment[];
  aiAssisted: boolean;
  mode: ComposeMode | null;
  emailId: string | null;
  author: string | null;
}
export interface MailSuggestion { id: string; label: string; basis: string; body: string }
export interface MailConversationDetail { summary: MailConversationSummary; messages: MailMessage[]; suggestions: MailSuggestion[]; deskAddress: string | null }
export interface MailListResponse { counts: Record<MailFolder, number>; items: MailConversationSummary[] }
export interface MailMeta {
  transport: "outbox";
  deliveryNote: string;
  deskAddress: string | null;
  aiDrafting: { mode: "off" | "live"; available: boolean; reason: string | null; promptVersion: string };
}
export interface MailDraftInput {
  conversationId?: string | null;
  mode: ComposeMode;
  inReplyTo?: string | null; // email id being answered or forwarded
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  aiAssisted?: boolean;
}
export interface AiDraftResult { text: string; warnings: string[]; model: string; promptVersion: string }
/** A message written in the portal: a draft, or a message saved to the outbox (never delivered while the transport is "outbox"). */
export interface MailDraft {
  id: string;
  conversationId: string;
  status: "draft" | "outbox";
  mode: ComposeMode;
  inReplyTo: string | null;
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  aiAssisted: boolean;
  author: string;
  createdAt: string;
  updatedAt: string;
  sentAt: string | null;
}
export interface MailSendResult { message: MailDraft; delivered: false; note: string }
