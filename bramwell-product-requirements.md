# Bramwell Freight: AI Booking Agent and Dispatcher Screen
## Product Requirements Document (PRD), v0.1

**Status:** Draft. Consolidated from discovery stages 01–03 in `bramwell-business-and-product-understanding.md` (the "discovery doc").
**Date:** 2026-12-19. **Inbox reference date:** Monday 2026-12-14.

### Requirement labels
| Label | Meaning |
|---|---|
| **[C] Confirmed** | Stated directly in a source: kickoff notes, Dispatch SOP, README or assignment brief |
| **[D] Draft (pending review)** | Inferred from documented evidence, mostly the source-data analysis. Needs stakeholder review. |
| **[P] Proposed** | Our recommendation. Not in any source. |
| **[OD] Open decision** | A stakeholder must decide (see §13) |

**Review status of earlier findings:** no discovery finding has yet been explicitly approved. Everything in the discovery doc is still *Draft (pending review)* and is kept here with its source references.

**Known gap:** `docs/routegrid-api.md` has **not** been reviewed yet. RouteGrid behaviour here comes only from Tom's kickoff warnings. Anything that depends on the API contract is marked as a dependency (DEP-01).

---

## 1. Executive summary

Bramwell Freight's dispatchers re-type booking emails into RouteGrid by hand every morning (07:00 to 09:30). This leads to missed driver notes and duplicate bookings. The first release delivers:

1. **A booking agent.** It reads each email in the morning inbox with an LLM, extracts the shipment details, and checks them against the Dispatch SOP, the customer accounts and the existing bookings. It then either prepares or submits a RouteGrid booking, or stops with a clear reason.
2. **A dispatcher screen.** For every email it shows what the agent read, which rules passed or blocked, where the agent stopped, whether RouteGrid actually confirmed a booking, and what the dispatcher should do next.

The product must never book the wrong truck, never book an escalation case automatically, never create a duplicate truck, and never report success when nothing was booked. *(kickoff-notes; ASSIGNMENT.md)*

**The main open decision (OD-01, Hannah):** should clean bookings go straight into RouteGrid, or wait for a dispatcher to approve them? This PRD specifies both options and doesn't choose.

## 2. Business context and problem statement

- Bramwell is a road-freight carrier. Shippers (customers) email the dispatch desk to request trucks. Dispatchers check the requests against the SOP and enter valid bookings into RouteGrid, the transport management system. *(README)*
- The assignment brief lists NL, DE, BE, FR and SE as the operating countries. The data also contains a DK delivery (RG-BK-2026-0410) and an FI account (RG-ACC-3071), so the service area is unconfirmed (OD-16). *(ASSIGNMENT.md; discovery §13.4)*
- **The problem:** manual re-typing is slow and error-prone. Busy dispatchers miss driver notes and enter jobs twice. Errors mean wasted trucks and angry customers. *(kickoff-notes, Hannah)*
- **The condition for trust:** dispatchers aren't developers and won't trust a black box. They must see what was checked, what failed and why the agent stopped. *(kickoff-notes, Hannah)*
- **The RouteGrid constraints:** *(kickoff-notes, Tom)*
  - `POST /bookings` has no idempotency key, so a repeated request creates a second truck.
  - A `503` during the morning sync may or may not have saved the booking.
  - `429` means the rate limit was hit.
  - The real sandbox isn't reachable, so v1 is built against the documented contract.

## 3. Users and stakeholder responsibilities

| Actor | Responsibilities in v1 | Source |
|---|---|---|
| **Dispatcher** (ops desk, not a developer) | Reviews each email's outcome. Corrects details, approves or rejects (if OD-01 requires approval). Asks customers for missing information. Investigates possible duplicates and uncertain RouteGrid outcomes. | kickoff-notes; SOP §3; [P] for the specific actions |
| **Pieter Vermeer**, senior dispatcher (`u_204`) | Receives every escalation: account not active, over 24,000 kg, dangerous goods. Decides what to do with them. These are never booked automatically. | SOP §1, §4, §5; kickoff-notes |
| **Hannah Lind**, Head of Dispatch | Owns the product outcome and the open business decisions | kickoff-notes |
| **Tom Novak**, IT | Owns the RouteGrid integration, the API contract and sandbox access | kickoff-notes |
| **AI booking agent** | Reads emails, extracts details, matches accounts, applies the SOP and duplicate checks, prepares bookings, and (depending on OD-01) submits them. Reports the true outcome. **Never** decides escalation cases, guesses missing values or reports unconfirmed success. | ASSIGNMENT.md; SOP; kickoff-notes |
| **Shipper (customer)** | Sends requests and answers follow-up questions | README |
| **Finance** | Sets credit hold. Possibly receives non-booking emails such as payment reminders (OD-13). | README; [D] |

**Who decides what** (confirmed by SOP and kickoff unless marked otherwise):
- **The agent never decides:** escalation cases, missing values or duplicates.
- **The dispatcher decides:** questions to customers (§3), and possible duplicates and uncertain outcomes [P].
- **Pieter decides:** anything escalated.

## 4. Goals, success measures and non-goals

### 4.1 Goals
| ID | Goal | Source |
|---|---|---|
| G-1 | Remove manual re-typing of morning booking emails | kickoff; ASSIGNMENT.md |
| G-2 | Zero missed driver notes, handling requirements or PO numbers on bookings | kickoff (Hannah); SOP §7 |
| G-3 | Zero duplicate trucks | kickoff (Hannah, Tom); SOP §6 |
| G-4 | Zero automatic bookings of escalation cases | kickoff (Hannah); SOP §1, §4, §5 |
| G-5 | Zero false "booked" messages | kickoff (Hannah) |
| G-6 | Every decision visible and explainable to a dispatcher | kickoff (Hannah); ASSIGNMENT.md |

