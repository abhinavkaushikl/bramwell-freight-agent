# Agent workflow

> Orchestration, state machine and human-in-the-loop.
>
> Source of truth: `../../Agent_architecture.md` – this file collects the relevant sections so each topic can be read on its own. If they differ, the source document wins.

### 8. Orchestration and state management

#### 8.1 Who owns the workflow
The **Orchestrator** (code) owns:
- batch registration
- the state of each request
- every state transition (a whitelist)
- the approval policy (OD-01)
- role permissions
- the submission queue

Agents and services return data. Only the orchestrator records a transition, and it writes an event for each one.

#### 8.2 Batch processing (see diagram D-3)
| Phase | Concurrency | What happens | Why |
|---|---|---|---|
| **0. Register** | — | Create `batch_id`. Create `email_id` for each file. Store the original bytes and a checksum for each email and attachment. Record the snapshot dates of the accounts and existing bookings in use. | The original is preserved. Re-running the same email (same checksum) is recognised. |
| **A. Read** | **Concurrent**, with a small configurable limit | Shipment Reader calls (body and attachments), schema and grounding checks, reconciliation | The LLM calls are independent of each other. Running them concurrently fits the 07:00–09:30 window (NFR-011). |
| **B. Decide** (a barrier) | **Sequential, deterministic** | Account matching, rules, duplicate checks against existing bookings, the ledger **and the other requests in this batch**, and the routing decision | Duplicates across the batch need every request read first. Running it sequentially avoids race conditions. |
| **C. Submit** | **One submission worker**, sequential, rate-limited | Only requests in `Ready to submit` (after approval, or straight-through) | No idempotency key (F-API-3), 20 requests/min (F-API-6) |
| **D. Wait / resume** | Event-driven | A human action → re-validate if anything changed → continue | Workflows that pause for a person |

**Context separation:**
- *Per-request context:* the extracted fields, sources, checks, decisions and RouteGrid attempts.
- *Batch context:* the list of requests, their fingerprints (for duplicate checks within the batch), and the snapshot versions.
- An LLM call never receives batch context or another email.

#### 8.3 Coordination across the batch
- **Fingerprint for each request:** `(account_id, pickup_date, norm(pickup_address), norm(delivery_address), delivery_date, pallets, gross_kg)`.
- **Two requests in one batch with the same fingerprint:**
  - From *different* emails → both go to `Possible duplicate` for the dispatcher.
  - From the *same* email, explicitly listed as separate trucks → allowed, labelled "truck 1 of 2" and confirmed at approval.
- **Re-sends** (e.g. email 08) are caught by the snapshot or ledger check.
- **Thread versions** never become separate requests (FR-005).

#### 8.4 Checking agent output before going further
1. JSON schema check (types, enums, date format).
2. Grounding check (§6.4, step 5).
3. Normalisation (ISO dates, kg conversion with the original kept). If units are unrecognised → `unclear`.
4. Plausibility checks that only flag, never change: pallets > 0, weight > 0, delivery ≥ pickup.
5. Anything that fails → a field-level flag, or `Needs review`. **Never silently corrected.**

#### 8.5 Retries, timeouts, rate limits and partial failures
| Failure | Handling | Safe to retry? |
|---|---|---|
| LLM API error or timeout | Backoff retry, with a limit. Then `Needs review`. | Yes (no side effects) |
| One attachment can't be read | That attachment's fields are `illegible`. The request continues to the rules and probably ends in `Needs information` or review. | Yes |
| RouteGrid `429` | See §9.4 | Yes, but only after the check |
| RouteGrid `503`, timeout, connection lost | See §9.3 | **No.** Check first. |
| RouteGrid `400` | `Rejected` with the plain reason | Only after correction |
| Process crash during submission | The ledger shows `submitting` without a result → on restart, `Outcome uncertain` → check | **No.** Check first. |
| Partial batch failure | Each request ends on its own. The batch shows counts for each state. | — |

#### 8.6 Pausing for a human and resuming
Human states (`Awaiting approval`, `Needs information`, `Dispatcher review`, `Escalated`, `Outcome uncertain: decision needed`) are kept in the database. A dashboard action calls the Review API, which:
1. checks the role and the current state
2. records the action event
3. if data changed, re-runs Phase B for that request (FR-061)
4. moves it to the next state.

#### 8.7 Enforcing states and permissions
- **Transition whitelist** (diagram D-6). Any other transition is refused and logged.
- **Role matrix:**

