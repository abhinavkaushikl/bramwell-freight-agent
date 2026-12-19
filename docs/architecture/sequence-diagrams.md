# Sequence diagrams

> Interaction sequences for review and RouteGrid submission.
>
> Source of truth: `../../Agent_architecture.md` – this file collects the relevant sections so each topic can be read on its own. If they differ, the source document wins.

#### D-7. Human-in-the-loop sequence (OD-01 shown as an alternative)
```mermaid
sequenceDiagram
    participant O as Orchestrator
    participant SR as Shipment Reader
    participant D as Dispatcher
    participant P as Pieter
    participant RG as RouteGrid
    O->>SR: Email body and each attachment
    SR-->>O: Structured fields with sources
    O->>O: Check, compare, match, rules, duplicates
    alt Escalation trigger
        O->>P: Escalated with all reasons
        P-->>O: Release (OD-02) or decline
    else Missing info / conflict / possible duplicate / account unclear
        O->>D: Needs review or customer info
        D-->>O: Correct, resolve, request info, reject
        O->>O: Re-run checks
    else Clean
        alt OPEN OD-01 option A: approval first
            O->>D: Awaiting approval
            D-->>O: Approve
        else OPEN OD-01 option B: straight-through
            O->>D: Inform only
        end
        O->>RG: Submit once (ledger first)
        alt 201
            RG-->>O: booking_id
            O->>D: Confirmed with booking_id
        else 400
            RG-->>O: field + message
            O->>D: Rejected, nothing booked
        else 503 or timeout
            O->>D: Outcome uncertain, checking, do not rebook
        end
    end
```

### 9. RouteGrid integration and safe submission

#### 9.1 Endpoints and their use (S8)
| Endpoint | R1 use | Notes |
|---|---|---|
| `GET /accounts?query={name}` | **Not used for matching** in R1. Optional later, as a freshness check on a matched `account_id`. | Name-only partial match that returns ineligible accounts too (F-API-1). Never take "the first result". |
| `GET /bookings?account_id&pickup_date` | (1) The duplicate check before submission. (2) The `pre_submit_snapshot`. (3) **The check after an uncertain outcome.** | Returns confirmed bookings. Snapshot file in R1 (S11), live call later. |
| `POST /bookings` | Create a booking: `account_id`, `pickup{address,date,time_window}`, `delivery{address,date}`, `cargo{description,pallets,weight_kg}`, `notes` | No idempotency (F-API-3) |

**The adapter interface [Design]:** `findBookings(account, date)`, `createBooking(body)`. There are two implementations: `FakeRouteGrid` (local, R1, scriptable `201`/`400`/`429`/`503`, including "503 but saved") and `HttpRouteGrid` (the sandbox later, FR-076). Replays and evaluations **always** use the fake (§13).

#### 9.2 Submission algorithm (see diagram D-8)
1. The request is in `READY_TO_SUBMIT`.
2. The rate limiter grants a slot. There's one shared budget of **≤ 20 requests/min for all GETs and POSTs** (F-API-6), with a safety margin.
3. Run `findBookings(account, pickup_date)`, then save `pre_submit_snapshot`. If an exact match now exists → `ALREADY_BOOKED` (someone booked it in the meantime).
4. Write the ledger entry `submitting`.
5. `POST /bookings`, then:
   - **`201` with `booking_id`** → `CONFIRMED`. Store the `booking_id`.
   - **`400`** → `REJECTED`. Show the plain message using `{field, message}`. A `400` for weight > 24,000 or delivery < pickup means **our rules missed something**, so raise an engineering alert.
   - **`429`** → §9.4.
   - **`503`, timeout, connection reset, or a `2xx` without `booking_id`** → `OUTCOME_UNCERTAIN` → §9.3.

#### 9.3 Checking after an uncertain outcome
1. Wait (the initial delay is configurable), then call `findBookings(account, pickup_date)`.
2. Look for bookings that are **not** in `pre_submit_snapshot` and match the submitted body on every field. Because notes are stored as sent, `notes` can be compared too.
   - **Exactly one new match** → `CONFIRMED`, labelled "confirmed by check after 503", with the found `booking_id`.
   - **More than one new match** → `UNCERTAIN_NEEDS_DECISION` (possibly already duplicated; a dispatcher investigates in RouteGrid).
   - **No match** → re-check a few times with increasing delay, because the save may show up late during the sync. Still none → `UNCERTAIN_NEEDS_DECISION`: "Not found in RouteGrid after N checks. Resubmit?" **A dispatcher must approve the resubmit.** It's never automatic in R1.
   - **The GET itself fails** (`503`/`429`) → stay `OUTCOME_UNCERTAIN` and retry the check later. Never POST.
