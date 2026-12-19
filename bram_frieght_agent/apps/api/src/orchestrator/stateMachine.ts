import type { ActionInput, RequestState, Role } from "@bf/shared";

// Transition whitelist (Agent_architecture.md D-6). Anything else is refused.
const T: Record<RequestState, RequestState[]> = {
  RECEIVED: ["PROCESSING"],
  PROCESSING: ["NOT_A_BOOKING", "NEEDS_INFORMATION", "DISPATCHER_REVIEW", "ESCALATED", "ALREADY_BOOKED", "AWAITING_APPROVAL", "READY_TO_SUBMIT"],
  NOT_A_BOOKING: ["CLOSED"],
  NEEDS_INFORMATION: ["PROCESSING", "ESCALATED", "CLOSED", "NEEDS_INFORMATION"],
  DISPATCHER_REVIEW: ["PROCESSING", "ESCALATED", "CLOSED", "NEEDS_INFORMATION"],
  ESCALATED: ["AWAITING_APPROVAL", "CLOSED", "PROCESSING"],
  ALREADY_BOOKED: [],
  AWAITING_APPROVAL: ["READY_TO_SUBMIT", "PROCESSING", "ESCALATED", "CLOSED"],
  READY_TO_SUBMIT: ["SUBMITTING", "ALREADY_BOOKED", "DISPATCHER_REVIEW"],
  SUBMITTING: ["CONFIRMED", "REJECTED", "OUTCOME_UNCERTAIN", "SUBMITTING", "ALREADY_BOOKED"],
  CONFIRMED: [],
  REJECTED: ["PROCESSING", "CLOSED"],
  OUTCOME_UNCERTAIN: ["CONFIRMED", "UNCERTAIN_NEEDS_DECISION", "OUTCOME_UNCERTAIN"],
  UNCERTAIN_NEEDS_DECISION: ["READY_TO_SUBMIT", "CONFIRMED", "OUTCOME_UNCERTAIN", "CONFIRMED"],
  CLOSED: [],
};

export function canTransition(from: RequestState, to: RequestState): boolean {
  return T[from].includes(to);
}

export class TransitionError extends Error {}

export function assertTransition(from: RequestState, to: RequestState): void {
  if (!canTransition(from, to)) throw new TransitionError(`Transition ${from} → ${to} is not allowed`);
}

type Action = ActionInput["action"];
const PRE_SUBMIT: RequestState[] = ["NEEDS_INFORMATION", "DISPATCHER_REVIEW", "AWAITING_APPROVAL", "ESCALATED", "REJECTED"];

/** Which states each action may start from, and which roles may perform it (§8.7 role matrix). */
export const ACTION_RULES: Record<Action, { from: RequestState[]; roles: Role[] }> = {
  approve: { from: ["AWAITING_APPROVAL"], roles: ["dispatcher", "pieter"] },
  correct: { from: ["NEEDS_INFORMATION", "DISPATCHER_REVIEW", "AWAITING_APPROVAL", "REJECTED"], roles: ["dispatcher", "pieter"] },
  confirmFields: { from: ["DISPATCHER_REVIEW", "AWAITING_APPROVAL"], roles: ["dispatcher", "pieter"] },
  requestInfo: { from: ["NEEDS_INFORMATION", "DISPATCHER_REVIEW"], roles: ["dispatcher", "pieter"] },
  escalate: { from: ["NEEDS_INFORMATION", "DISPATCHER_REVIEW", "AWAITING_APPROVAL"], roles: ["dispatcher", "pieter"] },
  reject: { from: PRE_SUBMIT, roles: ["dispatcher", "pieter"] },
  pieterRelease: { from: ["ESCALATED"], roles: ["pieter"] }, // dispatchers can never release escalations (FR-066)
  approveResubmit: { from: ["UNCERTAIN_NEEDS_DECISION"], roles: ["dispatcher", "pieter"] },
  markConfirmed: { from: ["UNCERTAIN_NEEDS_DECISION"], roles: ["dispatcher", "pieter"] },
  recheck: { from: ["OUTCOME_UNCERTAIN", "UNCERTAIN_NEEDS_DECISION"], roles: ["dispatcher", "pieter"] },
  closeNotBooking: { from: ["NOT_A_BOOKING"], roles: ["dispatcher", "pieter"] },
};

export function assertActionAllowed(action: Action, state: RequestState, role: Role): void {
  const rule = ACTION_RULES[action];
  if (!rule.roles.includes(role)) throw new TransitionError(`Role "${role}" may not perform "${action}"`);
  if (!rule.from.includes(state)) throw new TransitionError(`"${action}" is not allowed while the request is ${state}`);
}

export function allowedActions(state: RequestState, role: Role): Action[] {
  return (Object.keys(ACTION_RULES) as Action[]).filter((a) => ACTION_RULES[a].from.includes(state) && ACTION_RULES[a].roles.includes(role));
}
