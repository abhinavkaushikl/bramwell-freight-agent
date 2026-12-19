# Testing strategy

> Run with `cd bram_frieght_agent && npm test`: 40 tests, offline and deterministic, in under a second. `npm run typecheck` runs strict TypeScript on the API and the web app.

## Layers
| Layer | File | What it proves |
|---|---|---|
| Unit: SOP rules | `apps/api/test/rules.test.ts` | 24,000 passes and 24,001 escalates; required fields; date order; same-day allowed; credit hold and inactive escalate; unclear account; DG patterns and no false positives; all failures collected; negated DG mentions under both policies; the OD-07 gross policy |
| Unit: normalisation, grounding, duplicates | `apps/api/test/normalize-duplicates.test.ts` | Dates, tonnes → kg, `Gewerbestr.` = `Gewerbestrasse`; ungrounded values rejected; exact, possible and none duplicate classes; same account and pickup alone is not a duplicate |
| Unit: state machine | `apps/api/test/stateMachine.test.ts` | Valid path; forbidden jumps (escalated → submit, uncertain → resubmit); only Pieter releases |
| Integration: RouteGrid | `apps/api/test/routegrid.test.ts` | 201, 400, 429→201, 503-saved, 503-lost (with human resubmit), timeout-saved, GET outage before submit, GET outage during re-check, crash mid-submit. **Invariant: ≤ 1 booking per request.** |
| End-to-end | `apps/api/test/e2e.test.ts` | All 9 inbox emails → expected states (AC-001–009); evidence (thread, missing fields, both escalation reasons, slip provenance, gross not net); approve → booking ID; re-run (normal and forced) books nothing; role enforcement; correction re-runs the checks and is audited |

## Test doubles
- **Shipment Reader:** `RecordedShipmentReader` reads `evals/fixtures/<email>.json`. These fixtures are currently **hand-authored** (`meta.mode`). `npm run record` replaces them with live Claude output.
- **RouteGrid:** `FakeRouteGrid`, seeded from `existing-bookings.json`. It validates the contract and is scriptable per call (`script("503_saved", …)`).
- **Time:** `sleep` is injected, so no test waits in real time.
- The **live RouteGrid adapter is never used in tests**: `evalMode` forces the fake.

## Data rules in tests
- No test asserts account IDs or prints `accounts.csv` rows. Unit tests use synthetic accounts (`ACC-TEST`).
- Test output contains only email IDs and states.

## Gaps
- No live-LLM evaluation yet. That needs a key; the evaluation plan is in `../../Agent_architecture.md` §12.
- No UI tests. The screen holds no decision logic; the server enforces every action.
- No load test of the 07:00–09:30 window (OD-19 has no target).
