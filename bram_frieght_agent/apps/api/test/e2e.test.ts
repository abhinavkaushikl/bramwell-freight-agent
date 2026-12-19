import { describe, expect, it } from "vitest";
import { testApp, byEmail, D, P } from "./helpers.ts";

// E-14: the Monday inbox end to end (recorded Shipment Reader output, FakeRouteGrid). Expected per PRD AC-001–009.
describe("Monday inbox (9 emails, 10 requests)", () => {
  it("reaches the expected outcome for every request", async () => {
    const app = testApp();
    const s = await app.orchestrator.runBatch();
    expect(s.processed).toBe(9);
    expect(s.requests).toBe(10);
    const st = (id: string) => byEmail(app, id).map((r) => r.state);
    expect(st("email-01")).toEqual(["AWAITING_APPROVAL"]);
    expect(st("email-02")).toEqual(["AWAITING_APPROVAL", "AWAITING_APPROVAL"]); // two separate trucks, not duplicates
    expect(st("email-03")).toEqual(["DISPATCHER_REVIEW"]); // PO carried over from an older message
    expect(st("email-04")).toEqual(["NEEDS_INFORMATION"]);
    expect(st("email-05")).toEqual(["NOT_A_BOOKING"]);
    expect(st("email-06")).toEqual(["ESCALATED"]);
    expect(st("email-07")).toEqual(["ESCALATED"]);
    expect(st("email-08")).toEqual(["ALREADY_BOOKED"]);
    expect(st("email-09")).toEqual(["DISPATCHER_REVIEW"]); // values read from the slip must be checked
    expect(app.fake.postCount).toBe(0); // approval-first: nothing sent without a person
  });

  it("explains each outcome with evidence", async () => {
    const app = testApp();
    await app.orchestrator.runBatch();
    const [e03] = byEmail(app, "email-03");
    expect(e03!.reviewReasons).toContain("carried_over_value");
    expect(e03!.fields.find((f) => f.name === "delivery_date")?.value).toBe("2026-12-19"); // final thread version, not Lyon/17th
    const [e04] = byEmail(app, "email-04");
    expect(e04!.missing).toEqual(["delivery_address", "delivery_date"]);
    expect(e04!.questions.length).toBeGreaterThanOrEqual(2);
    const [e06] = byEmail(app, "email-06");
    expect(e06!.checks.filter((c) => c.escalate).map((c) => c.id)).toEqual(["SOP-4", "SOP-5"]); // both reasons shown
    const [e08] = byEmail(app, "email-08");
    expect(e08!.duplicate?.classification).toBe("exact");
    const [e09] = byEmail(app, "email-09");
    const gross = e09!.fields.find((f) => f.name === "gross_weight")!;
    expect(gross.value).toBe("4620"); // gross, never net (4,345) or tare (275)
    expect(gross.candidates[0]!.source).toMatchObject({ kind: "attachment", file: "slip-4821.png", page: 1 });
    expect(e09!.notesPreview).toContain("tarpaulin");
    const [e01] = byEmail(app, "email-01");
    expect(e01!.notesPreview).toContain("Tail lift");
  });

  it("approve → confirmed with a RouteGrid booking ID; re-running the inbox books nothing again", async () => {
    const app = testApp();
    await app.orchestrator.runBatch();
    const [e01] = byEmail(app, "email-01");
    const done = await app.orchestrator.act(e01!.id, { action: "approve", ...D });
    expect(done.state).toBe("CONFIRMED");
    expect(done.routegrid.bookingId).toMatch(/^RG-BK-2026-\d{4}$/);
    expect(app.fake.postCount).toBe(1);

    const again = await app.orchestrator.runBatch();
    expect(again.processed).toBe(0); // same content → skipped
    const forced = await app.orchestrator.runBatch({ force: true }); // even if forced, the ledger blocks a second truck
    const reread = app.store.requests().filter((r) => r.batchId === forced.batchId && r.emailId === "email-01");
    expect(reread[0]!.state).toBe("ALREADY_BOOKED");
    expect(app.fake.postCount).toBe(1);
  });

  it("dispatcher confirms slip values, then approves (email 09)", async () => {
    const app = testApp();
    await app.orchestrator.runBatch();
    const [e09] = byEmail(app, "email-09");
    const confirmed = await app.orchestrator.act(e09!.id, { action: "confirmFields", ...D });
    expect(confirmed.state).toBe("AWAITING_APPROVAL");
  });

  it("escalations cannot be approved by a dispatcher; Pieter's release still needs approval", async () => {
    const app = testApp();
    await app.orchestrator.runBatch();
    const [e07] = byEmail(app, "email-07");
    await expect(app.orchestrator.act(e07!.id, { action: "approve", ...D })).rejects.toThrow();
    await expect(app.orchestrator.act(e07!.id, { action: "pieterRelease", ...D })).rejects.toThrow();
    const released = await app.orchestrator.act(e07!.id, { action: "pieterRelease", ...P, reason: "credit cleared" });
    expect(released.state).toBe("AWAITING_APPROVAL");
    expect(app.fake.postCount).toBe(0);
  });

  it("correcting the missing details of email 04 re-runs every check", async () => {
    const app = testApp();
    await app.orchestrator.runBatch();
    const [e04] = byEmail(app, "email-04");
    await app.orchestrator.act(e04!.id, { action: "correct", ...D, payload: { field: "delivery_address", value: "Baustelle 1, 20457 Hamburg, DE" } });
    const after = await app.orchestrator.act(e04!.id, { action: "correct", ...D, payload: { field: "delivery_date", value: "2026-12-18" } });
    expect(after.missing).toEqual([]);
    expect(after.state).toBe("AWAITING_APPROVAL");
    const ev = app.store.events({ requestId: e04!.id, emailId: "email-04" });
    expect(ev.some((e) => e.type === "human.correct" && e.actor.includes("test-dispatcher"))).toBe(true);
  });
});
