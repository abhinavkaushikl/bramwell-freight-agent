# Monitoring

> What to watch during the 07:00–09:30 morning window, and where to find it today. KPI and guardrail definitions: `../../bramwell-success-metrics.md`.

## Live signals (from the dispatcher screen and API)
| Signal | Where | Act when |
|---|---|---|
| Requests waiting for a person, per tab (Needs you, Pieter, Outcome unknown) | Queue tab counts | Pieter tab > 0 at the start of the window, so he gets notified (OD-02) |
| **Outcome unknown** count | "Outcome unknown" tab; state `OUTCOME_UNCERTAIN` or `UNCERTAIN_NEEDS_DECISION` | Any > 0: resolve before re-running anything |
| Rejected (400) | State `REJECTED` | Correct and re-approve; repeated rejects point to a mapping bug |
| Reader errors | `reader.error` events | Any: check the API key and model, or a malformed attachment |
| RouteGrid availability | `routegrid.find` events with HTTP 503 | Repeated: hold approvals; the worker sends nothing it cannot check |
| 429 rate limiting | `routegrid.create → 429` events | Frequent: lower `ROUTEGRID_RATE_LIMIT` |
| Batch summary | `batch.done` event; `POST /api/batch/run` response | Processed + skipped ≠ inbox size |

## Quality metrics (computed from the event log; no dashboard yet)
| Metric | Source |
|---|---|
| Straight-through share (clean → AWAITING_APPROVAL with no correction) | `state` events + absence of `human.correct` |
| Correction rate per field (extraction accuracy proxy) | `human.correct` events (`data.field`) |
| Time from intake to decision | First `intake` to the terminal `state` event, per `trace_id` |
| Duplicate bookings created | Ledger: more than one `confirmed` row per fingerprint. **Must always be 0** (GR guardrail). |
| Escalations booked without Pieter | `CONFIRMED` requests with escalation checks and no `human.pieterRelease`. **Must always be 0.** |

## Not yet built
- A metrics view in the UI (deferred), and alerting or paging. The pilot assumes a dispatcher is watching the screen.
