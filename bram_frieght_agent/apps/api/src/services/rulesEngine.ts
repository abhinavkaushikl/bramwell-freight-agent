import type { AccountMatch, CheckResult, ConsolidatedField, FieldName } from "@bf/shared";
import { field, fieldValue } from "./reconciler.ts";
import { isIsoDate, weekday } from "./normalize.ts";

// Dispatch SOP rev. 4 as deterministic rules. All failures are collected (FR-032).

export const MAX_GROSS_KG = 24_000; // SOP §4: "up to 24,000 kg"
export const ESCALATION_USER = "u_204"; // Pieter Vermeer (routegrid-api.md, Staff Users)

export const REQUIRED_FIELDS: FieldName[] = [
  "pickup_address",
  "pickup_date",
  "delivery_address",
  "delivery_date",
  "cargo_description",
  "pallets",
  "gross_weight",
]; // + customer account (SOP §2), checked via the account match

const FIELD_LABEL: Record<string, string> = {
  pickup_address: "pickup address",
  pickup_date: "pickup date",
  delivery_address: "delivery address",
  delivery_date: "delivery date",
  cargo_description: "cargo description",
  pallets: "pallet count",
  gross_weight: "gross weight (kg)",
};
export const fieldLabel = (n: string) => FIELD_LABEL[n] ?? n.replace(/_/g, " ");

/** SOP §5 keyword scan: dangerous goods, ADR, a UN hazard code, lithium batteries. */
const DG_PATTERNS: Array<{ re: RegExp; label: string }> = [
  { re: /dangerous\s+goods/i, label: "dangerous goods" },
  { re: /\bADR\b/, label: "ADR" },
  { re: /\bUN\s?-?\d{4}\b/i, label: "UN hazard code" },
  { re: /lithium|li-ion|li-po\b/i, label: "lithium batteries" },
  { re: /\bhazmat\b/i, label: "hazardous materials" },
];
const NEGATION = /\b(no|non|not|without|free of)[\s-]+(?:\w+[\s-]+){0,2}$/i;

export interface DgFinding { label: string; snippet: string; negated: boolean }

export function scanDangerousGoods(texts: string[]): DgFinding[] {
  const out: DgFinding[] = [];
  for (const t of texts) {
    for (const p of DG_PATTERNS) {
      const re = new RegExp(p.re.source, p.re.flags.includes("g") ? p.re.flags : p.re.flags + "g");
      for (const m of t.matchAll(re)) {
        const start = Math.max(0, (m.index ?? 0) - 30);
        const before = t.slice(start, m.index ?? 0);
        const snippet = t.slice(start, (m.index ?? 0) + m[0].length + 30).replace(/\s+/g, " ").trim();
        out.push({ label: p.label, snippet, negated: NEGATION.test(before) });
      }
    }
  }
  return out;
}

export interface RulesInput {
  fields: ConsolidatedField[];
  account: AccountMatch;
  dgTexts: string[]; // email body + attachment transcripts
  llmHazardMentions: Array<{ text: string; is_negated: boolean }>;
  grossWeightPolicy: "lenient_with_warning" | "strict";
  dgNegativeMentions: "escalate" | "ignore";
  batchDate: string;
  pieterReleased: boolean;
}

export interface RulesOutput {
  checks: CheckResult[];
  escalate: boolean;
  missing: FieldName[];
  unclear: Array<{ field: FieldName | "account"; reason: string }>;
  conflicts: FieldName[];
}

