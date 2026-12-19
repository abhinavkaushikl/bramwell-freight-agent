# Architecture decisions

> Architecture decision register (AD-xx). Implementation status: `../traceability/decision-log.md`.
>
> Source of truth: `../../Agent_architecture.md` – this file collects the relevant sections so each topic can be read on its own. If they differ, the source document wins.

### 18. Architecture decision register

| ID | Topic | Recommended option | Alternatives | Rationale / trade-offs | Owner | Status |
|---|---|---|---|---|---|---|
| AD-01 | Number of agents | **1 LLM agent** (Shipment Reader) + deterministic orchestrator and services | Specialist agents. LLM orchestrator. | Rules are fixed (S7), so the LLM only reads. Simplest and easiest to test. | Owner to confirm | Proposed |
| AD-02 | Approval mode | Policy switch. **Approval-first recommended for the pilot.** | Straight-through | The trust concern (S5). Pilot data can justify relaxing it later. | **Hannah** (OD-01) | **Open** |
| AD-03 | Extraction structure | Separate calls per source (body, each attachment) + deterministic reconciliation | One combined call | Clean provenance. Conflicts can't be silently merged. Costs slightly more. | Owner to confirm | Proposed |
| AD-04 | DG detection | Deterministic keyword/UN scan **and** the LLM's hazard mentions; either triggers. Negative mentions are escalated until Pieter decides. | LLM only. Keywords only. | Recall over precision for a "never" rule | Pieter (OD-09) | Proposed / Open |
| AD-05 | Account matching | Deterministic matching on exported account data, with the sender email as the main signal | `GET /accounts?query=` name search | The API is name-only and returns ineligible accounts (F-API-1), which conflicts with BR-013 | Tom (whether an email lookup exists) | Proposed |
| AD-06 | Checking after a `503` | `GET /bookings` + pre-submit snapshot + repeated checks, **a human approves a resubmit** | Blind retry (forbidden). Always manual. | Uses the documented API. Timing and reliability unknown. | **Tom** | **Open** (blocker for automatic resolution) |
| AD-07 | `429` | Honour `Retry-After`. Check before re-POST. | Re-POST directly | Doesn't depend on OD-04 | Tom (OD-04) | Proposed |
| AD-08 | Submission concurrency | One sequential worker, write-ahead ledger, unique fingerprint, shared rate limiter | A parallel submitter | No idempotency. 20 requests/min. | Owner to confirm | Proposed |
| AD-09 | Storage | Embedded SQLite | JSON files | Transactions and unique constraints. No external DB (S4). | Owner to confirm | Proposed |
| AD-10 | Stack | TypeScript, Node.js, React | Python + React | Suggested by the brief (S4) | Owner to confirm | Proposed |
| AD-11 | Model | Configurable. Chosen by the offline evaluations from the current Claude models. | A fixed model | Evidence over assumption | Owner to confirm | Proposed |
| AD-12 | Request reference in `notes` | Optional `[BF-REQ-…]` tag for exact matching on checks | No tag | Better checks after a `503`, but drivers see it | Hannah / Tom | Open |
| AD-13 | Customer questions and explanations | Deterministic templates | LLM drafting | Predictable. No new risk. | Owner to confirm | Proposed |
| AD-14 | Data freshness and ownership (accounts, bookings) | Snapshots with dates shown in R1. Live lookups later. | Live only | The sandbox isn't reachable (S5) | **Tom** | Open |
| AD-15 | Email intake | File-based in R1 | Mailbox connector | Matches the provided data | Tom | Proposed |
| AD-16 | Attachment-to-request mapping in multi-request emails | A human confirms when unclear | The LLM decides | Avoids attaching cargo data to the wrong truck | Owner to confirm | Proposed |
| AD-17 | PDF handling | Native `document` block, page-referenced prompts | Convert pages to images first | Native support confirmed (S23). Conversion is the fallback for oversized PDFs. | Owner to confirm | Proposed |
| AD-18 | "Gross" wording rule | Configurable: strict (ask the customer) or lenient (accept "kg") | — | Affects 5 of 9 emails | **Pieter** (OD-07) | Open |
| AD-19 | Escalation channel | A Pieter queue in the dashboard (no API assignment exists, F-API-8) | Email notification. RouteGrid assignment. | The only channel evidenced | Hannah / Tom (OD-02) | Open |
| AD-20 | Unsupported attachments | Flag for a human in R1 | Automatic conversion | Avoids silent data loss | Owner to confirm | Proposed |
| AD-21 | Sending customer data to the LLM provider | Follow Bramwell's processor policy. Minimise what's sent (only the email and its attachments). | — | Data protection | Hannah / Tom | Open |

