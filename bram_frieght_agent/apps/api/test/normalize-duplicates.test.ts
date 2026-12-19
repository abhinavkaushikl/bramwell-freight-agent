import { describe, expect, it } from "vitest";
import { normalizeAddress, normalizeDate, parseWeightKg } from "../src/services/normalize.ts";
import { classifyDuplicate, type ShipmentKey } from "../src/services/duplicateService.ts";
import { isGrounded } from "../src/ai/guardrails/grounding.ts";

describe("normalisation", () => {
  it("dates", () => {
    expect(normalizeDate("15 Dec 2026")).toBe("2026-12-15");
    expect(normalizeDate("Wednesday 2026-12-16")).toBe("2026-12-16");
    expect(normalizeDate("tomorrow")).toBeNull();
    expect(normalizeDate("2026-02-30")).toBeNull();
  });
  it("weights", () => {
    expect(parseWeightKg("25.4 t gross")).toBe(25400);
    expect(parseWeightKg("8,400 kg")).toBe(8400);
    expect(parseWeightKg("about a truckload")).toBeNull();
  });
  it("addresses: abbreviation + optional country", () => {
    expect(normalizeAddress("Gewerbestr. 19, 40235 Düsseldorf")).toBe(normalizeAddress("Gewerbestrasse 19, 40235 Düsseldorf, DE"));
  });
  it("grounding rejects values not in the source", () => {
    expect(isGrounded("8,400 kg gross", "Cargo: 12 pallets, 8,400 kg gross.")).toBe(true);
    expect(isGrounded("9,400 kg gross", "Cargo: 12 pallets, 8,400 kg gross.")).toBe(false);
    expect(isGrounded(null, "anything")).toBe(false);
  });
});

describe("duplicates (SOP §6)", () => {
  const base: ShipmentKey = { accountId: "A", pickupDate: "2026-12-15", pickupAddress: "Main St 1, X, NL", deliveryAddress: "Gewerbestrasse 19, Y, DE", deliveryDate: "2026-12-16", pallets: 15, grossKg: 10500 };
  it("exact match despite abbreviation", () => {
    const r = classifyDuplicate({ ...base, deliveryAddress: "Gewerbestr. 19, Y" }, [{ ref: "RG-1", source: "routegrid", key: base }]);
    expect(r.classification).toBe("exact");
  });
  it("same account + pickup address on another date is NOT a duplicate", () => {
    const r = classifyDuplicate({ ...base, pickupDate: "2026-12-16", deliveryDate: "2026-12-17", deliveryAddress: "Other 1, Z", pallets: 12, grossKg: 8400 }, [{ ref: "RG-1", source: "routegrid", key: base }]);
    expect(r.classification).toBe("none");
  });
  it("same day + same destination but different load is a POSSIBLE duplicate", () => {
    expect(classifyDuplicate({ ...base, pallets: 14 }, [{ ref: "RG-1", source: "routegrid", key: base }]).classification).toBe("possible");
  });
  it("in-batch identical request from another email is only possible (human decides)", () => {
    expect(classifyDuplicate(base, [{ ref: "b:email-x#1", source: "batch", key: base }]).classification).toBe("possible");
  });
});
