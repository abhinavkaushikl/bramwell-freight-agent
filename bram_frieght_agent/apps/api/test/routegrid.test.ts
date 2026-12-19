import { describe, expect, it } from "vitest";
import { testApp, byEmail, D } from "./helpers.ts";
import type { FakeScenario } from "../src/integrations/routegrid/fakeRouteGrid.ts";

// E-12: RouteGrid behaviours. Invariant: never more than one booking per request.
async function approveEmail01(...script: FakeScenario[]) {
  const app = testApp();
  await app.orchestrator.runBatch();
  app.fake.script(...script);
  const [r] = byEmail(app, "email-01");
  const after = await app.orchestrator.act(r!.id, { action: "approve", ...D });
  const mine = app.fake.all().filter((b) => b.pickup.date === "2026-12-16" && b.delivery.address.includes("Grosswallstadt"));
  return { app, after, mine, id: r!.id };
}

describe("safe submission", () => {
  it("201 → Confirmed", async () => {
    const { after, mine } = await approveEmail01("201");
    expect(after.state).toBe("CONFIRMED");
    expect(after.routegrid.confirmedBy).toBe("response");
    expect(mine).toHaveLength(1);
  });

  it("400 → Rejected, nothing booked", async () => {
    const { after, mine } = await approveEmail01("400");
    expect(after.state).toBe("REJECTED");
    expect(mine).toHaveLength(0);
  });

  it("429 → waits, checks, then exactly one booking", async () => {
    const { after, mine, app } = await approveEmail01("429", "201");
    expect(after.state).toBe("CONFIRMED");
    expect(mine).toHaveLength(1);
    expect(app.fake.postCount).toBe(2);
  });

  it("503 but saved → check finds it → Confirmed, no second POST", async () => {
    const { after, mine, app } = await approveEmail01("503_saved");
    expect(after.state).toBe("CONFIRMED");
    expect(after.routegrid.confirmedBy).toBe("reconciliation");
    expect(mine).toHaveLength(1);
    expect(app.fake.postCount).toBe(1);
  });

  it("503 and NOT saved → never retried automatically; a person decides", async () => {
    const { after, mine, app, id } = await approveEmail01("503_lost");
    expect(after.state).toBe("UNCERTAIN_NEEDS_DECISION");
    expect(mine).toHaveLength(0);
    expect(app.fake.postCount).toBe(1);
    const resubmitted = await app.orchestrator.act(id, { action: "approveResubmit", ...D, reason: "checked RouteGrid by hand" });
    expect(resubmitted.state).toBe("CONFIRMED");
    expect(app.fake.all().filter((b) => b.delivery.address.includes("Grosswallstadt"))).toHaveLength(1);
  });

  it("timeout after saving → confirmed by check", async () => {
    const { after, mine } = await approveEmail01("timeout_saved");
    expect(after.state).toBe("CONFIRMED");
    expect(mine).toHaveLength(1);
  });

  it("RouteGrid unavailable for the pre-submit check → nothing is sent", async () => {
    const { after, app } = await approveEmail01("get_503");
    expect(after.state).toBe("DISPATCHER_REVIEW");
    expect(app.fake.postCount).toBe(0);
  });

  it("RouteGrid unavailable during a re-check → stays uncertain, never re-posts", async () => {
    const { after, app, id } = await approveEmail01("503_lost");
    expect(after.state).toBe("UNCERTAIN_NEEDS_DECISION");
    app.fake.script("get_503", "get_503");
    const rechecked = await app.orchestrator.act(id, { action: "recheck", ...D });
    expect(rechecked.state).toBe("UNCERTAIN_NEEDS_DECISION");
    expect(app.fake.postCount).toBe(1);
  });

  it("crash mid-submission → recovered as uncertain and checked, not re-posted", async () => {
    const app = testApp();
    await app.orchestrator.runBatch();
    const [r] = byEmail(app, "email-01");
    // simulate: ledger written + state SUBMITTING + booking saved by RouteGrid, then the process died
    const w = app.store.work(r!.id)!;
    w.request.state = "SUBMITTING";
    app.store.saveWork(w);
    const { bookingBody } = await import("../src/integrations/routegrid/submissionWorker.ts");
    const body = bookingBody(w);
    app.store.ledgerBegin(w.request.id, "fp-crash", [], body);
    await app.fake.createBooking(body);
    const posts = app.fake.postCount;
    await app.worker.recoverInFlight();
    const after = app.store.work(r!.id)!.request;
    expect(after.state).toBe("CONFIRMED");
    expect(after.routegrid.confirmedBy).toBe("reconciliation");
    expect(app.fake.postCount).toBe(posts);
  });
});
