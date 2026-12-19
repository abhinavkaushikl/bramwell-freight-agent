import type { ConsolidatedField, FieldName } from "@bf/shared";
import { fieldValue } from "./reconciler.ts";
import { fieldLabel } from "./rulesEngine.ts";

/** SOP §7: driver notes, handling requirements and any customer PO number go into `notes`. */
export function buildNotes(fields: ConsolidatedField[], requestRef?: string): string {
  const parts: string[] = [];
  const driver = fieldValue(fields, "driver_notes");
  const handling = fieldValue(fields, "handling_requirements");
  const po = fieldValue(fields, "po_number");
  if (driver) parts.push(`Driver: ${driver}`);
  if (handling && handling !== driver) parts.push(`Handling: ${handling}`);
  if (po) parts.push(`PO: ${po}`);
  if (requestRef) parts.push(`[${requestRef}]`); // AD-12, off by default
  return parts.join(" | ");
}

/** Customer questions from templates (deterministic; AD-13). */
export function draftQuestions(missing: FieldName[], unclear: Array<{ field: string; reason: string }>, conflicts: FieldName[]): string[] {
  const q: string[] = [];
  const templates: Partial<Record<FieldName, string>> = {
    pickup_address: "What is the full pickup address (street, postcode, city, country)?",
    pickup_date: "On which date (YYYY-MM-DD) and in which time window should we collect?",
    delivery_address: "What is the full delivery address (street, postcode, city, country)?",
    delivery_date: "On which date (and time window, if any) can the delivery site receive the goods?",
    cargo_description: "What goods are we moving (short cargo description)?",
    pallets: "How many pallets are there?",
    gross_weight: "What is the total gross weight in kg (goods + packaging + pallets)?",
  };
  for (const m of missing) q.push(templates[m] ?? `Please confirm the ${fieldLabel(m)}.`);
  for (const u of unclear) q.push(`Please clarify: ${u.reason}.`);
  for (const c of conflicts) q.push(`Your email and attachment show different ${fieldLabel(c)} values – which one is correct?`);
  return q;
}
