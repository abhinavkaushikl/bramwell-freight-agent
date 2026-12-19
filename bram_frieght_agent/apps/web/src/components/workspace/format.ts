import type { BookingRequest, ConsolidatedField } from "@bf/shared";

// Presentation helpers only: no business rules here.
export const fieldValue = (r: BookingRequest, name: string) => r.fields.find((f) => f.name === name)?.value ?? null;

/** "Westfalendamm 190, 44141 Dortmund, DE" → "Dortmund". Falls back to the raw text. */
export function city(addr: string | null): string | null {
  if (!addr) return null;
  const parts = addr.split(",").map((p) => p.trim()).filter(Boolean);
  const pick = parts.length >= 2 && /^[A-Z]{2}$/.test(parts[parts.length - 1]!) ? parts[parts.length - 2]! : parts[parts.length - 1]!;
  // drop postcode tokens ("44141", "211 24", "NL-3011"), keep the place name
  const name = pick.split(/\s+/).filter((t) => !/^[A-Z]{0,2}-?\d+[A-Z]{0,2}$/.test(t)).join(" ").trim();
  return name || pick;
}

export function routeLabel(r: BookingRequest): string {
  const a = city(fieldValue(r, "pickup_address")), b = city(fieldValue(r, "delivery_address"));
  if (!a && !b) return "Route not given";
  return `${a ?? "?"} → ${b ?? "?"}`;
}

export function loadLabel(r: BookingRequest): string | null {
  const p = fieldValue(r, "pallets"), w = fieldValue(r, "gross_weight"), c = fieldValue(r, "cargo_description");
  const bits = [p ? `${p} pallets` : null, w ? `${Number(w).toLocaleString()} kg` : null, c].filter(Boolean);
  return bits.length ? bits.join(" · ") : null;
}

/** Short human reference: "email-03" or "email-02 · 2/2". */
export const shortRef = (r: BookingRequest) => `${r.emailId}${r.totalInEmail > 1 ? ` · ${r.index}/${r.totalInEmail}` : ""}`;

export interface Flag { key: string; label: string; tone: "bad" | "warn" | "info" }
export function attentionFlags(r: BookingRequest): Flag[] {
  const f: Flag[] = [];
  if (r.hazardMentions.length) f.push({ key: "dg", label: "Dangerous goods", tone: "bad" });
  if (r.checks.some((c) => c.id === "SOP-4" && c.status === "fail")) f.push({ key: "weight", label: "Over 24 t", tone: "bad" });
  if (r.checks.some((c) => c.id === "SOP-1" && c.status === "fail")) f.push({ key: "acct", label: "Account status", tone: "bad" });
  const conflicts = r.fields.filter((x) => x.status === "conflict").length;
  if (conflicts) f.push({ key: "conf", label: `${conflicts} conflict${conflicts > 1 ? "s" : ""}`, tone: "warn" });
  const missing = r.fields.filter((x) => x.status === "missing" && REQUIRED.includes(x.name)).length;
  if (missing && r.isBooking) f.push({ key: "miss", label: `${missing} missing`, tone: "warn" });
  if (r.duplicate && r.duplicate.classification !== "none") f.push({ key: "dup", label: r.duplicate.classification === "exact" ? "Duplicate" : "Possible duplicate", tone: "info" });
  if (r.fields.some((x) => x.candidates.some((c) => c.source.kind === "attachment"))) f.push({ key: "att", label: "From attachment", tone: "info" });
  return f;
}

export const REQUIRED = ["pickup_address", "pickup_date", "delivery_address", "delivery_date", "cargo_description", "pallets", "gross_weight"];
export const fieldLabel = (f: ConsolidatedField | string) => (typeof f === "string" ? f : f.name).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

/** "orders@kestrel.nl" → initials-ish avatar letter and display name. */
export function sender(from: string) {
  const m = /^(.*?)\s*<(.+)>$/.exec(from);
  const name = m?.[1]?.replace(/"/g, "") || null;
  const email = m?.[2] ?? from;
  const domain = email.split("@")[1] ?? email;
  return { name, email, domain, initial: (name ?? domain).slice(0, 1).toUpperCase() };
}

export function fmtDateTime(s: string) {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString([], { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
