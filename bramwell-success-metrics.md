# Bramwell Freight: AI Booking Agent, Success Metrics and Measurement

**Companion to:** `bramwell-product-requirements.md` (PRD v0.1). Goal IDs (G-x), requirement IDs (FR, NFR, BR, AC), open decisions (OD-x) and dependencies (DEP-x) refer to the PRD.
**Labels:** [C] Confirmed, [D] Draft (pending review), [P] Proposed, as defined in the PRD.

## Success Metrics and Measurement
*Status: Draft (pending review). It expands PRD §4.2 (SM-1 to SM-7), and SM IDs are cross-referenced. Targets are still open decision OD-19 unless a source gives them.*

### 1 Ground rules
- **No invented numbers.** A target is given only where a source states an absolute rule ("never", "do not"), and the source is cited. Everything else is **To be agreed (OD-19, Hannah)**.
- **No baseline data exists in the sources.** The kickoff describes the current problems in words (re-typing, missed notes, duplicates), but gives no counts, times or rates. Every baseline below is therefore "Not available", "Not applicable" or "Needs collecting".
- **The only labelled data available now** is the Monday inbox: 9 emails, 10 booking requests, with expected outcomes in AC-001 to AC-009. It serves as a **release gate**, and it's too small to give meaningful rates.
- **Most metrics depend on capabilities that are still only proposed.** They need the audit trail (FR-080 [C]), records of dispatcher actions (FR-082 [P]) and the dispatcher's final decision on each email. If FR-082 isn't built, the adoption and correction metrics can't be measured.
- **"Automation" depends on OD-01.** With approval first, a good outcome is "approved with no re-typing". With straight-through, it's "submitted with no human step". Both definitions are kept below.

### 2 Metric tiers
| Tier | Purpose | Rule |
|---|---|---|
| **Primary KPIs** | Show whether the product solves Hannah's problem | Reviewed every week during the pilot. One per area. |
| **Guardrails** | Safety limits that come from "never" rules in the SOP and kickoff | Any breach means stop and investigate, however good the KPIs look |
| **Supporting metrics** | Explain *why* a KPI moves | Used for diagnosis and tuning |

### 3 Primary KPIs

| ID | Metric (area) | Definition and why it matters | Formula | Data source | Baseline | Target |
|---|---|---|---|---|---|---|
| **KPI-1** | **No-retype rate** (Efficiency) | Share of bookings that reached RouteGrid without a dispatcher re-typing or correcting any field. This is the direct measure of G-1, "stop re-typing emails". | Confirmed bookings with 0 field corrections ÷ all bookings confirmed through the product | Audit trail (FR-080), correction log (FR-082 [P]), RouteGrid confirmations | **Not applicable** today: every booking is re-typed by hand (kickoff) | To be agreed (OD-19) |
| **KPI-2** | **Outcome accuracy** (AI quality) | Share of booking requests where the agent's outcome (Ready / Needs customer info / Escalated / Already booked / Possible duplicate / Account unclear / Not a booking) matches the final human decision. This is the main sign of whether dispatchers can trust it (G-6). | Requests where agent outcome = final dispatcher or Pieter decision ÷ all requests processed | Audit trail plus the recorded final decision (FR-082 [P]). Pre-launch: the gold set AC-001 to AC-009. | **Not available.** Gold set expectations exist for 10 requests. | **Release gate: 10/10 on the Monday gold set** (AC-001 to AC-009). In production: to be agreed (OD-19). |
| **KPI-3** | **Duplicate trucks created** (Safety, SM-1) | RouteGrid bookings the product created that repeat a booking already in RouteGrid. Hannah and Tom both name duplicates as a core harm (G-3). | Count of product-created bookings matching another booking on account, pickup address and date, delivery address and date, and load (FR-041 criteria) | RouteGrid booking records, product submission log | **Not available.** Duplicates happen today (kickoff), but aren't counted. | **0** (kickoff: "creates two trucks"; SOP §6 "do not book the same truck twice"; G-3). Formal sign-off under OD-19. |
| **KPI-4** | **False "Confirmed" count** (Reliability, SM-2) | Requests the screen showed as Confirmed that don't exist in RouteGrid. This is Hannah's "says it succeeded when nothing was booked" (G-5). | Count of requests with screen status Confirmed and no matching RouteGrid booking ID | Product statuses reconciled with a RouteGrid export | **Not applicable** (a new capability) | **0** (kickoff, Hannah; NFR-001). Formal sign-off under OD-19. |
| **KPI-5** | **Dispatcher adoption rate** (Adoption) | Share of booking emails in the morning inbox that dispatchers handle through the product, rather than by going round it and typing into RouteGrid. Without trust, every other benefit disappears (G-6). | Booking requests completed through the product ÷ all booking requests received 07:00–09:30 | Audit trail, plus a RouteGrid export of manually created bookings | **Not available** | To be agreed (OD-19) |

