import type { ConsolidatedField, ExtractedFields, FieldCandidate, FieldName, AttachmentExtraction } from "@bf/shared";
import { FIELD_NAMES } from "@bf/shared";
import { isGrounded } from "../ai/guardrails/grounding.ts";
import { normalizeAddress, normalizeDate, normalizeText, parsePallets, parseWeightKg } from "./normalize.ts";

const DATE_FIELDS: FieldName[] = ["pickup_date", "delivery_date"];
const WEIGHT_FIELDS: FieldName[] = ["gross_weight", "net_weight", "tare_weight"];
const ADDRESS_FIELDS: FieldName[] = ["pickup_address", "delivery_address"];

export interface Correction { value: string; user: string }

export interface ReconcileInput {
  bodyText: string;
  bodyFields: ExtractedFields | null; // null when the email body holds no request for this field set
  attachments: Array<{ name: string; extraction: AttachmentExtraction }>;
  corrections: Partial<Record<FieldName, Correction>>;
  confirmations: Partial<Record<FieldName, string>>;
}

/** Normalise one field value by type. Returns null when it cannot be parsed (never guesses). */
export function normalizeFieldValue(name: FieldName, value: string | null, raw: string | null): string | null {
  // Only an extracted value counts; raw wording alone (e.g. "our Hamburg project site") is never promoted to a value.
  const v = value;
  if (v == null || v.trim() === "") return null;
  if (DATE_FIELDS.includes(name)) return normalizeDate(v) ?? normalizeDate(raw);
  if (WEIGHT_FIELDS.includes(name)) {
    const kg = parseWeightKg(raw) ?? parseWeightKg(v);
    return kg == null ? null : String(kg);
  }
  if (name === "pallets") {
    const p = parsePallets(v);
    return p == null ? null : String(p);
  }
  return v.trim();
}

function sameValue(name: FieldName, a: string, b: string): boolean {
  if (ADDRESS_FIELDS.includes(name)) {
    const na = normalizeAddress(a);
    const nb = normalizeAddress(b);
    return na === nb || na.includes(nb) || nb.includes(na); // e.g. slip shows city only
  }
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (["cargo_description", "driver_notes", "handling_requirements"].includes(name)) {
    return na === nb || na.includes(nb) || nb.includes(na);
  }
  return na === nb;
}

/** Field-level reconciliation of email body vs every attachment. Conflicts are kept, never auto-resolved. */
export function reconcile(input: ReconcileInput): ConsolidatedField[] {
  return FIELD_NAMES.map((name) => {
    const candidates: FieldCandidate[] = [];
    const b = input.bodyFields?.[name];
    if (b && !b.deferred_to_attachment && (b.value != null || b.raw_text != null || b.read_status !== "not_found")) {
      const value = normalizeFieldValue(name, b.value, b.raw_text);
      candidates.push({
        value,
        rawText: b.raw_text,
        evidenceText: b.evidence_text,
        readStatus: b.read_status,
        grounded: value == null || isGrounded(b.evidence_text, input.bodyText),
        source: { kind: "email_body", file: null, page: null, fromEarlierMessage: Boolean(b.from_earlier_message) },
      });
    }
    for (const att of input.attachments) {
      const f = att.extraction.fields[name];
      if (!f || (f.value == null && f.raw_text == null && f.read_status === "not_found")) continue;
      const value = normalizeFieldValue(name, f.value, f.raw_text);
      candidates.push({
        value,
        rawText: f.raw_text,
        evidenceText: f.evidence_text,
        readStatus: f.read_status,
        grounded: value == null || isGrounded(f.evidence_text, att.extraction.transcript),
        source: { kind: "attachment", file: att.name, page: f.page ?? 1, fromEarlierMessage: false },
      });
    }

    const correction = input.corrections[name];
    if (correction) {
      candidates.push({
        value: normalizeFieldValue(name, correction.value, correction.value),
        rawText: correction.value,
        evidenceText: null,
        readStatus: "clear",
        grounded: true,
        source: { kind: "dispatcher", file: null, page: null, fromEarlierMessage: false },
      });
      return {
        name,
        value: normalizeFieldValue(name, correction.value, correction.value),
        status: "agree",
        candidates,
        needsCheck: false,
        checkReasons: [],
        confirmedBy: correction.user,
      } satisfies ConsolidatedField;
    }

    const usable = candidates.filter((c) => c.value != null && c.grounded && c.readStatus !== "illegible");
    const checkReasons: string[] = [];
    for (const c of candidates) {
      if (c.value != null && !c.grounded) checkReasons.push("A value was proposed but could not be found in its source – ignored");
      if (c.readStatus === "illegible" || c.readStatus === "partially_legible") checkReasons.push(`Hard to read in ${c.source.file ?? "email"}`);
    }

    let status: ConsolidatedField["status"];
    let value: string | null = null;
    if (usable.length === 0) status = "missing";
    else if (usable.length === 1) {
      status = "single_source";
      value = usable[0]!.value;
    } else {
      const first = usable[0]!.value!;
      const allSame = usable.every((c) => sameValue(name, c.value!, first));
      if (allSame) {
        status = "agree";
        // keep the most complete wording (longest) for display, e.g. full street address over city only
        value = usable.map((c) => c.value!).sort((x, y) => y.length - x.length)[0]!;
      } else {
        status = "conflict";
        value = null; // never choose between sources silently
        checkReasons.push("Email and attachment give different values");
      }
    }

    if (value != null) {
      if (usable.some((c) => c.source.kind === "attachment")) checkReasons.push("Read from an attachment by AI – check against the document");
      if (usable.some((c) => c.source.fromEarlierMessage)) checkReasons.push("Taken from an earlier message in the thread – confirm it still applies");
    }
    const confirmedBy = input.confirmations[name] ?? null;
    const needsCheck = status === "conflict" || (checkReasons.length > 0 && !confirmedBy);
    return { name, value, status, candidates, needsCheck, checkReasons, confirmedBy } satisfies ConsolidatedField;
  });
}

export function fieldValue(fields: ConsolidatedField[], name: FieldName): string | null {
  return fields.find((f) => f.name === name)?.value ?? null;
}
export function field(fields: ConsolidatedField[], name: FieldName): ConsolidatedField | undefined {
  return fields.find((f) => f.name === name);
}
