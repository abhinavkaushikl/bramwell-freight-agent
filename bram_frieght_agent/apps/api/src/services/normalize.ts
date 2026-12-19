// Deterministic normalisation. Never guesses: returns null when a value can't be parsed.

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** ISO (2026-12-15) or "15 Dec 2026" / "Dec 15, 2026". Relative words ("tomorrow") are not resolved here. */
export function normalizeDate(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = input.trim();
  const iso = s.match(/\d{4}-\d{2}-\d{2}/);
  if (iso && isIsoDate(iso[0])) return iso[0];
  const dmy = s.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{4})\b/);
  if (dmy) return build(Number(dmy[3]), MONTHS[dmy[2]!.toLowerCase().slice(0, 3)], Number(dmy[1]));
  const mdy = s.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (mdy) return build(Number(mdy[3]), MONTHS[mdy[1]!.toLowerCase().slice(0, 3)], Number(mdy[2]));
  return null;
}
function build(y: number, m: number | undefined, d: number): string | null {
  if (!m) return null;
  const out = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isIsoDate(out) ? out : null;
}

export function weekday(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
}

/** "8,400 kg" → 8400, "25.4 t" → 25400, "4.620 kg" (EU thousands) → 4620. Returns null if no unit/number. */
export function parseWeightKg(input: string | null | undefined): number | null {
  if (!input) return null;
  const s = input.toLowerCase().replace(/\u00a0/g, " ");
  const m = s.match(/(\d{1,3}(?:[.,\s]\d{3})+|\d+(?:[.,]\d+)?)\s*(kg|kilograms?|t|tonnes?|tons?)\b/);
  if (!m) {
    const bare = s.match(/^\s*(\d+(?:[.,]\d+)?)\s*$/);
    return bare ? Number(bare[1]!.replace(",", ".")) : null; // already-normalised kg value
  }
  const unit = m[2]!;
  let numStr = m[1]!;
  if (/^\d{1,3}([.,\s]\d{3})+$/.test(numStr)) numStr = numStr.replace(/[.,\s]/g, "");
  else numStr = numStr.replace(",", ".");
  const n = Number(numStr);
  if (!Number.isFinite(n)) return null;
  return unit.startsWith("t") ? Math.round(n * 1000) : n;
}

export function parsePallets(input: string | null | undefined): number | null {
  if (!input) return null;
  const m = input.match(/\d+/);
  return m ? Number(m[0]) : null;
}

const COUNTRY_TOKENS = new Set(["nl", "de", "be", "fr", "se", "dk", "fi"]);

/** Address normalisation for duplicate checks only (display keeps the original). */
export function normalizeAddress(input: string | null | undefined): string {
  if (!input) return "";
  let s = input.toLowerCase().normalize("NFKC");
  s = s.replace(/ß/g, "ss");
  s = s.replace(/([a-z]*)str\.?(?=[\s\d,]|$)/g, "$1strasse");
  s = s.replace(/[.,;]/g, " ").replace(/\s+/g, " ").trim();
  const parts = s.split(" ");
  if (parts.length > 1 && COUNTRY_TOKENS.has(parts[parts.length - 1]!)) parts.pop();
  return parts.join(" ");
}

export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .replace(/^[\s>]+/gm, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function emailDomain(email: string): string {
  return (email.split("@")[1] ?? "").toLowerCase().trim();
}

export function normalizeEntity(name: string | null | undefined): string {
  return (name ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
