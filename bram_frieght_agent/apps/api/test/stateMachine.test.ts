import { describe, expect, it } from "vitest";
import { assertActionAllowed, canTransition } from "../src/orchestrator/stateMachine.ts";

describe("state machine", () => {
  it("allows the documented path", () => {
    expect(canTransition("AWAITING_APPROVAL", "READY_TO_SUBMIT")).toBe(true);
    expect(canTransition("SUBMITTING", "OUTCOME_UNCERTAIN")).toBe(true);
    expect(canTransition("OUTCOME_UNCERTAIN", "CONFIRMED")).toBe(true);
  });
  it("forbids unsafe jumps", () => {
    expect(canTransition("ESCALATED", "READY_TO_SUBMIT")).toBe(false); // escalations never go straight to RouteGrid
    expect(canTransition("OUTCOME_UNCERTAIN", "READY_TO_SUBMIT")).toBe(false); // no blind retry
    expect(canTransition("PROCESSING", "CONFIRMED")).toBe(false);
    expect(canTransition("CONFIRMED", "SUBMITTING")).toBe(false);
  });
  it("only Pieter can release an escalation", () => {
    expect(() => assertActionAllowed("pieterRelease", "ESCALATED", "dispatcher")).toThrow();
    expect(() => assertActionAllowed("pieterRelease", "ESCALATED", "pieter")).not.toThrow();
  });
  it("approve is only possible from AWAITING_APPROVAL", () => {
    expect(() => assertActionAllowed("approve", "ESCALATED", "pieter")).toThrow();
    expect(() => assertActionAllowed("approve", "NEEDS_INFORMATION", "dispatcher")).toThrow();
  });
});