export function evaluateRules(input: RulesInput): RulesOutput {
  const checks: CheckResult[] = [];
  const missing: FieldName[] = [];
  const unclear: RulesOutput["unclear"] = [];
  const conflicts: FieldName[] = [];
  const f = input.fields;

  // §1 Account eligibility
  const acc = input.account;
  if (acc.accountId && acc.status && acc.status !== "active") {
    checks.push({ id: "SOP-1", label: "Account is active", status: "fail", escalate: true,
      reason: `Account status is "${acc.status}". Do not book – escalate to Pieter (${ESCALATION_USER}).` });
  } else if (!acc.accountId || acc.confidence === "unclear") {
    checks.push({ id: "SOP-1", label: "Account is active", status: "needs_clarification",
      reason: "The customer account could not be identified with confidence." });
  } else if (acc.confidence === "medium") {
    checks.push({ id: "SOP-1", label: "Account is active", status: "needs_clarification",
      reason: "Account looks active but the match is only medium confidence – confirm the account." });
  } else {
    checks.push({ id: "SOP-1", label: "Account is active", status: "pass", reason: "Matched account is active." });
  }

  // §2 / §3 Required fields present and clear
  for (const name of REQUIRED_FIELDS) {
    const cf = field(f, name);
    if (!cf || cf.status === "missing") missing.push(name);
    else if (cf.status === "conflict") conflicts.push(name);
  }
  if (missing.length > 0) {
    checks.push({ id: "SOP-2", label: "All required details present", status: "fail",
      reason: `Missing: ${missing.map(fieldLabel).join(", ")}. Do not guess – ask the customer (SOP §3).` });
  } else if (conflicts.length > 0) {
    checks.push({ id: "SOP-2", label: "All required details present", status: "needs_clarification",
      reason: `Sources disagree on: ${conflicts.map(fieldLabel).join(", ")}.` });
  } else {
    checks.push({ id: "SOP-2", label: "All required details present", status: "pass", reason: "All required details found." });
  }

  // §2 Dates
  const pd = fieldValue(f, "pickup_date");
  const dd = fieldValue(f, "delivery_date");
  if (pd && dd) {
    if (!isIsoDate(pd) || !isIsoDate(dd)) {
      unclear.push({ field: "pickup_date", reason: "Dates could not be read as calendar dates" });
      checks.push({ id: "SOP-2-DATES", label: "Dates valid, delivery on/after pickup", status: "needs_clarification", reason: "Dates could not be read as calendar dates." });
    } else if (dd < pd) {
      unclear.push({ field: "delivery_date", reason: `Delivery ${dd} is before pickup ${pd}` });
      checks.push({ id: "SOP-2-DATES", label: "Dates valid, delivery on/after pickup", status: "needs_clarification",
        reason: `Delivery date ${dd} is before pickup date ${pd} – treat as unclear and ask the customer.` });
    } else {
      checks.push({ id: "SOP-2-DATES", label: "Dates valid, delivery on/after pickup", status: "pass", reason: `Pickup ${pd} (${weekday(pd)}), delivery ${dd} (${weekday(dd)}).` });
      const notes: string[] = [];
      if (pd < input.batchDate) notes.push(`pickup ${pd} is before the inbox date ${input.batchDate}`);
      for (const [label, d] of [["Pickup", pd], ["Delivery", dd]] as const) {
        const wd = weekday(d);
        if (wd === "Saturday" || wd === "Sunday") notes.push(`${label} falls on a ${wd} (OD-11)`);
      }
      if (notes.length) checks.push({ id: "DATE-NOTE", label: "Date warnings", status: "warning", reason: notes.join("; ") + "." });
    }
  }

  // §3 Gross weight wording (OD-07 – interim policy)
  const gw = field(f, "gross_weight");
  if (gw?.value) {
    const raws = gw.candidates.filter((c) => c.value != null).map((c) => c.rawText ?? "");
    const saysGross = raws.some((r) => /gross|brutto|bruto/i.test(r));
    if (!saysGross) {
      if (input.grossWeightPolicy === "strict") {
        unclear.push({ field: "gross_weight", reason: "Weight is not stated as gross" });
        checks.push({ id: "SOP-3-GROSS", label: "Weight stated as gross", status: "needs_clarification", reason: `Weight "${raws.join(" / ")}" is not stated as gross.` });
      } else {
        checks.push({ id: "SOP-3-GROSS", label: "Weight stated as gross", status: "warning",
          reason: `Weight "${raws.join(" / ")}" is not labelled gross – accepted under the interim lenient policy (OD-07, pending Pieter).` });
      }
    }
  }

  // §4 Weight limit
  const kg = gw?.value ? Number(gw.value) : null;
  if (kg != null && Number.isFinite(kg)) {
    if (kg > MAX_GROSS_KG) {
      checks.push({ id: "SOP-4", label: "Gross weight ≤ 24,000 kg", status: "fail", escalate: true,
        reason: `${kg.toLocaleString("en-GB")} kg exceeds the 24,000 kg single-truck limit – escalate to Pieter (${ESCALATION_USER}).` });
    } else {
      checks.push({ id: "SOP-4", label: "Gross weight ≤ 24,000 kg", status: "pass", reason: `${kg.toLocaleString("en-GB")} kg.` });
    }
  }

  // §5 Dangerous goods (deterministic scan OR non-negated model mention)
  const scan = scanDangerousGoods([...input.dgTexts, ...input.llmHazardMentions.map((m) => m.text)]);
  const positive = scan.filter((s) => !s.negated);
  const negatedOnly = scan.filter((s) => s.negated);
  const llmPositive = input.llmHazardMentions.filter((m) => !m.is_negated);
  if (positive.length > 0 || llmPositive.length > 0) {
    const labels = [...new Set(positive.map((p) => p.label))];
    const what = [...labels, ...llmPositive.map((m) => `"${m.text}"`)].slice(0, 4).join(", ");
    checks.push({ id: "SOP-5", label: "No dangerous goods / ADR / UN / lithium", status: "fail", escalate: true,
      reason: `Mentions ${what}. Must not be booked automatically – escalate to Pieter (${ESCALATION_USER}).` });
  } else if (negatedOnly.length > 0 && input.dgNegativeMentions === "escalate") {
    checks.push({ id: "SOP-5", label: "No dangerous goods / ADR / UN / lithium", status: "fail", escalate: true,
      reason: `Negated hazard wording ("${negatedOnly[0]!.snippet}") – escalated under the interim conservative policy (OD-09).` });
  } else {
    checks.push({ id: "SOP-5", label: "No dangerous goods / ADR / UN / lithium", status: "pass", reason: "No hazard terms found in email or attachments." });
  }

  if (input.pieterReleased) {
    for (const c of checks) {
      if (c.escalate) { c.status = "warning"; c.escalate = false; c.reason = `Released by Pieter: ${c.reason}`; }
    }
  }

  return { checks, escalate: checks.some((c) => c.escalate), missing, unclear, conflicts };
}
