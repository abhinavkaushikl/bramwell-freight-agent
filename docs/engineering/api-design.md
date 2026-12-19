# API design

> The review API served by `bram_frieght_agent/apps/api/src/api/server.ts`. The default port is 3001; the web dev server proxies `/api` to it. The backend is authoritative: the UI only shows the actions this API reports as allowed.

## Endpoints
| Method | Path | Purpose | Response |
|---|---|---|---|
| GET | `/api/config` | Effective configuration, interim-default notice, reader description, latest batch | `AppConfigView & { reader, latestBatch }` |
| POST | `/api/batch/run` | Run the morning batch. Body `{ "force": true }` re-reads emails already processed; the ledger still blocks resubmission. | `{ batchId, processed, skipped, requests, byState }` |
| GET | `/api/requests` | All booking requests, for the queue | `BookingRequest[]` |
| GET | `/api/requests/:id` | Detail: request, original email, thread note, attachments, events, allowed actions per role | `RequestDetail` |
| POST | `/api/requests/:id/actions` | Perform a human action | updated `BookingRequest` |
| GET | `/api/events` | Last 500 audit events | `EventRecord[]` |
| GET | `/api/attachments/:name` | Attachment file, only if it belongs to a known email (`basename` only, no path traversal) | file, or 404 |

## Actions (`POST /api/requests/:id/actions`)
Body (validated by `actionSchema` in `packages/shared/src/schemas.ts`):
```json
{ "action": "correct", "user": "anna", "role": "dispatcher", "reason": "optional", "payload": { "field": "delivery_date", "value": "2026-12-18" } }
```
| Action | Allowed from | Roles | Effect |
|---|---|---|---|
| `approve` | AWAITING_APPROVAL | dispatcher, pieter | → READY_TO_SUBMIT, then the submission worker runs |
| `correct` | NEEDS_INFORMATION, DISPATCHER_REVIEW, AWAITING_APPROVAL, REJECTED | both | Overrides one field (or `account_id`) and re-runs every check |
| `confirmFields` | DISPATCHER_REVIEW, AWAITING_APPROVAL | both | Marks the flagged values as checked against the source and re-runs the checks |
| `requestInfo` | NEEDS_INFORMATION, DISPATCHER_REVIEW | both | → NEEDS_INFORMATION (waiting for the customer) |
| `escalate` | NEEDS_INFORMATION, DISPATCHER_REVIEW, AWAITING_APPROVAL | both | → ESCALATED, owner Pieter |
| `reject` | any state before submission | both | → CLOSED, nothing booked |
| `pieterRelease` | ESCALATED | **pieter only** | Re-runs the checks with escalations as warnings, → AWAITING_APPROVAL (never straight to RouteGrid) |
| `approveResubmit` | UNCERTAIN_NEEDS_DECISION | both | Abandons the ledger entry, → READY_TO_SUBMIT |
| `markConfirmed` | UNCERTAIN_NEEDS_DECISION | both | Records a booking ID found by hand in RouteGrid, → CONFIRMED |
| `recheck` | OUTCOME_UNCERTAIN, UNCERTAIN_NEEDS_DECISION | both | Runs the RouteGrid reconciliation again |
| `closeNotBooking` | NOT_A_BOOKING | both | → CLOSED |

## Errors
| HTTP | When |
|---|---|
| 400 | The body fails schema validation (`details` lists the zod issues) |
| 404 | Unknown request or attachment |
| 409 | `TransitionError`: the action is not allowed in this state or for this role, or required payload is missing |
| 500 | Unexpected error. Only the message is logged, never email content or keys. |

## RouteGrid (outbound)
The client follows `../routegrid-api.md`: `GET /accounts`, `GET /bookings?account_id&pickup_date`, `POST /bookings`. See `error-handling.md` for how each status is handled.
