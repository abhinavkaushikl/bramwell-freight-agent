# Component design

> Responsibilities of the Shipment Reader, deterministic tools and the human. Code locations: `../engineering/implementation-plan.md`.
>
> Source of truth: `../../Agent_architecture.md` – this file collects the relevant sections so each topic can be read on its own. If they differ, the source document wins.

### 7. Agent count and responsibilities

#### 7.1 Options compared
| Option | Description | Pros | Cons | Verdict |
|---|---|---|---|---|
| **A. A single LLM agent plus a deterministic orchestrator and services** | Claude reads text and images. Everything else is code. | Fewest moving parts. Rules can be audited and unit-tested. No LLM decides routing. Cheapest. | The extraction prompt must handle both text and documents (two prompt templates) | **Recommended** |
| B. An LLM orchestrator plus specialist agents (extractor, matcher, rules, duplicates) | An agent-of-agents loop with tool calls | Flexible with unknown inputs | The rules aren't fuzzy (S7 is fixed), so LLM judgement adds risk and no benefit. Harder to test. The LLM could route round the gates. | Rejected for R1 |
| C. Multi-agent with a separate vision agent and a reply-drafting agent | Separate agents for documents and for customer communication | Specialist prompts | Extra coordination for 1 attachment in 9 emails. Customer replies are out of scope (NG-3). | Later, if the volume and types of documents grow |

#### 7.2 The recommended agent: Shipment Reader
| Aspect | Definition |
|---|---|
| Purpose | Turn unstructured email text and document images into structured shipment data, with a source for every field |
| Why an LLM | Free-text emails (threads, "tomorrow", "25.4 t", two trucks in one email) and document images can't be parsed reliably with fixed patterns. Vision is needed for slips and scans. |
| Invocation | Called **only** by the orchestrator, with one call per email body and one call per attachment. No conversation, no loop. |
| Inputs | The email text (headers plus body, quoted thread included), or one attachment (an image block or PDF document block). Plus a versioned prompt and an output schema. |
| Structured outputs | Email call: `is_booking_request`, `non_booking_type`, `requests[]` (fields per §6.4), `thread_versions_detected`, `hazard_mentions[]` (verbatim), `urgency_mentions[]`, `deferred_to_attachment[]`. Attachment call: `document_type`, `transcript`, `fields[]`, `unreadable_regions[]`. |
| Tools and data access | **None.** It doesn't see accounts, existing bookings, RouteGrid or other emails. |
| Prohibited | Deciding SOP outcomes. Choosing between conflicting sources. Filling in missing values. Calling RouteGrid. Changing state. Writing to customers. |
| Acts independently? | No. The output is only a *proposal*, checked by code (§8.4). |
| Human gates | Its output is always shown. Vision-sourced fields are marked "check" (OD-15). |
| Failure and fallback | API error or timeout → retry with backoff (safe, since there are no side effects). Still failing, or the schema is invalid twice → request state `Needs review: could not read email`. Nothing is booked. |

#### 7.3 Deterministic services (not agents)
Account Matcher, Rules Engine (SOP §1–§7), DG keyword scanner, Reconciler, Duplicate Service, Notes Builder, Question Drafter (customer questions built from templates for each missing field), Explanation builder (plain-language reasons from rule results), RouteGrid Adapter, Rate Limiter, Submission Ledger and Reconciliation.

#### 7.4 Human responsibilities
- **Dispatchers:** approve, correct, reject, request information, settle conflicts, possible duplicates and uncertain outcomes, and confirm attachment values.
- **Pieter:** every escalation.
- **Hannah:** the policy (OD-01) and the targets.
- **Tom:** RouteGrid access and its behaviour.

#### 7.5 Why this is the safest and simplest
The LLM is limited to perception (reading). Every decision with business consequences is made by fixed rules taken from the SOP, or by a person. That matches Hannah's "no black box" requirement: every outcome traces back to a rule with evidence. *(S5)*

#### 7.6 Candidates for separate agents later
- **Document agent:** if attachment types multiply (CMRs, multi-page packing lists, ADR declarations).
- **Reply-drafting agent:** if Hannah wants drafted customer replies, always sent by a dispatcher.
- **Fuzzy duplicate adjudicator:** if the number of "possible duplicate" reviews becomes a burden.
- **Mailbox triage agent:** with a live inbox carrying many non-booking emails.

---

### 10. Deterministic tools and system components