---

### 17. Risks, dependencies, assumptions and open decisions

#### 17.1 New architecture risks (in addition to PRD R-01 to R-10)
| ID | Risk | Mitigation |
|---|---|---|
| R-A1 | Vision misreads a value (rotated, blurred or small images; S23 warns of this) | `read_status`, grounding against the transcript, the vision "Check" badge, E-05 robustness, the human gate G3 |
| R-A2 | The LLM fills in plausible values (hallucination) | Schema allows null, grounding check, E-16, a gate at review |
| R-A3 | Snapshot data is stale (a status changes after the export) | Show the snapshot dates. Live lookups later (AD-14). |
| R-A4 | `GET /bookings` is unreliable or late during the morning sync | A human decides after "not found". Questions to Tom (AD-06). |
| R-A5 | Prompt injection in an email or attachment | The Reader has no tools, output is checked, a human reviews (§13.3) |
| R-A6 | The 20 requests/min budget is used up by checks | A shared rate limiter. Checks are cheaper than POSTs. Monitor SR-4. |
| R-A7 | Customer data sent to the LLM provider without a policy | AD-21 (Hannah/Tom) |

#### 17.2 Dependencies
| ID | Dependency | Status |
|---|---|---|
| DEP-01 | RouteGrid API doc review | **Done in this task** (S8). Remaining gaps: required fields (OD-21), `429` saving behaviour (OD-04). |
| DEP-02 | A way to check after a `503` | **Partly addressed** by `GET /bookings` plus a snapshot. Tom must confirm its reliability and timing (AD-06). |
| DEP-03 | Sandbox access | Not available (S5) |
| DEP-04 | LLM provider key (`.env`) | Needed for Phase 2 |
| DEP-06/07 | Baselines (time study, RouteGrid history) | Hannah / Tom (S3) |
| DEP-08 | `warehouse-loading-slip-reference.webp` and `routegrid.md` | **Missing** from the project. Please provide them if they're meant to be reviewed. |
| DEP-09 | Anonymised historic emails to grow the evaluation set | Hannah (data approval) |

#### 17.3 Assumptions
| ID | Assumption |
|---|---|
| AS-1 | The `.txt` export format (headers, `Attachment:` line) is how R1 receives email. A real mailbox will need a connector. |
| AS-2 | Morning volume fits one sequential submitter at ≤ 20 requests/min. Each booking uses about 2 calls (snapshot GET + POST), plus checks. To be checked against real volumes. |
| AS-3 | `GET /bookings` returns bookings created through the API in the same form as they were submitted (the notes are comparable) |
| AS-4 | The Claude model chosen supports image and PDF input through the Messages API (confirmed for current models in S23). The deployment platform may limit how sources are passed (e.g. base64 only on some clouds). |

#### 17.4 Open decisions (from the sources, retained)
OD-01 (approval mode, **Hannah**) · OD-03/AD-06 (checking after a `503`, **Tom**) · OD-04 (`429` saving, Tom) · OD-02/AD-19 (escalation channel and whether Pieter can release a booking, Hannah/Tom) · OD-05/OD-17 (unknown or non-contact senders, Hannah/Pieter) · OD-06 (order of checks, Hannah/Pieter) · OD-07 ("gross" wording, **Pieter**) · OD-08 (unit conversion, Pieter) · OD-09 (negative DG mentions, Pieter) · OD-10 (duplicate definition, Hannah/Pieter) · OD-11 (weekend and past dates) · OD-12 (PO carry-over, dispatch reference) · OD-13 (non-booking routing) · OD-14 (group credit hold) · OD-15 (mandatory check of attachment values) · OD-16 (service area) · OD-19 (targets) · OD-21 (required fields / time window, Tom) · OD-22 (dispatcher permissions). The full list is in PRD §13.

---