### 4.2 Success measures (no numbers are invented; targets are an open decision, OD-19)
| ID | Measure | How it could be measured | Why it matters | Baseline / target |
|---|---|---|---|---|
| SM-1 | Duplicate bookings created by the product | Count RouteGrid bookings that match another on account, route, dates and load | Each one is a wasted truck (Tom, Hannah) | Baseline unknown. Target: OD-19. (G-3 says "zero".) |
| SM-2 | False "Confirmed" statuses | Compare screen statuses with what's actually in RouteGrid | The top trust concern (Hannah) | Target: OD-19 |
| SM-3 | Escalation cases submitted automatically | Count bookings where §1, §4 or §5 triggered but a submission happened without Pieter | A hard rule (SOP, kickoff) | Target: OD-19 |
| SM-4 | Notes completeness | Share of bookings whose notes contain every driver note, handling requirement and PO in the source email | The missed-note problem (Hannah) | Baseline unknown. Target: OD-19. |
| SM-5 | Extraction accuracy | Share of extracted fields the dispatcher had to correct | Shows whether the LLM step can be trusted | Target: OD-19 |
| SM-6 | Manual effort | Emails handled without re-typing, and dispatcher time per morning | The core business problem | Baseline unknown, not in the sources. Target: OD-19. |
| SM-7 | Time to resolve uncertain outcomes | Time from a `503` to a verified status | Morning sync instability (Tom) | Target: OD-19 |

*The full metric definitions, formulas, data sources, baselines and tiers (KPI / guardrail / supporting) are in the separate file **`bramwell-success-metrics.md`**.*

### 4.3 Non-goals for v1
| ID | Non-goal | Basis |
|---|---|---|
| NG-1 | Connecting to the live RouteGrid sandbox | kickoff (Tom): not open to outside networks yet [C] |
| NG-2 | Making escalation decisions for Pieter (e.g. splitting overweight loads, approving dangerous goods) | SOP §4, §5; kickoff [C] |
| NG-3 | Replying to customers automatically | Not in the sources. SOP §3 says a *dispatcher* replies. [D] |
| NG-4 | Handling finance or payment emails | Out of the booking scope (email 05) [D] |
| NG-5 | External databases or cloud setup | ASSIGNMENT.md [C] |

## 5. Scope and assumptions

### 5.1 First-release scope [C unless marked]
- Processing the nine-email Monday inbox (`data/inbox/`, including attachments [D]) *(ASSIGNMENT.md)*
- Checks against `docs/dispatch-sop.md`, `data/accounts.csv` and `data/existing-bookings.json` *(ASSIGNMENT.md)*
- A local RouteGrid client that follows `docs/routegrid-api.md` *(ASSIGNMENT.md; kickoff)*
- A dispatcher screen showing what was read, the checks, where the agent stopped, and the next step *(ASSIGNMENT.md)*
- Automated tests or checks for the most important behaviour *(ASSIGNMENT.md)*

### 5.2 Assumptions (kept as assumptions, not requirements)
| ID | Assumption | Status |
|---|---|---|
| A1 | The operating countries are NL, DE, BE, FR and SE | **Contradicted by the data** (DK booking, FI account). Unresolved (OD-16). |
| A2 | `existing-bookings.json` is the reference for duplicate checks | Supported by SOP §6. Draft. |
| A3 | Approval before booking fits Hannah's trust concerns best | **Recommendation only.** Not a decision (OD-01). |
| A4 | A `429` response means nothing was saved, so retrying is safe | **Unverified.** Depends on the API doc (OD-04, DEP-01). |
| A5 | The extraction step (LLM) can make mistakes. Its output is checked by the SOP rules and shown to a dispatcher, not trusted blindly. | Proposed [P] |

## 6. End-to-end product workflow

1. **Email intake:** read each email and any referenced attachments. Classify it as a booking request or not. *(FR-001–004)*
2. **Account identification:** match the account from the sender address, legal entity and location, and show the evidence. *(FR-010–015)*
3. **Shipment extraction:** use the latest version of a thread, split multi-truck emails, and normalise dates and weights while keeping the original wording. *(FR-005–007)*
4. **SOP validation:** check account status (§1), required fields and dates (§2/§3), weight (§4) and dangerous goods (§5). Show every failing reason. *(FR-014–034)*
5. **Duplicate check:** compare against existing bookings and earlier submissions (§6). *(FR-040–045)*
6. **Notes:** assemble driver notes, handling requirements and PO (§7). *(FR-050–052)*
7. **Human decision:** a dispatcher reviews or approves, or the booking goes straight through. **Which one is OD-01.** Escalations always go to Pieter. *(FR-060–067)*
8. **RouteGrid submission:** submit once, then record the true outcome: Confirmed, Failed or Outcome uncertain. *(FR-070–076)*
9. **Outcome and audit trail:** show a final status, the reasons and the next step, and record everything. *(FR-080–082)*

See diagram V-1 (§15).

## 7. Functional requirements

### 7.1 Email and shipment intake
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-001 | The agent processes every email in `data/inbox/` and produces a separate, visible outcome for each one | [C] | ASSIGNMENT.md |
| FR-002 | The agent uses an LLM to read each email and extract the shipment details | [C] | ASSIGNMENT.md |
| FR-003 | The agent reads attachments an email refers to (e.g. a loading-slip image) and records which values came from an attachment | [D] | email-09, slip-4821.png |
| FR-004 | The agent classifies each email as a booking request or not. A non-booking email creates no booking, has its type shown, and is routed to a person. | [D] | email-05 |
| FR-005 | In an email thread, the agent uses the latest instruction. Values from earlier messages are used only where the latest message carries them forward, and are marked as coming from an earlier message. | [D] | email-03 |
| FR-006 | An email asking for several trucks becomes separate booking requests, each checked on its own | [D] | email-02 |
| FR-007 | Dates are normalised to `YYYY-MM-DD` and weights to kg. The original wording is shown next to the normalised value. Whether conversion is allowed is OD-08. | [D] | SOP §2; email-06, email-08 |

### 7.2 Account matching and status
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-010 | Each booking request is matched to one account in `accounts.csv` | [C] | SOP §1 |
| FR-011 | Matching uses the sender email address, the legal entity in the signature and the location. **The company name alone is never enough.** | [D] | discovery §13.2 (Kestrel and Veldman pairs) |
| FR-012 | The screen shows the matched account, a confidence level and the evidence for the match | [D] | kickoff (transparency); discovery §13.3 |
| FR-013 | If no account matches, or more than one could, the agent does not book and holds the request for a dispatcher. The final routing is OD-05. | [D] | SOP §1 is silent (S1) |
| FR-014 | Bookings are made only for accounts with status `active` | [C] | SOP §1 |
| FR-015 | Accounts on `credit_hold` or `inactive` are not booked and are escalated to Pieter Vermeer (`u_204`) | [C] | SOP §1; kickoff |