| Action | Dispatcher | Pieter | System |
|---|---|---|---|
| Correct fields, request information, reject, resolve a conflict | ✅ | ✅ | — |
| Approve a clean request | ✅ (OD-22) | ✅ | Only if OD-01 = straight-through |
| Decide an escalated request (§1, §4, §5) | ❌ | ✅ | ❌ (FR-066) |
| Approve a resubmit after `Outcome uncertain` → not found | ✅ | ✅ | ❌ |
| Change the approval mode | ❌ | ❌ | Configuration owned by Hannah/Tom |

#### 8.8 Preventing concurrent or duplicate submission
1. **Only one submission worker** pulls from the queue.
2. **Write-ahead ledger:** before the POST, an entry is written: `request_id`, fingerprint, `state=submitting`, the `pre_submit_snapshot` of booking IDs for (account, pickup date), and the time. The POST happens only after this row is committed.
3. **Unique constraint:** only one active ledger entry (`submitting`, `confirmed`, `uncertain`) per fingerprint. A second insert fails and the request goes to `Possible duplicate`.
4. **The dashboard Approve button can't be applied twice.** It moves the state `Awaiting approval → Ready to submit` once. A second click finds the state already changed.

#### 8.9 Per-request states (proposed labels, mapped to the PRD)
| State | PRD label | Meaning |
|---|---|---|
| `RECEIVED` | Received | Registered, not yet read |
| `PROCESSING` | Processing | Reading or checking in progress |
| `NOT_A_BOOKING` | Not a booking | Routed to a person (finance) |
| `NEEDS_INFORMATION` | Needs customer info | Ask the customer. Questions drafted. |
| `DISPATCHER_REVIEW` | Account unclear / Possible duplicate / Conflict / Could not read | A human must resolve it. The reason code is shown. |
| `ESCALATED` | Escalated to Pieter | §1/§4/§5. Never submitted automatically. |
| `ALREADY_BOOKED` | Already booked | An exact duplicate. Shows the existing booking ID. |
| `AWAITING_APPROVAL` | Ready for review | Clean and waiting for a dispatcher (OD-01 approval mode) |
| `READY_TO_SUBMIT` | — | Approved (or straight-through). In the queue. |
| `SUBMITTING` | Pending | POST in flight, or waiting on `Retry-After` |
| `CONFIRMED` | Confirmed | `201` with `booking_id`, or found by the check |
| `REJECTED` | Failed | `400` or another definite rejection. Nothing booked. |
| `OUTCOME_UNCERTAIN` | Outcome uncertain | `503` or timeout, being checked. **Neither success nor failure.** |
| `UNCERTAIN_NEEDS_DECISION` | Outcome uncertain | Checks inconclusive or found nothing. A human decides. |
| `CLOSED` | — | Rejected by a dispatcher or Pieter, or no longer needed |

**Batch status is derived and never stored as a separate truth:**
- `PROCESSING` while any request is in `RECEIVED` or `PROCESSING`
- `NEEDS_ATTENTION` while any request is in a human state or `OUTCOME_UNCERTAIN`
- `COMPLETE` when all requests are terminal (`CONFIRMED`, `ALREADY_BOOKED`, `NOT_A_BOOKING`, `CLOSED`, or `REJECTED` and acknowledged).
- The batch view always shows the count in each state.

---

### 11. Human-in-the-loop design

#### 11.1 Gates
| Gate | When | Who | Can it be skipped? |
|---|---|---|---|
| G1 Escalation | §1 / §4 / §5 trigger | **Pieter** | **Never** (FR-066) |
| G2 Approval of clean bookings | Request is `AWAITING_APPROVAL` | Dispatcher | Only if Hannah chooses straight-through (**OD-01**) |
| G3 Conflicts and attachment values | Email vs attachment conflict, or vision-sourced required fields | Dispatcher | No, in R1 (OD-15 may relax this) |
| G4 Account unclear / possible duplicate | Matcher Medium or Low, or a possible duplicate | Dispatcher | No |
| G5 Missing information | §3 | Dispatcher (contacts the customer) | No |
| G6 Resubmit after an uncertain outcome | The check found nothing, or more than one | Dispatcher | **Never automatic** |
| G7 Not a booking | Classified as not a booking | Dispatcher confirms it and routes it | — |

