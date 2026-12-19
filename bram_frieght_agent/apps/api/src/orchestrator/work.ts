import type { AttachmentExtraction, BookingRequest, ExtractedFields, FieldName } from "@bf/shared";
import type { Correction } from "../services/reconciler.ts";

/** Internal per-request working record persisted by the orchestrator (not sent raw to the UI). */
export interface RequestWork {
  request: BookingRequest;
  traceId: string;
  senderEmail: string;
  senderEntity: string | null;
  threadNote: string | null;
  bodyText: string;
  bodyFields: ExtractedFields | null;
  attachments: Array<{ name: string; extraction: AttachmentExtraction }>;
  llmHazardMentions: Array<{ text: string; is_negated: boolean }>;
  corrections: Partial<Record<FieldName, Correction>>;
  confirmations: Partial<Record<FieldName, string>>;
  accountOverride: { accountId: string; user: string } | null;
  readerInfo: string;
}