| Component | Responsibility | Input → Output | Reads / writes | Depends on | R1? |
|---|---|---|---|---|---|
| Email intake (file loader) | Load the batch from `data/inbox/`. Parse headers and attachment references. Store the originals and checksums. | Files → `batch`, `email`, `attachment` records | W: emails, attachments | Filesystem | ✅ (a mailbox connector later) |
| Orchestrator | The state machine, phases, gates, policy, queue | Events → transitions | R/W: requests, events | Every service | ✅ |
| Shipment Reader (Claude text + vision) | Extract with sources | Email text or attachment → structured fields | W: field values (proposals) | Claude API key in `.env` | ✅ |
| Attachment Pre-processor | Type check, resizing, PDF page handling, flagging unsupported types | Bytes → model-ready blocks or a flag | R: attachments | Image library (option) | ✅ |
| Reconciler | Grounding, normalisation, email-vs-attachment comparison | Proposals → consolidated fields with review status | W: fields | — | ✅ |
| Account Matcher | Evidence-based matching with confidence | Sender, entity, location → candidates, evidence | R: accounts snapshot | `accounts.csv` (later `GET /accounts`) | ✅ |
| Rules Engine and DG scanner | SOP §1–§5. Hazard keyword and UN-number scan on raw text **and** attachment transcripts, **combined** with the LLM's `hazard_mentions` (either one triggers) | Consolidated request → check results with reasons | W: checks | SOP config (versioned) | ✅ |
| Duplicate Service | §9.6 | Request → none / possible / exact, with evidence | R: snapshot, ledger, batch | Existing bookings | ✅ |
| Notes Builder | SOP §7 notes text, with sources | Fields → `notes` string | — | — | ✅ |
| Question Drafter | Templates for missing or unclear fields | Missing list → questions | — | — | ✅ |
| RouteGrid Adapter, rate limiter, Submission Ledger | §9 | Approved request → final status | R/W: ledger, events | RouteGrid (fake in R1) | ✅ |
| Database and event log | Records and the append-only audit/trace | — | All | Embedded DB | ✅ |
| Queue / background worker | Phase C submission, check timers | — | Ledger | Can be an in-process loop in R1 | ✅ (in-process). An external queue later. |
| Review API and dashboard | Human views and actions | — | R/W via the orchestrator | — | ✅ |
| Evaluation runner and observability | Offline evaluations, metrics view | Gold set → scores | R: events | Fake RouteGrid | ✅ (basic) |

---

#### D-4. Agent vs deterministic tool vs human responsibility
```mermaid
flowchart TB
    subgraph LLM["AI: Shipment Reader"]
        L1[Classify email]
        L2[Extract fields from body]
        L3[Read attachments with vision]
        L4[Report hazard and urgency wording]
    end
    subgraph CODE["Deterministic code"]
        C1[Grounding, normalising, email vs attachment comparison]
        C2[Account matching]
        C3[SOP rules 1 to 7 + DG keyword scan]
        C4[Duplicate checks + ledger]
        C5[RouteGrid submit + check after 503]
        C6[State machine, permissions, audit]
    end
    subgraph HUMAN["People"]
        H1["Dispatcher: approve, correct, resolve conflicts,<br/>ask customer, decide possible duplicates and resubmits"]
        H2["Pieter: every escalation"]
        H3["Hannah: policy OD-01, targets"]
    end
    LLM -->|"proposals only"| CODE
    CODE -->|"decisions needing a person"| HUMAN
    HUMAN -->|"actions via Review API"| CODE
```

### 14. Dispatcher dashboard design