### 7.3 Required fields, dates and weight
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-020 | A booking can go ahead only when it has all of these: account, pickup address, pickup date, delivery address, delivery date, cargo description, pallet count and gross weight in kg | [C] | SOP §2 |
| FR-021 | Dates are `YYYY-MM-DD`, and the delivery date is on or after the pickup date | [C] | SOP §2 |
| FR-022 | If a required detail is missing or unclear, the agent doesn't guess or book. It flags the request so a dispatcher can ask the customer. | [C] | SOP §3 |
| FR-023 | For a flagged request, the agent drafts the specific questions for the customer, one per missing or unclear item | [D] | SOP §3 ("specific questions"); email-04 |
| FR-024 | Contradictory details, and a delivery date before the pickup date, are treated as "unclear" under §3 | [D] | SOP §2/§3 (S8) |

### 7.4 Escalation rules
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-030 | Gross weight over 24,000 kg is not booked and is escalated to Pieter (`u_204`). Exactly 24,000 kg is allowed. | [C] | SOP §4; kickoff |
| FR-031 | Any shipment mentioning dangerous goods, ADR, a UN hazard code or lithium batteries is not booked automatically and is escalated to Pieter (`u_204`) | [C] | SOP §5; kickoff |
| FR-032 | When several rules fail, every failing reason is recorded and shown, not only the first | [D] | email-06 (§4 + §5) |
| FR-033 | Urgency wording ("URGENT", "ASAP") never overrides any rule. It is shown with the escalation. | [D] | email-07 |
| FR-034 | The dangerous-goods check covers the email body and attachments. How to treat negative mentions ("non-hazardous") is OD-09. | [P] | SOP §5 (S5); slip-4821 |

### 7.5 Duplicate prevention
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-040 | Before creating a booking, the agent checks the existing bookings | [C] | SOP §6 |
| FR-041 | The duplicate check compares account, pickup address and date, delivery address and date, and cargo, pallets and weight, allowing for harmless differences in how addresses are written (e.g. "Gewerbestr." = "Gewerbestrasse"). The screen shows which fields matched and the existing booking ID. | [D] | discovery §15; email-08 |
| FR-042 | An exact match is not booked. The status is "Already booked", with the existing RouteGrid booking ID. | [D] | email-08 vs RG-BK-2026-0411. Outcome not defined in SOP (OD-10). |
| FR-043 | A partial or possible match is held for a dispatcher to decide | [P] | OD-10 |
| FR-044 | The same account and pickup address alone are **not** treated as a duplicate | [D] | emails 01, 02, 04 vs existing bookings |
| FR-045 | The product never submits the same booking request to RouteGrid twice. This covers re-running the inbox and retries. Bookings the product has already submitted count as existing bookings. | [C] (need) | kickoff (Tom 1, 2); SOP §6 |