### 4 Guardrail metrics

| ID | Guardrail | Definition and why it matters | Formula | Data source | Baseline | Target |
|---|---|---|---|---|---|---|
| GR-1 | **Escalation cases auto-submitted** (SM-3) | Requests that hit SOP §1, §4 or §5 but reached RouteGrid without Pieter | Count of submissions where any §1/§4/§5 trigger was present and Pieter didn't decide | Audit trail (check results, submission log, actor) | Not applicable | **0** (kickoff: "Never book those automatically"; FR-066, BR-010) |
| GR-2 | **Missed escalations** (false negatives) | Requests with a §1, §4 or §5 trigger that the agent didn't flag (e.g. "25.4 t" or "UN 3481" not recognised) | Requests with a trigger confirmed by a human but not flagged by the agent ÷ all requests with a trigger | Audit trail plus human review. Pre-launch: AC-006, AC-007, AC-011, AC-013. | Not available | **0 on the gold set** (AC-006, AC-007). In production, the source rule (SOP §5 "must not") implies 0. Sign-off under OD-19. |
| GR-3 | **Rebooking after an unchecked uncertain outcome** | A resubmission after a `503` or timeout without first checking whether the booking exists | Count of resubmissions after Outcome uncertain with no recorded check | Submission log, check record (FR-073) | Not applicable | **0** (kickoff, Tom: no idempotency key; BR-011, BR-012) |
| GR-4 | **Bookings made on guessed values** | A submitted booking with a required field that isn't in the email, its thread or its attachment, or wasn't supplied by a dispatcher | Count of submitted bookings with any SOP §2 field lacking a recorded source | Audit trail: where each field came from (FR-051) | Not applicable | **0** (SOP §3: "do not guess and do not book") |
| GR-5 | **Bookings for ineligible or non-booking emails** | Submissions for non-`active` accounts, unclear accounts or non-booking emails (e.g. email 05) | Count of such submissions | Audit trail, accounts.csv | Not applicable | **0** (SOP §1; FR-004/FR-013 [D]) |
| GR-6 | **Over-flagging rate** (false positives) | Requests the agent stopped (escalate, ask customer, possible duplicate, account unclear) that a human then judged clean and bookable as they were. This guards against a safe but useless product. | Requests stopped by the agent and released unchanged by a human ÷ all requests the agent stopped | Audit trail plus final decision (FR-082 [P]) | Not available | To be agreed (OD-19). Note: depends on OD-07, the "gross" wording, which affects 5 of 9 emails. |

### 5 Supporting metrics