#### 14.1 Views
| View | Persona | Decision supported | Information shown | Actions | Audit |
|---|---|---|---|---|---|
| **V1 Morning overview** | Dispatcher, Hannah | "Where do I start?" | Batch status. The count in each state. Urgent items (pickup today or tomorrow). The data snapshot dates. | Open a queue filter | View events optional |
| **V2 Queue** | Dispatcher | Pick the next request | One row per request: customer, route, pickup date, **status badge**, reason, a "Needs you" marker | Open, filter, sort | — |
| **V3 Request detail** | Dispatcher (Pieter for escalations) | Approve, correct, reject, ask, escalate | **Left:** the original email (thread versions shown, the used one highlighted) and its attachments (image viewer, PDF page selector). **Right:** extracted fields, each with a **source badge** (`Email`, `slip-4821.png p.1`, `Corrected by …`), ⚠ conflicts shown side by side, `Check` badges on vision values. The account match with its evidence. The SOP checklist (✓ / ✗ / ? with plain reasons). The duplicate comparison table. Missing items and drafted questions. The notes preview. The RouteGrid status and evidence (`booking_id`, HTTP status, time). | Approve · Correct · Resolve conflict · Request info (copy questions) · Escalate · Reject | Every action recorded with its reason |
| **V4 Pieter's escalation queue** | Pieter | Decide each escalation | Every reason (e.g. "Lithium-ion UN 3481" + "25,400 kg > 24,000 kg"), urgency, pickup time, full request detail | Decide: release to booking (OD-02) · Decline · Note | Recorded |
| **V5 Uncertain outcomes** | Dispatcher | Resolve unknown RouteGrid results | Submitted body. Pre-submit snapshot. Check attempts and results. Candidate bookings. | Re-check · Mark confirmed with a booking ID · Approve resubmit (only after checks) | Recorded, **resubmits need a reason** |
| **V6 Activity / audit** | Dispatcher, Hannah, engineer (detailed) | "What happened and why?" | A timeline built from the events (§13). Engineers get the trace links. | Export | Read-only |
| **V7 Metrics** | Hannah | Is it working? | KPI, AI-quality and guardrail panels shown **separately** (S3) | — | — |

#### 14.2 Dashboard status → backend state
| Badge (plain language) | Backend state | Shown with |
|---|---|---|
| Reading… | `RECEIVED`, `PROCESSING` | — |
| Not a booking | `NOT_A_BOOKING` | Type (e.g. payment reminder), suggested recipient |
| Needs customer info | `NEEDS_INFORMATION` | Missing list, drafted questions |
| Needs your review | `DISPATCHER_REVIEW` | Reason code: account unclear / possible duplicate / email ≠ attachment / couldn't read / thread PO check |
| With Pieter | `ESCALATED` | All the reasons |
| Already booked | `ALREADY_BOOKED` | Existing booking ID and the fields that matched |
| Ready, approve? | `AWAITING_APPROVAL` | Summary and notes preview |
| Queued / Sending… | `READY_TO_SUBMIT`, `SUBMITTING` | `Retry-After` countdown if it's a `429` |
| ✅ Confirmed (RG-…) | `CONFIRMED` | `booking_id`, and "by check" if found after a `503` |
| ❌ Rejected, nothing booked | `REJECTED` | RouteGrid's reason in plain words |
| ⚠ Outcome unknown, don't rebook | `OUTCOME_UNCERTAIN`, `UNCERTAIN_NEEDS_DECISION` | Check status. **Never green or red.** |
| Closed | `CLOSED` | Who closed it and why |

#### 14.3 Text wireframe: V3 Request detail
```
┌ Email 09 · Customer F · Cologne → Strasbourg · Pickup Thu 17 Dec ─────── [Needs your review: check attachment values] ┐
│ ORIGINAL                               │ EXTRACTED                                         SOURCE                      │
│ From: [sender]  09:10                  │ Pickup     2026-12-17 08:00–12:00, Cologne DE     Email                       │
│ "...details are on the attached slip"  │ Delivery   2026-12-18, Strasbourg FR               Email (slip: city ✓)        │
│ [slip-4821.png  ▸ view]                │ Cargo      Corrugated cardboard cartons            slip-4821.png p1  [Check]   │
│                                        │ Pallets    11                                      slip-4821.png p1  [Check]   │
│                                        │ Gross kg   4,620   (net 4,345 / tare 275 ignored)  slip-4821.png p1  [Check]   │
│                                        │ Notes      Keep dry, tarpaulin trailer required    slip-4821.png p1            │
│                                        │ Reference  RP-OUT-…  (PO? needs a decision)        slip-4821.png p1            │
├────────────────────────────────────────┴──────────────────────────────────────────────────────────────────────────────┤
│ ACCOUNT  Customer F · High · exact sender ✓ entity ✓ city ✓          DUPLICATES  none found                         │
│ CHECKS   §1 ✓  §2 ✓  §3 ✓  §4 ✓ 4,620 ≤ 24,000  §5 ✓ no hazard terms  §6 ✓  §7 notes ready                          │
│ ROUTEGRID  Not submitted                                                                                              │
│ [Approve]  [Correct]  [Request info]  [Escalate to Pieter]  [Reject]                  Activity ▸ 6 events              │
└───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```
(See also the navigation diagram D-12.)

---
