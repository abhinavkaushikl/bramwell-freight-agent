import type { DuplicateResult } from "@bf/shared";
import { normalizeAddress } from "./normalize.ts";

// SOP §6 + FR-041–045. Classifies exact / possible / none with the matched fields as evidence.

export interface ShipmentKey {
  accountId: string;
  pickupDate: string;
  pickupAddress: string;
  deliveryAddress: string;
  deliveryDate: string;
  pallets: number;
  grossKg: number;
}

export function fingerprint(k: ShipmentKey): string {
  return [k.accountId, k.pickupDate, normalizeAddress(k.pickupAddress), normalizeAddress(k.deliveryAddress), k.deliveryDate, k.pallets, k.grossKg].join("|");
}

export interface Comparable { ref: string; source: "routegrid" | "ledger" | "batch"; key: ShipmentKey }

function compare(a: ShipmentKey, b: ShipmentKey): { exact: boolean; possible: boolean; matched: string[] } {
  const matched: string[] = [];
  if (a.accountId !== b.accountId) return { exact: false, possible: false, matched };
  matched.push("account");
  const same = {
    pickupDate: a.pickupDate === b.pickupDate,
    pickupAddress: normalizeAddress(a.pickupAddress) === normalizeAddress(b.pickupAddress),
    deliveryAddress: normalizeAddress(a.deliveryAddress) === normalizeAddress(b.deliveryAddress),
    deliveryDate: a.deliveryDate === b.deliveryDate,
    pallets: a.pallets === b.pallets,
    grossKg: a.grossKg === b.grossKg,
  };
  for (const [k, v] of Object.entries(same)) if (v) matched.push(k);
  const exact = Object.values(same).every(Boolean);
  // Same account + pickup address alone is NOT a duplicate (FR-044).
  const possible = !exact && same.pickupDate && (same.deliveryAddress || (same.pallets && same.grossKg));
  return { exact, possible, matched };
}

export function classifyDuplicate(key: ShipmentKey, others: Comparable[]): DuplicateResult {
  const candidates: DuplicateResult["candidates"] = [];
  let classification: DuplicateResult["classification"] = "none";
  for (const o of others) {
    const r = compare(key, o.key);
    if (r.exact && o.source !== "batch") {
      classification = "exact";
      candidates.push({ ref: o.ref, source: o.source, matchedFields: r.matched });
    } else if (r.exact || r.possible) {
      if (classification === "none") classification = "possible";
      candidates.push({ ref: o.ref, source: o.source, matchedFields: r.matched });
    }
  }
  return { classification, candidates };
}