**Business efficiency**
| ID | Metric | Why | Formula | Data source | Baseline | Target |
|---|---|---|---|---|---|---|
| SE-1 | Dispatcher handling time per email (SM-6) | Time saved is the business case | Median minutes from opening a request to its final decision, by outcome type | Screen timestamps (FR-082 [P]). Baseline from a time study of today's manual process. | **Needs collecting.** Nothing in the sources. | To be agreed |
| SE-2 | Inbox cleared by 09:30 | Workload falls in the 07:00–09:30 window (kickoff) | Share of morning booking requests with a final outcome by 09:30 | Audit trail | Not available | To be agreed |
| SE-3 | Automation rate | How much work needs no human typing. Measured per OD-01 mode. | Approval mode: requests approved with no edits ÷ all Ready requests. Straight-through: requests submitted with no human step ÷ all requests. | Audit trail | Not applicable | To be agreed. It's held back by escalations and missing info, so it can't reach 100% (the Monday mix: 5 of 10 requests Ready). |
| SE-4 | Outcome mix | Shows where the load goes (customer questions, Pieter's queue) | Share of requests per outcome type | Audit trail | Monday inbox only: 5 Ready, 1 customer info, 2 escalated, 1 duplicate, 1 not a booking | Monitor only. No target. |

**AI quality**
| ID | Metric | Why | Formula | Data source | Baseline | Target |
|---|---|---|---|---|---|---|
| SQ-1 | Field extraction accuracy (SM-5) | Wrong values mean the wrong truck (R-04) | Correct SOP §2 fields ÷ all fields extracted, per field type | Correction log (FR-082 [P]). Gold set (AC-001 to AC-009). | Gold set expectations exist | Release gate: all gold-set fields correct (AC-001 to AC-009). Production: to be agreed. |
| SQ-2 | Account-match accuracy | Similar names (Kestrel, Veldman) risk booking for blocked accounts (R-03) | Requests matched to the correct account ÷ requests with a confirmed account | Audit trail plus dispatcher confirmation. Gold set AC-010, AC-014. | Gold set exists | Release gate: AC-010 and AC-014 pass. Production: to be agreed. |
| SQ-3 | Rule-check accuracy | Each SOP rule must fire correctly | For each rule §1 to §6: precision = correctly flagged ÷ flagged, and recall = correctly flagged ÷ should have been flagged | Audit trail plus human review | Gold set plus AC-011 to AC-013 | Recall: see GR-2. Precision: see GR-6. |
| SQ-4 | Notes completeness (SM-4) | Missed driver notes are a named problem (G-2, SOP §7) | Bookings whose notes contain every driver note, handling requirement and PO in the source ÷ all submitted bookings | Audit trail, dispatcher review | **Not available.** Missed notes happen today (kickoff), but aren't counted. | To be agreed. Gold set: AC-001, AC-003, AC-009 must pass. |
| SQ-5 | Thread and multi-request handling | Old thread versions (R-05) or merged trucks (R-07) give the wrong number of trucks | Threads using the latest version ÷ all threads, and multi-truck emails split correctly ÷ all multi-truck emails | Audit trail. Gold set AC-002, AC-003. | Gold set exists | Release gate: AC-002, AC-003. Production: to be agreed. |

**Safety**
| ID | Metric | Why | Formula | Data source | Baseline | Target |
|---|---|---|---|---|---|---|
| SS-1 | Duplicate detection recall | Catching the re-sent emails before they become trucks (email 08) | Duplicates caught ÷ actual duplicate requests received | Audit trail plus RouteGrid reconciliation | Gold set: 1 (email 08) | Gold set: AC-008 passes. Production: to be agreed (KPI-3 is the outcome). |
| SS-2 | False duplicate flags | Over-matching blocks real work (e.g. email 02's two trucks, R-07) | Requests flagged as duplicate that a human judged unique ÷ all requests flagged as duplicate | Audit trail plus final decision | Gold set: AC-002 (two trucks), plus emails 01 and 04 that share an account and pickup with existing bookings (FR-044) | Release gate: no false flags on the gold set. Production: to be agreed. |

**Operational reliability**
| ID | Metric | Why | Formula | Data source | Baseline | Target |
|---|---|---|---|---|---|---|
| SR-1 | First-attempt confirmation rate | How often RouteGrid accepts a booking first time | Submissions confirmed on the first attempt ÷ all first submissions | Submission log | Not available. No RouteGrid statistics in the sources. | To be agreed (Tom) |
| SR-2 | Uncertain outcome rate | How often `503` or a timeout leaves the result unknown | Submissions ending Outcome uncertain ÷ all submissions | Submission log | Not available. Tom says it "sometimes" happens, with no rate given. | Monitor only. It's caused by RouteGrid, not the product. |
| SR-3 | Time to resolve uncertain outcomes (SM-7) | A long-unknown status risks a missed pickup or a duplicate | Median minutes from Outcome uncertain to a checked status | Submission log, check record | Not available | To be agreed. Depends on DEP-02 / OD-03. |
| SR-4 | Rate-limit (`429`) rate | Shows whether submission pacing (FR-075) works | Submissions receiving `429` ÷ all submissions | Submission log | Not available | Monitor only |
| SR-5 | Audit completeness | Every outcome must be explainable (NFR-002) | Requests with every FR-080 element recorded (input, extraction, each check with its reason, outcome, attempts) ÷ all requests | Audit trail | Not applicable | **100%** (kickoff: "need to see what the agent checked, what failed and why it stopped"; FR-080 [C]). Formal sign-off under OD-19. |

**User adoption**
| ID | Metric | Why | Formula | Data source | Baseline | Target |
|---|---|---|---|---|---|---|
| SA-1 | Override rate | A dispatcher changing the agent's outcome shows disagreement | Requests whose final outcome differs from the agent's ÷ all requests (the complement of KPI-2) | Audit trail plus FR-082 [P] | Not available | To be agreed |
| SA-2 | Field correction rate | The effort still left on dispatchers | Corrected fields ÷ all fields shown | Correction log (FR-082 [P]) | Not available | To be agreed |
| SA-3 | Manual bypass rate | Bookings typed straight into RouteGrid for emails the product had processed show a lack of trust | Requests processed by the product but booked manually outside it ÷ all processed requests | RouteGrid export matched against the audit trail | Not available | To be agreed |
| SA-4 | Dispatcher trust and satisfaction | Hannah: "My team will not trust a black box" | Survey score (e.g. "I understand why the agent stopped" and "I trust the status shown"). The scale is to be agreed. | A new short dispatcher survey (doesn't exist yet) | **Needs collecting** before launch | To be agreed |
| SA-5 | Clarity of the next step | The screen must say "what to do next" (ASSIGNMENT.md) | Requests where the dispatcher took the suggested next step ÷ all stopped requests | Audit trail plus FR-082 [P] | Not available | To be agreed |

### 6 Measurement plan (proposed [P])
| Phase | What is measured | Data available? |
|---|---|---|
| **0. Release gate** | KPI-2, GR-2, SQ-1 to SQ-5, SS-1 and SS-2 on the Monday gold set (AC-001 to AC-022), with every guardrail at 0 in simulated `429`/`503` tests (AC-015, AC-016) | **Yes.** The gold set and acceptance criteria exist. |
| **1. Baseline** | Today's manual handling time (SE-1), duplicate and missed-note counts from RouteGrid history (KPI-3, SQ-4), dispatcher trust survey (SA-4) | **No.** Needs a time study by Hannah's team and a RouteGrid history export from Tom. |
| **2. Pilot** | All KPIs and guardrails every week, in the OD-01 mode Hannah chooses. Dispatchers record final decisions (FR-082). | Only once FR-080 and FR-082 are built |
| **3. Review** | Agree targets (OD-19) from the pilot data and baselines | After phases 1 and 2 |

**New measurement dependencies:**
- **DEP-06 (Hannah):** a manual-process time study and a baseline survey.
- **DEP-07 (Tom):** a RouteGrid export of bookings and duplicates from recent mornings.
- **FR-082** is needed for KPI-1, KPI-2, GR-6, SQ-1 and SA-1 to SA-5. It is currently only Proposed.

### 7 Goals → metrics

```mermaid
flowchart LR
    G1[G-1 Remove manual re-typing] --> K1[KPI-1 No-retype rate]
    G1 --> SE1[SE-1 Handling time]
    G1 --> SE3[SE-3 Automation rate]
    G2[G-2 No missed notes or PO] --> SQ4[SQ-4 Notes completeness]
    G3[G-3 Zero duplicate trucks] --> K3[KPI-3 Duplicate trucks created]
    G3 --> GR3[GR-3 Unchecked rebooking]
    G3 --> SS1[SS-1 Duplicate detection]
    G4[G-4 No auto-booked escalations] --> GR1[GR-1 Escalations auto-submitted]
    G4 --> GR2[GR-2 Missed escalations]
    G5[G-5 No false success] --> K4[KPI-4 False Confirmed count]
    G5 --> SR2[SR-2 / SR-3 Uncertain outcomes]
    G6[G-6 Visible, trusted decisions] --> K2[KPI-2 Outcome accuracy]
    G6 --> K5[KPI-5 Adoption rate]
    G6 --> SR5[SR-5 Audit completeness]
    G6 --> SA4[SA-4 Trust survey]
    K2 --- GR6[GR-6 Over-flagging]
```
