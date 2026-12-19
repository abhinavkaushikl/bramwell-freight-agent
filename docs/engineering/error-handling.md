# Error handling

> How every failure class is handled. Principle (NFR-004): when in doubt, stop and show a person. Never guess, and never resend a booking blindly (BR-011).

## Extraction (Shipment Reader)
| Failure | Handling |
|---|---|
| The LLM call fails or the output fails schema validation | 2 attempts, then the request goes to DISPATCHER_REVIEW with reason `could_not_read` |
| A value is not quoted verbatim from the source (fails grounding) | The value is dropped and the field counts as missing |
| A value is marked illegible | Excluded; the field counts as missing or unclear |
| An attachment is missing, unsupported or unreadable | Flagged in the timeline; reason `could_not_read` |
| Email and attachment disagree | Status `conflict`: both values are kept, the value is null and the request goes to DISPATCHER_REVIEW. Never merged silently. |
| Several shipments in one email, plus an attachment | The attachment is not linked automatically (`attachment_mapping`) |
| Prompt injection in the email | Email text is untrusted data in the prompt. The LLM has no tools that act, so an instruction can at most change extracted values, which grounding and the rules still check. |

## Business rules
All failures are collected, not only the first (FR-032). Outcome priority: **escalate > needs info > review > exact duplicate > ready**.

## RouteGrid submission (`submissionWorker.ts`)
| Response | State | What happens |
|---|---|---|
| Pre-submit GET fails | DISPATCHER_REVIEW | Nothing is sent; approve again later |
| Pre-submit GET finds an identical booking | ALREADY_BOOKED | Nothing is sent |
| An active ledger entry exists for the same fingerprint | ALREADY_BOOKED | Nothing is sent |
| `201` with `booking_id` | CONFIRMED | Booking ID stored; confirmed by response |
| `400` | REJECTED | Field and message shown; nothing booked; correct and approve again |
| `429` | SUBMITTING | Wait for `Retry-After`, then **GET check**: if found → CONFIRMED, otherwise POST again (at most 5 attempts) |
| `503`, timeout, network error, unknown status, `201` without ID | OUTCOME_UNCERTAIN | **No re-POST.** Up to `RECONCILE_ATTEMPTS` GET checks with back-off |
| Check finds exactly one new matching booking | CONFIRMED | Confirmed by reconciliation |
| Check finds none, or several | UNCERTAIN_NEEDS_DECISION | A person checks RouteGrid, then chooses `markConfirmed` or `approveResubmit` |
| Process crash mid-POST | OUTCOME_UNCERTAIN (on restart) | `recoverInFlight()` reconciles; never re-posts |

All RouteGrid calls share one rate limiter: 18 per minute against the contract's 20, leaving a margin.

## API
`TransitionError` → 409 with a plain-language message. Validation → 400. Anything else → 500, logging only the error message.
