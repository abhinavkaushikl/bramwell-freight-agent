import fs from "node:fs";
import path from "node:path";

// Snapshot loaders. accounts.csv rows are loaded at runtime only; never log or print them.

export interface Account {
  account_id: string;
  company_name: string;
  city: string;
  country: string;
  status: string; // active | credit_hold | inactive
  contact_email: string;
}

export interface RgBooking {
  booking_id: string;
  account_id: string;
  status: string;
  pickup: { address: string; date: string; time_window?: string };
  delivery: { address: string; date: string };
  cargo: { description: string; pallets: number; weight_kg: number };
  notes: string;
}

const ACCOUNT_HEADER = ["account_id", "company_name", "city", "country", "status", "contact_email"];

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

export function loadAccounts(dataDir: string): Account[] {
  const text = fs.readFileSync(path.join(dataDir, "accounts.csv"), "utf8");
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const header = parseCsvLine(lines[0] ?? "");
  if (header.join(",") !== ACCOUNT_HEADER.join(",")) {
    throw new Error(`accounts.csv header mismatch (expected ${ACCOUNT_HEADER.join(",")})`);
  }
  return lines.slice(1).map((l) => {
    const c = parseCsvLine(l);
    return {
      account_id: c[0] ?? "",
      company_name: c[1] ?? "",
      city: c[2] ?? "",
      country: c[3] ?? "",
      status: c[4] ?? "",
      contact_email: (c[5] ?? "").toLowerCase(),
    };
  });
}

export function loadExistingBookings(dataDir: string): RgBooking[] {
  const raw = JSON.parse(fs.readFileSync(path.join(dataDir, "existing-bookings.json"), "utf8")) as RgBooking[];
  return raw.map((b) => ({
    booking_id: b.booking_id,
    account_id: b.account_id,
    status: b.status,
    pickup: b.pickup,
    delivery: b.delivery,
    cargo: b.cargo,
    notes: b.notes ?? "",
  }));
}
