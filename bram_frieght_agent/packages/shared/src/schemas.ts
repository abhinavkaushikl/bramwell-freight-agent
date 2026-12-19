import { z } from "zod";
import { FIELD_NAMES } from "./types.ts";

// Output contract of the Shipment Reader (Agent_architecture.md §6.4 / §7.2).
// The model proposes; code validates (schema + grounding) before anything is used.

export const readStatusSchema = z.enum(["clear", "partially_legible", "not_found", "illegible"]);

export const extractedFieldSchema = z.object({
  value: z.string().nullable(),
  raw_text: z.string().nullable(),
  evidence_text: z.string().nullable(),
  read_status: readStatusSchema,
  from_earlier_message: z.boolean().optional().default(false),
  deferred_to_attachment: z.boolean().optional().default(false),
  page: z.number().int().nullable().optional(),
});
export type ExtractedField = z.infer<typeof extractedFieldSchema>;

const fieldsShape = Object.fromEntries(
  FIELD_NAMES.map((n) => [n, extractedFieldSchema.optional()]),
) as Record<(typeof FIELD_NAMES)[number], z.ZodOptional<typeof extractedFieldSchema>>;
export const extractedFieldsSchema = z.object(fieldsShape);
export type ExtractedFields = z.infer<typeof extractedFieldsSchema>;

export const mentionSchema = z.object({ text: z.string(), is_negated: z.boolean().optional().default(false) });

export const emailExtractionSchema = z.object({
  is_booking_request: z.boolean(),
  non_booking_type: z.string().nullable().optional().default(null),
  sender_entity: z.string().nullable().optional().default(null),
  thread_note: z.string().nullable().optional().default(null),
  hazard_mentions: z.array(mentionSchema).optional().default([]),
  urgency_mentions: z.array(z.string()).optional().default([]),
  requests: z
    .array(z.object({ label: z.string().optional().default(""), fields: extractedFieldsSchema }))
    .optional()
    .default([]),
});
export type EmailExtraction = z.infer<typeof emailExtractionSchema>;

export const attachmentExtractionSchema = z.object({
  document_type: z.string(),
  transcript: z.string(),
  hazard_mentions: z.array(mentionSchema).optional().default([]),
  fields: extractedFieldsSchema,
  unreadable_regions: z.array(z.string()).optional().default([]),
});
export type AttachmentExtraction = z.infer<typeof attachmentExtractionSchema>;

/** Recorded fixture format: one file per email in evals/fixtures/. */
export const recordedEmailSchema = z.object({
  meta: z.object({ model: z.string(), promptVersion: z.string(), recordedAt: z.string(), mode: z.string() }),
  email: emailExtractionSchema,
  attachments: z.record(z.string(), attachmentExtractionSchema).optional().default({}),
});
export type RecordedEmail = z.infer<typeof recordedEmailSchema>;

/** Review API action payload. */
export const actionSchema = z.object({
  action: z.enum([
    "approve",
    "correct",
    "confirmFields",
    "requestInfo",
    "escalate",
    "reject",
    "pieterRelease",
    "approveResubmit",
    "markConfirmed",
    "recheck",
    "closeNotBooking",
  ]),
  user: z.string().min(1),
  role: z.enum(["dispatcher", "pieter"]),
  reason: z.string().optional(),
  payload: z
    .object({
      field: z.string().optional(),
      value: z.string().optional(),
      bookingId: z.string().optional(),
      accountId: z.string().optional(),
    })
    .optional(),
});
export type ActionInput = z.infer<typeof actionSchema>;
