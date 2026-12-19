# Functional requirements

> What the agent and the dispatcher screen must do (FR-xxx).
>
> Source of truth: `../../bramwell-product-requirements.md` – this file collects the relevant sections so each topic can be read on its own. If they differ, the source document wins.

### 6. End-to-end product workflow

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

### 7. Functional requirements

#### 7.1 Email and shipment intake
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-001 | The agent processes every email in `data/inbox/` and produces a separate, visible outcome for each one | [C] | ASSIGNMENT.md |
| FR-002 | The agent uses an LLM to read each email and extract the shipment details | [C] | ASSIGNMENT.md |
| FR-003 | The agent reads attachments an email refers to (e.g. a loading-slip image) and records which values came from an attachment | [D] | email-09, slip-4821.png |
| FR-004 | The agent classifies each email as a booking request or not. A non-booking email creates no booking, has its type shown, and is routed to a person. | [D] | email-05 |
| FR-005 | In an email thread, the agent uses the latest instruction. Values from earlier messages are used only where the latest message carries them forward, and are marked as coming from an earlier message. | [D] | email-03 |
| FR-006 | An email asking for several trucks becomes separate booking requests, each checked on its own | [D] | email-02 |
| FR-007 | Dates are normalised to `YYYY-MM-DD` and weights to kg. The original wording is shown next to the normalised value. Whether conversion is allowed is OD-08. | [D] | SOP §2; email-06, email-08 |

#### 7.2 Account matching and status
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-010 | Each booking request is matched to one account in `accounts.csv` | [C] | SOP §1 |
| FR-011 | Matching uses the sender email address, the legal entity in the signature and the location. **The company name alone is never enough.** | [D] | discovery §13.2 (Kestrel and Veldman pairs) |
| FR-012 | The screen shows the matched account, a confidence level and the evidence for the match | [D] | kickoff (transparency); discovery §13.3 |
| FR-013 | If no account matches, or more than one could, the agent does not book and holds the request for a dispatcher. The final routing is OD-05. | [D] | SOP §1 is silent (S1) |
| FR-014 | Bookings are made only for accounts with status `active` | [C] | SOP §1 |
| FR-015 | Accounts on `credit_hold` or `inactive` are not booked and are escalated to Pieter Vermeer (`u_204`) | [C] | SOP §1; kickoff |

#### 7.3 Required fields, dates and weight
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-020 | A booking can go ahead only when it has all of these: account, pickup address, pickup date, delivery address, delivery date, cargo description, pallet count and gross weight in kg | [C] | SOP §2 |
| FR-021 | Dates are `YYYY-MM-DD`, and the delivery date is on or after the pickup date | [C] | SOP §2 |
| FR-022 | If a required detail is missing or unclear, the agent doesn't guess or book. It flags the request so a dispatcher can ask the customer. | [C] | SOP §3 |
| FR-023 | For a flagged request, the agent drafts the specific questions for the customer, one per missing or unclear item | [D] | SOP §3 ("specific questions"); email-04 |
| FR-024 | Contradictory details, and a delivery date before the pickup date, are treated as "unclear" under §3 | [D] | SOP §2/§3 (S8) |

#### 7.4 Escalation rules
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-030 | Gross weight over 24,000 kg is not booked and is escalated to Pieter (`u_204`). Exactly 24,000 kg is allowed. | [C] | SOP §4; kickoff |
| FR-031 | Any shipment mentioning dangerous goods, ADR, a UN hazard code or lithium batteries is not booked automatically and is escalated to Pieter (`u_204`) | [C] | SOP §5; kickoff |
| FR-032 | When several rules fail, every failing reason is recorded and shown, not only the first | [D] | email-06 (§4 + §5) |
| FR-033 | Urgency wording ("URGENT", "ASAP") never overrides any rule. It is shown with the escalation. | [D] | email-07 |
| FR-034 | The dangerous-goods check covers the email body and attachments. How to treat negative mentions ("non-hazardous") is OD-09. | [P] | SOP §5 (S5); slip-4821 |