#### 11.2 Actions and their effects
| Action | Allowed in states | Effect |
|---|---|---|
| Approve | `AWAITING_APPROVAL` | → `READY_TO_SUBMIT` |
| Correct field(s) | Any state before submission | Field marked `dispatcher_corrected` (with its old value and source kept) → Phase B re-runs |
| Resolve a conflict (choose a source or enter a value) | `DISPATCHER_REVIEW` (conflict) | Recorded, then re-validated |
| Request information | `NEEDS_INFORMATION`, `DISPATCHER_REVIEW` | Questions copied to send. The request waits. |
| Escalate to Pieter | Any state before submission | → `ESCALATED` |
| Reject / close | Any state before submission | → `CLOSED`, with a reason |
| Approve a resubmit | `UNCERTAIN_NEEDS_DECISION` (not found) | → `READY_TO_SUBMIT` (with a new pre-submit snapshot) |
| Mark as confirmed manually | `UNCERTAIN_NEEDS_DECISION` | The dispatcher enters the `booking_id` found in RouteGrid → `CONFIRMED` (labelled "manually checked") |
| Pieter: approve an escalated request for booking | `ESCALATED` | → `AWAITING_APPROVAL` or `READY_TO_SUBMIT`, labelled "Pieter approved". Whether Pieter books through the product at all is **[Open]** (OD-02). |

Every action is recorded with the user, time, before and after values, and a reason (FR-082).

---

#### D-5. Booking decision tree
```mermaid
flowchart TD
    S[Email read] --> NB{Booking request?}
    NB -->|No| X1[Not a booking: route to a person]
    NB -->|Yes| CF{"Email vs attachment conflict,<br/>or unreadable required field?"}
    CF -->|Yes| RV[Dispatcher review]
    CF -->|No| AC{Account matched with High evidence?}
    AC -->|"No / ambiguous"| RV
    AC -->|Yes| ST{"Status active? SOP 1"}
    ST -->|No| ESC[Escalate to Pieter]
    ST -->|Yes| DG{"Dangerous goods, ADR, UN, lithium? SOP 5"}
    DG -->|Yes| ESC
    DG -->|No| WT{"Gross weight over 24,000 kg? SOP 4"}
    WT -->|Yes| ESC
    WT -->|No| RQ{"Required fields present, clear,<br/>delivery on or after pickup? SOP 2-3"}
    RQ -->|No| ASK[Needs customer info]
    RQ -->|Yes| DU{"Duplicate? SOP 6"}
    DU -->|Exact| AB[Already booked]
    DU -->|Possible| RV
    DU -->|No| POL{"OPEN OD-01<br/>approval or straight-through"}
    POL -->|approval| AW[Awaiting dispatcher approval]
    POL -->|straight-through| RS[Ready to submit]
    AW --> RS
```
*All the reasons are collected even after the first failure (FR-032). The order of checks is still open (OD-06). Escalation takes priority over asking the customer in this draft.*

#### D-6. Per-request state machine
```mermaid
stateDiagram-v2
    [*] --> RECEIVED
    RECEIVED --> PROCESSING
    PROCESSING --> NOT_A_BOOKING
    PROCESSING --> NEEDS_INFORMATION
    PROCESSING --> DISPATCHER_REVIEW
    PROCESSING --> ESCALATED
    PROCESSING --> ALREADY_BOOKED
    PROCESSING --> AWAITING_APPROVAL : clean and approval mode
    PROCESSING --> READY_TO_SUBMIT : clean and straight-through mode
    NEEDS_INFORMATION --> PROCESSING : customer answer entered
    DISPATCHER_REVIEW --> PROCESSING : corrected or resolved
    DISPATCHER_REVIEW --> ESCALATED : dispatcher escalates
    ESCALATED --> AWAITING_APPROVAL : Pieter releases, open OD-02
    ESCALATED --> CLOSED : Pieter declines
    AWAITING_APPROVAL --> READY_TO_SUBMIT : dispatcher approves
    AWAITING_APPROVAL --> PROCESSING : dispatcher corrects
    AWAITING_APPROVAL --> CLOSED : dispatcher rejects
    READY_TO_SUBMIT --> SUBMITTING : ledger entry written
    SUBMITTING --> CONFIRMED : 201 with booking_id
    SUBMITTING --> REJECTED : 400
    SUBMITTING --> SUBMITTING : 429 then check then retry
    SUBMITTING --> OUTCOME_UNCERTAIN : 503 or timeout or crash
    OUTCOME_UNCERTAIN --> CONFIRMED : check finds one new match
    OUTCOME_UNCERTAIN --> UNCERTAIN_NEEDS_DECISION : none or several found
    UNCERTAIN_NEEDS_DECISION --> READY_TO_SUBMIT : dispatcher approves resubmit
    UNCERTAIN_NEEDS_DECISION --> CONFIRMED : dispatcher enters found booking_id
    REJECTED --> PROCESSING : dispatcher corrects
    REJECTED --> CLOSED
    NOT_A_BOOKING --> CLOSED : routed to a person
    CONFIRMED --> [*]
    ALREADY_BOOKED --> [*]
    CLOSED --> [*]
```
