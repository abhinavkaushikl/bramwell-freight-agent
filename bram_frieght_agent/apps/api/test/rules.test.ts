import { describe, expect, it } from "vitest";
import type { AccountMatch, ConsolidatedField, FieldName } from "@bf/shared";
import { evaluateRules, scanDangerousGoods } from "../src/services/rulesEngine.ts";

const active: AccountMatch = { accountId: "ACC-TEST", companyName: "Test Co", status: "active", confidence: "high", evidence: [] };
function f(name: FieldName, value: string | null, raw = value): ConsolidatedField {
  return { name, value, status: value == null ? "missing" : "single_source", needsCheck: false, checkReasons: [], confirmedBy: null,
    candidates: value == null ? [] : [{ value, rawText: raw, evidenceText: raw, readStatus: "clear", grounded: true, source: { kind: "email_body", file: null, page: null, fromEarlierMessage: false } }] };
}
function complete(over: Partial<Record<FieldName, string | null>> = {}, raws: Partial<Record<FieldName, string>> = {}): ConsolidatedField[] {
  const base: Record<string, string | null> = { pickup_address: "A 1, X", pickup_date: "2026-12-16", delivery_address: "B 2, Y", delivery_date: "2026-12-17",
    cargo_description: "water", pallets: "10", gross_weight: "8000", ...over };
  return Object.entries(base).map(([k, v]) => f(k as FieldName, v, raws[k as FieldName] ?? (k === "gross_weight" ? `${v} kg gross` : v)));
}
const run = (fields: ConsolidatedField[], account = active, extra: Partial<Parameters<typeof evaluateRules>[0]> = {}) =>
  evaluateRules({ fields, account, dgTexts: [], llmHazardMentions: [], grossWeightPolicy: "lenient_with_warning", dgNegativeMentions: "escalate", batchDate: "2026-12-14", pieterReleased: false, ...extra });

describe("SOP §4 weight boundary", () => {
  it("24,000 kg passes", () => {
    const r = run(complete({ gross_weight: "24000" }));
    expect(r.escalate).toBe(false);
    expect(r.checks.find((c) => c.id === "SOP-4")?.status).toBe("pass");
  });
  it("24,001 kg escalates to Pieter", () => {
    const r = run(complete({ gross_weight: "24001" }));
    expect(r.escalate).toBe(true);
    expect(r.checks.find((c) => c.id === "SOP-4")?.reason).toContain("u_204");
  });
});

describe("SOP §2 required fields and dates", () => {
  it("lists every missing field and never passes", () => {
    const r = run(complete({ delivery_address: null, delivery_date: null }));
    expect(r.missing).toEqual(["delivery_address", "delivery_date"]);
    expect(r.checks.find((c) => c.id === "SOP-2")?.status).toBe("fail");
  });
  it("delivery before pickup is unclear (ask the customer)", () => {
    const r = run(complete({ pickup_date: "2026-12-18", delivery_date: "2026-12-17" }));
    expect(r.unclear.length).toBe(1);
    expect(r.checks.find((c) => c.id === "SOP-2-DATES")?.status).toBe("needs_clarification");
  });
  it("same-day delivery is allowed", () => {
    expect(run(complete({ delivery_date: "2026-12-16" })).unclear).toEqual([]);
  });
});

describe("SOP §1 account status", () => {
  it.each(["credit_hold", "inactive"])("%s escalates", (status) => {
    const r = run(complete(), { ...active, status });
    expect(r.escalate).toBe(true);
  });
  it("unclear account is not escalated but needs clarification", () => {
    const r = run(complete(), { accountId: null, companyName: null, status: null, confidence: "unclear", evidence: [] });
    expect(r.escalate).toBe(false);
    expect(r.checks.find((c) => c.id === "SOP-1")?.status).toBe("needs_clarification");
  });
});

describe("SOP §5 dangerous goods", () => {
  it("finds UN codes, ADR and lithium", () => {
    const hits = scanDangerousGoods(["24 pallets (lithium-ion, UN 3481)", "ADR class 3"]);
    expect(hits.map((h) => h.label)).toEqual(expect.arrayContaining(["UN hazard code", "lithium batteries", "ADR"]));
  });
  it("does not trip on ordinary words", () => {
    expect(scanDangerousGoods(["Cargo unchanged", "Uniform pallets, address in Unna 1234"])).toEqual([]);
  });
  it("collects ALL failures (weight + DG + account)", () => {
    const r = run(complete({ gross_weight: "25400" }), { ...active, status: "credit_hold" }, { dgTexts: ["lithium batteries"] });
    expect(r.checks.filter((c) => c.escalate).map((c) => c.id)).toEqual(["SOP-1", "SOP-4", "SOP-5"]);
  });
  it("negated mention escalates under the interim conservative policy, not when ignored", () => {
    expect(run(complete(), active, { dgTexts: ["non-ADR goods"] }).escalate).toBe(true);
    expect(run(complete(), active, { dgTexts: ["non-ADR goods"], dgNegativeMentions: "ignore" }).escalate).toBe(false);
  });
});

describe("OD-07 gross wording policy", () => {
  it("lenient: warning only; strict: needs clarification", () => {
    const fields = complete({}, { gross_weight: "9,800 kg" });
    expect(run(fields).unclear).toEqual([]);
    expect(run(fields, active, { grossWeightPolicy: "strict" }).unclear.length).toBe(1);
  });
});