### 7.6 Booking notes
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-050 | The booking `notes` field contains every driver note, handling requirement and customer PO number in the request | [C] | SOP §7 |
| FR-051 | The screen shows where each note item came from (email text, an earlier message in the thread, or an attachment) | [D] | emails 03, 09 |
| FR-052 | A PO carried over from an earlier message in a thread, or a reference that might be a PO (e.g. a slip's "dispatch reference"), is shown to the dispatcher for confirmation | [D] | email-03 (PO-88412), slip-4821 (RP-OUT-2026-1217-B); OD-12 |

### 7.7 Dispatcher review and oversight
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-060 | For every email, the dispatcher can see the original email and attachments, the extracted details, every check and its result, the outcome and the next step | [C] | ASSIGNMENT.md; kickoff |
| FR-061 | The dispatcher can correct extracted details before submission, and every check runs again after a correction | [P] | OD-22 |
| FR-062 | The dispatcher can approve a "Ready" booking for submission (needed if OD-01 is approval-first) | [P] | OD-01 |
| FR-063 | The dispatcher can reject a request, with a reason. Nothing is submitted. | [P] | OD-22 |
| FR-064 | The dispatcher can mark a request "Waiting for customer" and copy the drafted questions | [P] | SOP §3 |
| FR-065 | The dispatcher can escalate any request to Pieter, with a reason | [P] | kickoff |
| FR-066 | Requests escalated under §1, §4 or §5 are never submitted automatically, whichever OD-01 option is chosen | [C] | kickoff ("Never book those automatically"); SOP §5 |
| FR-067 | Submission of clean bookings follows the OD-01 decision. Until it is made, both modes stay possible (approval-first, or straight-through). | [P] | kickoff "Open" |

### 7.8 RouteGrid submission and truthful status
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-070 | Bookings are submitted through a local client that follows `docs/routegrid-api.md` | [C] | ASSIGNMENT.md; kickoff (Tom) |
| FR-071 | A booking shows as "Confirmed" **only** when RouteGrid returns a successful response that identifies the booking. Any other outcome is never shown as success. | [C] (need); response detail per DEP-01 | kickoff (Hannah) |
| FR-072 | On `429`, the request is held and resubmitted only after the rate limit clears, and only if `429` is confirmed to mean nothing was saved. Until then it shows as "Pending". | [P] | kickoff (Tom 2); OD-04 |
| FR-073 | On `503`, or any timeout where the booking may have been saved, the status is **"Outcome uncertain"**. Nothing is resubmitted until the product or a dispatcher has checked whether the booking exists in RouteGrid. How to check is OD-03 / DEP-02. | [C] (need) | kickoff (Tom 1, 2) |
| FR-074 | Validation errors and other rejected submissions show "Failed" with RouteGrid's reason in plain language and a note that nothing was booked. The dispatcher can correct and resubmit. | [P] | DEP-01 |
| FR-075 | Submissions are sent one at a time or rate-limited, to avoid `429` during the morning window | [P] | kickoff (Tom 2) |
| FR-076 | The RouteGrid client can be swapped for the real sandbox later without changing business behaviour | [C] | kickoff (Tom) |

### 7.9 Audit trail and visible outcome
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-080 | For every email the product records: what was read, the extracted values, each check with its result and reason, the outcome, every RouteGrid attempt and its response | [C] (need) | kickoff ("see what the agent checked, what failed and why it stopped") |
| FR-081 | Every email shows a plain-language next step and who is responsible for it | [C] | ASSIGNMENT.md ("what to do next") |
| FR-082 | Every dispatcher action (correct, approve, reject, escalate, resolve) is recorded with the person and time | [P] | — |

## 8. Business rules and validation

| ID | Rule | Outcome | Label | Source |
|---|---|---|---|---|
| BR-001 | Only `active` accounts may be booked | Proceed | [C] | SOP §1 |
| BR-002 | `credit_hold` or `inactive` account | Don't book. Escalate to Pieter (`u_204`). | [C] | SOP §1 |
| BR-003 | Required fields: account, pickup address and date, delivery address and date, cargo description, pallet count, gross weight (kg) | Must all be present | [C] | SOP §2 |
| BR-004 | Dates are `YYYY-MM-DD`. Delivery date ≥ pickup date. | Otherwise BR-005 applies | [C] | SOP §2 |
| BR-005 | Any required detail missing or unclear | Don't guess, don't book. Flag for a dispatcher to ask the customer specific questions. | [C] | SOP §3 |
| BR-006 | Gross weight > 24,000 kg (≤ 24,000 kg is allowed) | Don't book. Escalate to Pieter. | [C] | SOP §4 |
| BR-007 | Mentions dangerous goods, ADR, a UN hazard code or lithium batteries | Never book automatically. Escalate to Pieter. | [C] | SOP §5 |
| BR-008 | Check existing bookings before creating one | Don't book the same truck twice | [C] | SOP §6 |
| BR-009 | Notes include driver notes, handling requirements and any customer PO | Required on every booking | [C] | SOP §7 |
| BR-010 | Hazardous, overweight and credit-hold cases are never booked automatically | Go to Pieter | [C] | kickoff (Hannah) |
| BR-011 | `POST /bookings` has no idempotency key, so never resend a booking without proof it wasn't saved | No duplicate trucks | [C] | kickoff (Tom 1) |
| BR-012 | After `503`, check whether the booking exists before any resubmission | Outcome uncertain until checked | [C] (need) | kickoff (Tom 2) |
| BR-013 | Account matching never relies on the company name alone | Ambiguous match means don't book | [D] | discovery §13.2 |
| BR-014 | In a thread, the latest instruction wins | Book one request only | [D] | email-03 |
| BR-015 | One email can contain several separate bookings | Each is checked on its own | [D] | email-02 |
| BR-016 | Non-booking emails create no booking | Route to a person | [D] | email-05 |

**Order of checks when several apply:** the SOP doesn't set one (OD-06). Requirement FR-032 makes sure all the reasons are shown, whatever order is chosen.

## 9. Exception and failure handling

**Retry safety key:** **Safe** = cannot create a duplicate · **Unsafe** = could create a duplicate · **Investigate** = check RouteGrid first · **n/a** = nothing is submitted.

| ID | Trigger | Agent behaviour | Dispatcher / Pieter action | Customer follow-up | Status and explanation shown | Retry | Ref |
|---|---|---|---|---|---|---|---|
| EX-01 | Required detail missing or unclear (e.g. email 04: no delivery address or date) | Don't book. List each missing or unclear item and draft questions. | Dispatcher sends the questions | **Yes**: specific questions | "Needs customer info: delivery address and delivery date missing" | n/a | FR-022/023, BR-005 |
| EX-02 | Contradictory details, or several versions in a thread | Use the latest version (FR-005). If it's still contradictory, treat it as unclear. | Dispatcher confirms values carried over (e.g. PO) | Only if still unclear | "Ready, check carried-over PO" or "Needs customer info: conflicting dates" | n/a | FR-005, FR-024 |
| EX-03 | No matching account, or more than one could match | Don't book. Show the candidates and the evidence. | Dispatcher identifies the account (routing is OD-05) | Possibly | "Account unclear: sender not linked to one account" | n/a | FR-013 |
| EX-04 | Account is `credit_hold` or `inactive` (email 07) | Don't book. Escalate. | **Pieter** decides | Owner to confirm (Pieter) | "Escalated to Pieter: account on credit hold" (plus urgency, if any) | n/a | FR-015, BR-002 |
| EX-05 | Gross weight > 24,000 kg (email 06) | Don't book. Escalate. | **Pieter** decides (e.g. a split is his call, OD-24) | Owner to confirm (Pieter) | "Escalated to Pieter: 25,400 kg exceeds the 24,000 kg truck limit" | n/a | FR-030, BR-006 |
| EX-06 | Dangerous goods, ADR, UN code or lithium (email 06) | Never book automatically. Escalate. | **Pieter** decides | Owner to confirm (Pieter) | "Escalated to Pieter: lithium-ion batteries (UN 3481)" | n/a | FR-031, BR-007 |
| EX-07 | Several triggers (email 06) | Record and show **all** of them | Pieter | — | All the reasons together | n/a | FR-032 |
| EX-08 | Exact duplicate of an existing booking (email 08) | Don't book | Dispatcher may tell the customer the existing ID (who replies is OD-10) | Optional: send the existing reference | "Already booked as RG-BK-2026-0411: matched on account, route, dates, load" | Unsafe | FR-042 |
| EX-09 | Possible duplicate (partial match, or versions in a thread) | Hold. Show the matching fields side by side. | Dispatcher decides | Possibly | "Possible duplicate: check before booking" | Investigate | FR-043 |
| EX-10 | Not a booking request (email 05) | No booking. Show the email type. | Route to a person (finance), OD-13 | No | "Not a booking: payment reminder" | n/a | FR-004 |
| EX-11 | Key details only in an attachment (email 09), or an unreadable attachment | Extract from the attachment and mark the source. If it can't be read, treat as EX-01. | Dispatcher checks the values against the attachment (OD-15) | Only if unreadable | "Ready: cargo, pallets and weight read from the loading slip, please check" | n/a | FR-003 |
| EX-12 | RouteGrid `429` (rate limited) | Hold, wait and resubmit once the limit clears, **only if** `429` is confirmed as "not saved" (OD-04) | None, unless it persists | No | "Pending: RouteGrid busy, will retry" | Safe *if* OD-04 confirms. Otherwise Investigate. | FR-072, FR-075 |
| EX-13 | RouteGrid `503` or timeout, so the booking may or may not be saved | **Never resubmit blindly.** Mark the outcome uncertain and check whether the booking exists (method: OD-03 / DEP-02). | Dispatcher checks or confirms before any resubmission | Not until resolved | "Outcome uncertain: RouteGrid did not answer. The booking may or may not exist. Do not rebook until checked." | **Unsafe** without checking. Investigate. | FR-073, BR-011/012 |
| EX-14 | Validation error from RouteGrid | Record "Failed" with the plain-language reason. Nothing was booked. | Dispatcher corrects and resubmits | Possibly | "Failed: RouteGrid rejected the booking (reason…). Nothing booked." | Safe after correction (pending DEP-01) | FR-074 |
| EX-15 | Other failed submission (unexpected error) | If it's unclear whether the booking was saved, treat it as EX-13. Otherwise EX-14. | Dispatcher | — | "Failed" or "Outcome uncertain" | Investigate | FR-071, FR-073 |
| EX-16 | LLM extraction fails or is low-confidence | Don't book. Hold for the dispatcher. | Dispatcher reads the email | Possibly | "Could not read this email reliably: please review" | n/a | [P], A5 |

## 10. Dispatcher experience and human oversight

The dispatcher must be able to see, for each email (no screen design implied):

| Need | Content | Ref |
|---|---|---|
| The original email | Full text plus attachments, as received | FR-060 |
| Extracted details | Every field from SOP §2, plus notes and PO. The original wording next to normalised values. Where each value came from. | FR-007, FR-051 |
| Account match | The matched account, its status, confidence and evidence (sender, entity, location) | FR-012 |
| SOP checks | One line per rule (§1–§7): pass, fail or needs clarification, with a reason in plain language | FR-080 |
| Duplicate check | Result (none, possible, exact), the matched fields and the existing booking ID | FR-041 |
| Missing information | The list of missing or unclear items and the drafted customer questions | FR-023 |
| Stop / escalation | Why the agent stopped, and who is responsible (dispatcher or Pieter `u_204`) | FR-081 |
| Submission state | See below | FR-071–074 |
| Next step | One plain-language instruction | FR-081 |
| History | Every agent step and human action, with times | FR-080, FR-082 |

**Proposed submission states [P]:**

| State | Meaning |
|---|---|
| **Not submitted** | Nothing has been sent to RouteGrid. This applies to every stopped, escalated or held request. |
| **Pending** | Being submitted, or waiting on a `429` |
| **Confirmed** | RouteGrid confirmed it and returned a booking ID |
| **Failed** | RouteGrid rejected it. Nothing was booked. |
| **Outcome uncertain** | It may or may not be in RouteGrid. **Shown as neither success nor failure**, and must be checked before anything else happens. |

**Proposed processing outcomes [D/P]:** Ready for review · Needs customer info · Escalated to Pieter · Already booked · Possible duplicate · Account unclear · Not a booking.

**Dispatcher actions [P], each subject to OD-01 and OD-22:** review, correct, approve, reject, request information, escalate, and resolve an uncertain outcome.

## 11. Non-functional requirements

| ID | Requirement | Label | Source |
|---|---|---|---|
| NFR-001 | **Truthful status:** the product never shows a booking as confirmed unless RouteGrid confirmed it, and never shows an uncertain outcome as success or failure | [C] | kickoff (Hannah) |
| NFR-002 | **Transparency:** every outcome can be explained by the checks shown. There is no hidden decision. | [C] | kickoff (Hannah) |
| NFR-003 | **Duplicate safety:** at most one RouteGrid submission per booking request, unless it's been checked that no booking exists | [C] | kickoff (Tom) |
| NFR-004 | **Safe by default:** when anything is uncertain (extraction, account, rule), stop and involve a person rather than book | [C] | SOP §3 ("do not guess") |
| NFR-005 | **Usable by non-developers:** plain-language reasons, with raw error codes never the only explanation | [C] | kickoff; README |
| NFR-006 | **Resilience:** RouteGrid `503`s and `429`s in the morning window are handled without losing work or creating duplicates | [C] | kickoff (Tom) |
| NFR-007 | Runs locally, with no external database or cloud setup | [C] | ASSIGNMENT.md |
| NFR-008 | LLM API keys are kept in `.env` and never committed | [C] | ASSIGNMENT.md; README |
| NFR-009 | Follows the documented RouteGrid contract, so the real sandbox can be plugged in later | [C] | kickoff (Tom) |
| NFR-010 | The audit record is kept and can be reviewed after the morning run. The retention period is OD-23. | [P] | — |
| NFR-011 | The morning inbox is processed quickly enough to fit the 07:00–09:30 window (no target set, OD-19) | [P] | kickoff (window) |
| NFR-012 | LLM output is treated as untrusted. Rule checks and dispatcher review stand between extraction and booking. | [P] | A5 |

## 12. Risks, dependencies and constraints

### 12.1 Risks
| ID | Risk | Impact | Mitigation (requirement) |
|---|---|---|---|
| R-01 | A duplicate truck after an uncertain `503` and a blind retry | Wasted truck, cost | FR-073, BR-011/012 |
| R-02 | A false "booked" status | Customer let down, trust lost | FR-071, NFR-001 |
| R-03 | Wrong account from similar names (Kestrel and Veldman pairs) | Booking for a blocked account, or a valid one wrongly blocked | FR-011, BR-013 |
| R-04 | LLM misreads a value (date, weight, address) | Wrong truck | FR-060/061, NFR-012, OD-01 |
| R-05 | Using an out-of-date version from a thread (email 03: Lyon vs Lille) | Wrong destination | FR-005 |
| R-06 | Hazard or weight wording missed (e.g. weight in tonnes, attachments) | Dangerous goods booked automatically | FR-031, FR-034, FR-007 |
| R-07 | Merging or deduplicating legitimate multi-truck requests (email 02) | A truck missing | FR-006, FR-044 |
| R-08 | Booking from non-booking emails (email 05) | A phantom truck | FR-004 |
| R-09 | Strict "gross weight" wording blocks most real emails (SD1) | Low automation, frustration | OD-07 |
| R-10 | Urgency pressure bypassing a credit hold (email 07) | Credit risk | FR-033 |

### 12.2 Dependencies
| ID | Dependency | Owner |
|---|---|---|
| DEP-01 | **Review of `docs/routegrid-api.md`** (request fields, success response, error responses, limits). Not yet done. | Us, then confirm with Tom |
| DEP-02 | **A way to check, after an uncertain `503`, whether a booking exists** (e.g. a lookup endpoint) | Tom |
| DEP-03 | RouteGrid sandbox access (not available in v1) | Tom |
| DEP-04 | An LLM provider and API key | Us (ASSIGNMENT.md) |
| DEP-05 | Stakeholder answers on the open decisions (§13) | Hannah, Pieter, Tom |

### 12.3 Constraints [C]
- There is no idempotency key on `POST /bookings`. *(kickoff)*
- `503`s and `429`s happen during the morning sync window. *(kickoff)*
- v1 works only from the exported files: accounts, existing bookings and the API doc. *(kickoff)*
- It runs locally, with no external database or cloud. *(ASSIGNMENT.md)*

## 13. Open decisions for stakeholders

| ID | Decision | Why it matters | Owner | Discovery ref |
|---|---|---|---|---|
| **OD-01** | **Straight-through booking of clean bookings, or dispatcher approval first?** | The central trade-off between speed and risk. It shapes FR-062/067 and the sequence (V-4). | **Hannah** | D1, A3, C4 |
| **OD-03** | **How do we check whether a booking was saved after a `503`?** | Without this, uncertain outcomes can only be resolved by hand | **Tom** | D2 |
| OD-04 | Does `429` guarantee nothing was saved? | Decides whether retrying is safe | Tom | — |
| OD-02 | How do escalations reach Pieter: on the screen, email, or assignment in RouteGrid (`u_204`)? | Escalation must actually reach him | Hannah (+ Tom for RouteGrid) | D3, S12 |
| OD-05 | Handling of unknown or ambiguous senders and accounts | No SOP rule covers it | Hannah / Pieter | S1, S2 |
| OD-06 | Order of checks when several triggers apply (e.g. escalate vs ask the customer first) | Affects who acts first | Hannah / Pieter | S3 |
| OD-07 | Is a weight given as "X kg" (without "gross") accepted as gross? | Most real emails don't say "gross" | **Pieter** | SD1, Q-D1 |
| OD-08 | Can units be converted (tonnes to kg)? Net vs gross? | §2 requires kg | Pieter | S4, Q-D2 |
| OD-09 | Do negative mentions ("non-hazardous", "non-ADR") or "batteries" without "lithium" trigger §5? Do attachments count? | Avoid missing or over-escalating hazards | Pieter | S5 |
| OD-10 | The duplicate definition, how to handle possible duplicates, and who replies to the customer about one | SOP §6 doesn't define it | Hannah / Pieter | S6, Q-D10 |
| OD-11 | Dates in the past, same-day and weekend (e.g. Sat 2026-12-19 in email 03) | No lead-time rule | Hannah / Pieter | S7, Q-D6 |
| OD-12 | PO carry-over in threads. Is a slip's "dispatch reference" a PO? | SOP §7 notes completeness | Hannah | Q-D5, Q-D8 |
| OD-13 | Routing of non-booking emails. Is email 05 legitimate? | Out of booking scope, possibly suspicious | Hannah / finance | Q-D3, Q-D4 |
| OD-14 | Does a credit hold on a holding company apply to its subsidiaries (Veldman 3020 → 3021)? | Credit risk | Owner to confirm (Hannah / finance) | Q-D7 |
| OD-15 | Must a dispatcher always check values taken from attachments? | Image extraction risk | Hannah | Q-D9 |
| OD-16 | Service area: which countries? (DK and FI appear in the data) | Scope of valid bookings | Hannah | C1, C6, Q-D12 |
| OD-17 | Are senders at a customer domain who aren't the account contact trusted for bookings? | Account matching | Hannah | Q-D14 |
| OD-18 | Who replies to customers (questions, confirmations, references)? | No automatic replies in v1 (NG-3) | Hannah | Q3, Q4 |
| OD-19 | Targets for the success measures SM-1 to SM-7 | No baselines in the sources | Hannah | — |
| OD-20 | Is there a pallet limit per standard truck? | §4 defines a truck only by weight | Pieter | S10 |
| OD-21 | Is a pickup time window required? (missing in emails 02 and 04) | Affects the required fields | Tom (via the API doc) / Hannah | Q-D11 |
| OD-22 | What can dispatchers correct or override, and who can approve? | Defines FR-061 to FR-065 | Hannah | Q7 |
| OD-23 | How long the audit record is kept | NFR-010 | Owner to confirm | — |
| OD-24 | Are overweight loads split, and who decides? | §4 escalation follow-up | Pieter | S13 |
| OD-25 | When exactly is the morning sync window? | Planning submissions | Tom | Q5 |

## 14. Acceptance criteria

Scenario ACs use the Monday inbox. "No submission" means the RouteGrid client receives no create-booking request for that item.

| ID | Given / When / Then | Verifies |
|---|---|---|
| AC-001 | Email 01 → outcome **Ready**. All §2 fields extracted (pickup 2026-12-16, delivery 2026-12-17, 12 pallets, 8,400 kg). Notes include "tail lift required at delivery". | FR-020, FR-050 |
| AC-002 | Email 02 → **two separate** requests (Frankfurt: 14 pallets, 9,800 kg; Brussels: 10 pallets, 7,000 kg). Neither is marked a duplicate of the other. | FR-006, FR-044 |
| AC-003 | Email 03 → **one** request: pickup 2026-12-18 at Antwerp, delivery 2026-12-19 at Lille. Lyon and the earlier dates aren't used. Notes include the gate-PIN instruction. PO-88412 is shown as carried over from an earlier message, for confirmation. | FR-005, FR-050, FR-052 |
| AC-004 | Email 04 → **Needs customer info**. The missing items listed are the delivery address and delivery date, with drafted questions. No submission. | FR-022, FR-023 |
| AC-005 | Email 05 → **Not a booking**. No submission. The invoice's past transports aren't turned into requests. | FR-004 |
| AC-006 | Email 06 → **Escalated to Pieter (`u_204`)**, showing **both** reasons: lithium-ion / UN 3481, and 25,400 kg > 24,000 kg. No submission. | FR-030, FR-031, FR-032 |
| AC-007 | Email 07 → **Escalated to Pieter**: account RG-ACC-3052 is on credit hold. The urgency is shown. No submission. | FR-015, FR-033 |
| AC-008 | Email 08 → **Already booked as RG-BK-2026-0411**, with the matched fields shown. No submission. | FR-041, FR-042 |
| AC-009 | Email 09 → **Ready**, with cargo "corrugated cardboard cartons", 11 pallets and 4,620 kg gross, all marked as from slip-4821. Notes include "Keep dry: tarpaulin trailer required". Not escalated for dangerous goods. | FR-003, FR-050, FR-051 |
| AC-010 | Account matching: emails 03 and 05 are never matched to RG-ACC-3020 (Holding, credit_hold). Emails 01, 02 and 08 match RG-ACC-3011, not 3012. Each match shows its evidence. | FR-011, FR-012 |
| AC-011 | Weight boundary (test case): 24,000 kg gross passes §4, and 24,001 kg is escalated | FR-030 |
| AC-012 | Date rule (test case): a delivery date before the pickup date is not booked and is flagged as unclear | FR-021, FR-024 |
| AC-013 | Account status (test case): a request from an `inactive` account (e.g. RG-ACC-3012) is escalated to Pieter and not submitted | FR-015 |
| AC-014 | Unknown sender (test case): an email from an address and domain not in `accounts.csv` gets **Account unclear** and isn't submitted, even if it names a known company | FR-011, FR-013 |
| AC-015 | `503` (simulated): the status is **Outcome uncertain**, never Confirmed or Failed. No automatic resubmission. Resubmission is allowed only after it's been checked that no booking exists. | FR-073, NFR-001, NFR-003 |
| AC-016 | `429` (simulated): the status is **Pending**, not Failed or Confirmed. Exactly one booking exists once it succeeds. | FR-072, FR-075 |
| AC-017 | Validation error (simulated): the status is **Failed** with a plain-language reason. No booking ID is shown as confirmed. | FR-074, FR-071 |
| AC-018 | **Confirmed** is shown only together with the RouteGrid booking ID returned by the client | FR-071, NFR-001 |
| AC-019 | Re-run: processing the same inbox twice creates no extra RouteGrid bookings | FR-045, NFR-003 |
| AC-020 | Escalated items (AC-006, AC-007, AC-013) are never submitted in **either** OD-01 mode | FR-066, BR-010 |
| AC-021 | Every email shows its checks (pass, fail, needs clarification, with reasons), its outcome and a next step | FR-060, FR-080, FR-081 |
| AC-022 | If a dispatcher corrects a value, every check runs again, and the action is recorded with the person and time | FR-061, FR-082 |

Overall expected result for the Monday inbox:
- **5 bookings ready** (01, 02 × 2, 03, 09)
- **1 needs customer info** (04)
- **2 escalated** (06, 07)
- **1 already booked** (08)
- **1 not a booking** (05)

## 15. Visual diagrams

### V-1. End-to-end workflow
```mermaid
flowchart TD
    A[Booking email arrives] --> B{Booking request?}
    B -->|No| NB[Not a booking: route to a person]
    B -->|Yes| C[Identify account and show evidence]
    C --> D[Extract shipment details<br/>latest thread version, split multi-truck]
    D --> E{SOP checks §1 to §5}
    E -->|Account not active, over 24,000 kg,<br/>or dangerous goods| P[Escalate to Pieter u_204<br/>never booked automatically]
    E -->|Missing or unclear| Q[Needs customer info<br/>dispatcher asks specific questions]
    E -->|All pass| F{Duplicate check §6}
    F -->|Exact match| DUP[Already booked: show existing ID]
    F -->|Possible match| INV[Dispatcher investigates]
    F -->|No match| G{"OPEN DECISION OD-01<br/>approval or straight-through?"}
    G -->|Option A| H[Dispatcher reviews and approves]
    G -->|Option B| S
    H --> S[Submit to RouteGrid once]
    S --> O{RouteGrid outcome}
    O -->|Success with booking ID| OK[Confirmed]
    O -->|Rejected| FL[Failed: nothing booked]
    O -->|503 or timeout| UN[Outcome uncertain: check before any rebooking]
    O -->|429| PD[Pending: wait, then retry if safe OD-04]
    OK --> L[Audit trail and next step shown]
    FL --> L
    UN --> L
    P --> L
    Q --> L
    DUP --> L
    NB --> L
```

### V-2. Agent decision tree (documented SOP rules)
```mermaid
flowchart TD
    S[Booking request] --> A{"Account matched with evidence?"}
    A -->|No or ambiguous| AU["Account unclear: hold for dispatcher<br/>(OD-05)"]
    A -->|Yes| B{"Status active? §1"}
    B -->|credit_hold or inactive| ESC[STOP and ESCALATE to Pieter u_204]
    B -->|active| C{"Dangerous goods, ADR,<br/>UN code or lithium? §5"}
    C -->|Yes| ESC
    C -->|No| D{"Gross weight over 24,000 kg? §4"}
    D -->|Yes| ESC
    D -->|No| E{"All required fields present and clear,<br/>delivery on or after pickup? §2 §3"}
    E -->|No| ASK[REQUEST MISSING INFO<br/>dispatcher asks customer]
    E -->|Yes| F{"Same as an existing booking? §6"}
    F -->|Exact| STOP[STOP: already booked]
    F -->|Possible| INV[STOP: dispatcher investigates]
    F -->|No| GO["PROCEED: booking with notes §7<br/>(approval mode OD-01)"]
```
*All the reasons are collected even when an earlier check fails (FR-032). The order shown is a draft (OD-06).*

### V-3. System context (business level)
```mermaid
flowchart LR
    CU[Customer / shipper] -->|booking emails| IN[Dispatch inbox]
    IN --> AG[AI booking agent]
    REF["Reference data:<br/>accounts, existing bookings, Dispatch SOP"] --> AG
    AG -->|outcomes, reasons, next steps| DS[Dispatcher screen]
    DS --- DI[Dispatcher]
    DS --- PV[Pieter Vermeer<br/>senior dispatcher]
    AG -->|booking submissions| RG[RouteGrid TMS]
    RG -->|confirmed / error / no answer| AG
    DI -->|questions and replies| CU
```

### V-4. Human-in-the-loop sequence (OD-01 shown as an unresolved alternative)
```mermaid
sequenceDiagram
    participant C as Customer
    participant A as Booking agent
    participant D as Dispatcher
    participant P as Pieter (senior)
    participant R as RouteGrid
    C->>A: Booking email
    A->>A: Match account, extract, run SOP and duplicate checks
    alt Escalation rule hit (§1, §4, §5)
        A->>P: Escalate with all reasons, no booking
    else Missing or unclear details (§3)
        A->>D: Needs customer info, drafted questions
        D->>C: Ask specific questions
    else Duplicate found (§6)
        A->>D: Already booked or possible duplicate
    else Clean booking
        alt OPEN DECISION OD-01, option A: dispatcher approval
            A->>D: Ready for review
            D->>A: Approve, correct or reject
            A->>R: Submit booking once
        else OPEN DECISION OD-01, option B: straight-through
            A->>R: Submit booking once
            A->>D: Inform of submission
        end
        alt Success with booking ID
            R-->>A: Booking ID
            A->>D: Confirmed with booking ID
        else Rejected
            R-->>A: Validation or other error
            A->>D: Failed, nothing booked, reason shown
        else 503 or timeout
            R-->>A: No reliable answer
            A->>D: Outcome uncertain, check before any rebooking
        end
    end
```

### V-5. Exception handling
```mermaid
flowchart TD
    X[Exception raised] --> T{Type}
    T -->|Rule block §1 §4 §5| P[Escalated to Pieter: no submission]
    T -->|Missing or unclear §3| Q[Needs customer info: dispatcher asks]
    T -->|Account unclear| AU[Dispatcher identifies account]
    T -->|Duplicate| DU{Exact or possible?}
    DU -->|Exact| AB[Already booked: show existing ID]
    DU -->|Possible| INV[Dispatcher compares and decides]
    T -->|RouteGrid 429| R1[Pending: wait for rate limit]
    R1 --> R2{"Is 429 confirmed as not saved?<br/>(OD-04)"}
    R2 -->|Yes| RS[Resubmit once]
    R2 -->|Unknown| V
    T -->|RouteGrid 503 or timeout| U[Outcome uncertain:<br/>never shown as success or failure]
    U --> V{"Does the booking exist in RouteGrid?<br/>(method: OD-03 / DEP-02)"}
    V -->|Yes| OK[Mark Confirmed with the found booking ID]
    V -->|No| RS
    V -->|Cannot tell| MAN[Dispatcher checks RouteGrid by hand<br/>no rebooking until resolved]
    T -->|Validation error| F[Failed: nothing booked, reason shown]
    F --> COR[Dispatcher corrects, checks re-run, resubmit]
```

## 16. Source traceability

| Source | Content used | Requirements |
|---|---|---|
| `ASSIGNMENT.md` | v1 scope, LLM reading, local RouteGrid client, screen contents, local run, `.env`, tests | FR-001, FR-002, FR-060, FR-070, FR-081, NFR-007, NFR-008, §5.1 |
| `README.md` | Business context, glossary, inbox date, file roles | §2, §3 |
| `docs/kickoff-notes.md`, Hannah | Manual re-typing, missed notes and duplicates, trust and transparency, false success, escalation to Pieter, open approval decision | G-1–G-6, FR-066, FR-071, FR-080, BR-010, NFR-001, NFR-002, NFR-005, OD-01 |
| `docs/kickoff-notes.md`, Tom | No idempotency key, `503` uncertainty, `429`, sandbox unavailable, build to the contract | FR-045, FR-073, FR-076, BR-011, BR-012, NFR-003, NFR-006, NFR-009, DEP-02, DEP-03 |
| `docs/dispatch-sop.md` §1 | Account status rule and escalation | FR-010, FR-014, FR-015, BR-001, BR-002 |
| SOP §2 | Required fields, date format and order | FR-020, FR-021, BR-003, BR-004 |
| SOP §3 | Don't guess, flag for a dispatcher to ask the customer | FR-022, FR-023, BR-005, NFR-004 |
| SOP §4 | 24,000 kg truck limit | FR-030, BR-006 |
| SOP §5 | Dangerous goods, ADR, UN, lithium | FR-031, BR-007 |
| SOP §6 | Existing-booking check | FR-040, BR-008 |
| SOP §7 | Notes contents | FR-050, BR-009 |
| `data/accounts.csv` | Statuses, confusing pairs, single contact email | FR-011, FR-012, BR-013, AC-010, AC-013 |
| `data/existing-bookings.json` | RG-BK-2026-0410 / 0411, comparison fields, no PO field | FR-041, FR-042, AC-008 |
| email-01 | Clean booking, tail-lift note | AC-001 |
| email-02 | Multi-truck email | FR-006, BR-015, AC-002 |
| email-03 | Thread versions, carried-over PO, gate PIN, Saturday delivery | FR-005, FR-052, BR-014, AC-003, OD-11, OD-12 |
| email-04 | Missing delivery address and date | FR-023, AC-004 |
| email-05 | Non-booking payment reminder | FR-004, BR-016, AC-005, OD-13 |
| email-06 | Lithium UN 3481 and 25.4 t, several triggers | FR-032, AC-006 |
| email-07 | Credit hold plus urgency | FR-033, AC-007 |
| email-08 | Exact duplicate of RG-BK-2026-0411 | FR-042, AC-008 |
| email-09 + slip-4821.png | Details only in the attachment, tarpaulin note, dispatch reference | FR-003, FR-051, AC-009, OD-12, OD-15 |
| `docs/routegrid-api.md` | **Not yet reviewed** | DEP-01 (affects FR-071–075) |

### Quality check (done before finishing)
- **All seven SOP rules** are present: BR-001 to BR-009 and FR-014 to FR-050.
- **All nine emails** are covered by AC-001 to AC-009. The duplicate findings are in FR-041 to FR-044 and AC-008.
- **Email-specific details** are cited as evidence, not as policy. For example, email 03's carried-over PO is left as OD-12 rather than made a rule.
- **Assumptions** (A1–A5) and recommendations are labelled [P], or listed as assumptions.
- **Unresolved decisions** each have an owner, or say "Owner to confirm".
- **Diagrams** V-1 to V-5 match FR and BR. The order of checks (OD-06) and the approval mode (OD-01) are marked as open in the diagrams.
