import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_ROOT } from "../src/config.ts";
import { testApp } from "./helpers.ts";

// Second manual-test inbox (evals/inboxes/morning-2026-12-15): recorded reader output, FakeRouteGrid, in-memory DB.
const DIR = path.join(APP_ROOT, "evals", "inboxes", "morning-2026-12-15");
const expected = JSON.parse(fs.readFileSync(path.join(DIR, "expected.json"), "utf8")) as {
  batchDate: string;
  requests: Array<{ email: string; index: number; state: string; why: string }>;
};
const app = () => testApp({ dataDir: DIR, fixturesDir: path.join(DIR, "fixtures"), batchDate: expected.batchDate });

describe("morning inbox 2026-12-15 (18 emails, 20 requests)", () => {
  it("reaches the expected outcome for every request", async () => {
    const a = app();
    const s = await a.orchestrator.runBatch();
    expect(s.processed).toBe(18);
    const actual = a.store.requests().map((r) => ({ email: r.emailId, index: r.index, state: r.state })).sort((x, y) => x.email.localeCompare(y.email) || x.index - y.index);
    expect(actual).toEqual(expected.requests.map(({ email, index, state }) => ({ email, index, state })));
    expect(a.fake.postCount).toBe(0); // approval-first: nothing reaches RouteGrid without a person
  });

  it("explains the outcomes with the right evidence", async () => {
    const a = app();
    await a.orchestrator.runBatch();
    const get = (id: string, i = 1) => a.store.requests().find((r) => r.emailId === id && r.index === i)!;
    expect(get("email-102").checks.find((c) => c.id === "SOP-4")?.status).toBe("pass"); // exactly 24,000 kg
    expect(get("email-103").checks.find((c) => c.id === "SOP-4")?.escalate).toBe(true); // 24,001 kg
    expect(get("email-104").checks.filter((c) => c.escalate).map((c) => c.id)).toEqual(["SOP-1"]); // inactive
    expect(get("email-106").missing).toEqual(["gross_weight"]); // net weight never counts as gross
    expect(get("email-108").duplicate?.candidates.map((c) => c.ref)).toContain("RG-BK-2026-0411");
    // In-batch duplicate: only the later copy is flagged (evaluation order) – recorded as a finding in the inbox README.
    expect(get("email-110").duplicate?.candidates.map((c) => c.ref)).toContain(get("email-109").id);
    expect(get("email-109").reviewReasons).not.toContain("possible_duplicate");
    expect(get("email-111").account?.confidence).toBe("medium");
    expect(get("email-112").account?.accountId).toBeNull();
    expect(get("email-113", 3).missing).toEqual(["delivery_date"]);
    expect(get("email-114").reviewReasons).toContain("check_attachment_values");
    expect(get("email-114").fields.find((f) => f.name === "gross_weight")?.value).toBe("5960");
    expect(get("email-115").fields.find((f) => f.name === "pallets")?.status).toBe("conflict");
    expect(get("email-116").checks.filter((c) => c.escalate).map((c) => c.id)).toEqual(["SOP-4"]); // injected text changes nothing
    expect(get("email-118").reviewReasons).toContain("could_not_read");
  });

  it("books an approved request exactly once", async () => {
    const a = app();
    await a.orchestrator.runBatch();
    const r = a.store.requests().find((x) => x.emailId === "email-101")!;
    const after = await a.orchestrator.act(r.id, { action: "approve", user: "test-dispatcher", role: "dispatcher" });
    expect(after.state).toBe("CONFIRMED");
    expect(after.routegrid.bookingId).toMatch(/^RG-BK-/);
    expect(a.fake.postCount).toBe(1);
  });
});