#### 7.5 Duplicate prevention
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-040 | Before creating a booking, the agent checks the existing bookings | [C] | SOP §6 |
| FR-041 | The duplicate check compares account, pickup address and date, delivery address and date, and cargo, pallets and weight, allowing for harmless differences in how addresses are written (e.g. "Gewerbestr." = "Gewerbestrasse"). The screen shows which fields matched and the existing booking ID. | [D] | discovery §15; email-08 |
| FR-042 | An exact match is not booked. The status is "Already booked", with the existing RouteGrid booking ID. | [D] | email-08 vs RG-BK-2026-0411. Outcome not defined in SOP (OD-10). |
| FR-043 | A partial or possible match is held for a dispatcher to decide | [P] | OD-10 |
| FR-044 | The same account and pickup address alone are **not** treated as a duplicate | [D] | emails 01, 02, 04 vs existing bookings |
| FR-045 | The product never submits the same booking request to RouteGrid twice. This covers re-running the inbox and retries. Bookings the product has already submitted count as existing bookings. | [C] (need) | kickoff (Tom 1, 2); SOP §6 |

#### 7.6 Booking notes
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-050 | The booking `notes` field contains every driver note, handling requirement and customer PO number in the request | [C] | SOP §7 |
| FR-051 | The screen shows where each note item came from (email text, an earlier message in the thread, or an attachment) | [D] | emails 03, 09 |
| FR-052 | A PO carried over from an earlier message in a thread, or a reference that might be a PO (e.g. a slip's "dispatch reference"), is shown to the dispatcher for confirmation | [D] | email-03 (PO-88412), slip-4821 (RP-OUT-2026-1217-B); OD-12 |

#### 7.7 Dispatcher review and oversight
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

#### 7.8 RouteGrid submission and truthful status
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-070 | Bookings are submitted through a local client that follows `docs/routegrid-api.md` | [C] | ASSIGNMENT.md; kickoff (Tom) |
| FR-071 | A booking shows as "Confirmed" **only** when RouteGrid returns a successful response that identifies the booking. Any other outcome is never shown as success. | [C] (need); response detail per DEP-01 | kickoff (Hannah) |
| FR-072 | On `429`, the request is held and resubmitted only after the rate limit clears, and only if `429` is confirmed to mean nothing was saved. Until then it shows as "Pending". | [P] | kickoff (Tom 2); OD-04 |
| FR-073 | On `503`, or any timeout where the booking may have been saved, the status is **"Outcome uncertain"**. Nothing is resubmitted until the product or a dispatcher has checked whether the booking exists in RouteGrid. How to check is OD-03 / DEP-02. | [C] (need) | kickoff (Tom 1, 2) |
| FR-074 | Validation errors and other rejected submissions show "Failed" with RouteGrid's reason in plain language and a note that nothing was booked. The dispatcher can correct and resubmit. | [P] | DEP-01 |
| FR-075 | Submissions are sent one at a time or rate-limited, to avoid `429` during the morning window | [P] | kickoff (Tom 2) |
| FR-076 | The RouteGrid client can be swapped for the real sandbox later without changing business behaviour | [C] | kickoff (Tom) |

#### 7.9 Audit trail and visible outcome
| ID | Requirement | Label | Source |
|---|---|---|---|
| FR-080 | For every email the product records: what was read, the extracted values, each check with its result and reason, the outcome, every RouteGrid attempt and its response | [C] (need) | kickoff ("see what the agent checked, what failed and why it stopped") |
| FR-081 | Every email shows a plain-language next step and who is responsible for it | [C] | ASSIGNMENT.md ("what to do next") |
| FR-082 | Every dispatcher action (correct, approve, reject, escalate, resolve) is recorded with the person and time | [P] | — |

### 9. Exception and failure handling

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

### 10. Dispatcher experience and human oversight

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