3. **Blocker / dependency (Tom):** does a booking saved during a `503` show up in `GET /bookings` straight away, or only after the sync finishes? Is `GET` reliable during the sync? Until Tom confirms, "not found" means **"not yet found"**, which is why a human decides (AD-06, OD-03).
4. **Optional, stronger matching [Open, AD-12]:** add a short Bramwell request reference (e.g. `[BF-REQ-…]`) to `notes`, so a check can match exactly. Drivers would see it, so Hannah and Tom must agree.

#### 9.4 `429` rate limiting
- Honour `Retry-After` (seconds), and the request stays `SUBMITTING` ("Pending").
- [Interp.] Normally a `429` means the request was refused and not processed. But S8 doesn't say this for `POST` (OD-04). So before re-POSTing, R1 runs the **same check** as §9.3 (one GET). That makes the decision independent of OD-04.
- The client-side rate limiter should keep `429`s rare (SR-4).

#### 9.5 Validation failures
`400 {field, message}` → `REJECTED`, with a mapping to plain text (e.g. "RouteGrid says *delivery.date* is before *pickup.date*"). The dispatcher corrects the request, Phase B re-runs, and the request is resubmitted. A resubmit after a definite `400` is safe, because nothing was saved.

#### 9.6 Duplicate checks before submission (the Duplicate Service)
| Class | Rule [Design] | Outcome |
|---|---|---|
| **Exact** | Same account, pickup date, normalised pickup address, normalised delivery address, delivery date, pallets and gross kg | `ALREADY_BOOKED`, with the existing ID |
| **Possible** | Same account and pickup date, and (same delivery address **or** same pallets and weight), but not exact. Or a matching fingerprint in the same batch from a different email. | `DISPATCHER_REVIEW` (possible duplicate), shown side by side |
| **None** | Anything else. The same account and pickup address alone **isn't** a duplicate (FR-044). | Continue |

The checks run against: (1) the existing-bookings snapshot or `GET /bookings`, (2) the Submission Ledger, (3) the other requests in the batch. The exact rule definition is still OD-10 (Hannah/Pieter). This is a proposal.

#### 9.7 Status labels (proposed) and their evidence
| Label shown | Evidence required |
|---|---|
| Confirmed by RouteGrid | A `booking_id` from a `201`, or from a check showing a single new match |
| Submitted / Pending | A ledger entry `submitting`, with no final response yet |
| Rejected / failed | A `400` (or another definite refusal) with its message |
| Outcome uncertain / investigation required | `503`, timeout or crash, with no confirming check yet |

---

#### D-8. RouteGrid submission and uncertain-outcome check
```mermaid
sequenceDiagram
    participant W as Submission worker
    participant L as Ledger
    participant RL as Rate limiter
    participant RG as RouteGrid
    participant D as Dispatcher
    W->>RL: Request slot (20 per min shared)
    W->>RG: GET bookings account + pickup date
    RG-->>W: Existing bookings = pre-submit snapshot
    W->>L: Write submitting + snapshot + fingerprint
    W->>RG: POST bookings
    alt 201 with booking_id
        W->>L: confirmed
    else 400
        W->>L: rejected with field + message
    else 429 with Retry-After
        W->>W: Wait Retry-After
        W->>RG: GET bookings (check)
        W->>RG: POST again only if no new match
    else 503 or timeout
        W->>L: uncertain
        loop Checks with increasing delay
            W->>RG: GET bookings
            RG-->>W: Bookings
            W->>W: New match not in snapshot?
        end
        alt Exactly one new match
            W->>L: confirmed by check
        else None or several
            W->>D: Decision needed. Resubmit only with approval
        end
    end
```

#### D-11. Tracing and observability flow
```mermaid
flowchart LR
    subgraph Pipeline
        S1[Intake span] --> S2[Reader spans: body, attachments]
        S2 --> S3[Reconcile span]
        S3 --> S4[Match / rules / duplicate spans]
        S4 --> S5[Human action events]
        S5 --> S6[RouteGrid spans + check events]
    end
    Pipeline --> EL[("Append-only event log<br/>trace_id per email")]
    EL --> DV[Dispatcher activity timeline: plain words]
    EL --> EN[Engineer trace view: spans, refs, versions]
    EL --> MT[Metrics: KPIs, AI quality, guardrails]
    EL --> EVC[Evaluation candidates]
    EL --> RP["Safe replay: Fake RouteGrid only"]
    MASK[Masking: refs not content, no secrets] -.-> EL
```
