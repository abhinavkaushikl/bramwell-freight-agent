# Bramwell Freight: Agent Architecture and Product Build Plan
### AI booking agent with email and attachment (vision) understanding, and a dispatcher screen

**Status:** Proposed architecture, v0.1 (2026-12-19). Nothing in this document is approved by Bramwell stakeholders yet.
**Baseline it builds on:** `business-and-product-understanding.md` (discovery), `bramwell-product-requirements.md` (PRD v0.1), `bramwell-success-metrics.md`.
**Rule:** this document adds design. It doesn't change any requirement. Where a source is silent or contradicts another, the issue is recorded, not resolved.

**Label key**

| Label | Meaning |
|---|---|
| **[Fact]** | Stated in a source file (cited) |
| **[Interp.]** | Our reading of a source |
| **[Design]** | Proposed architecture choice |
| **[Assump.]** | Assumption to be verified |
| **[Open]** | Stakeholder decision needed (see §18) |

**Data-handling note:** following the instructions for this task, this document uses **only the header** of `accounts.csv`. Customers are named by placeholders (Customer A–F), and existing bookings by placeholders (EB-1, EB-2). Personal names of customer contacts and street addresses are left out. The real mapping already sits in the discovery doc (§13–15), which was written earlier in this project.

---

## 1. Executive summary

**The problem:** each morning (07:00–09:30) Bramwell's dispatchers re-type booking emails into RouteGrid. This causes missed driver notes and duplicate trucks. Dispatchers will only trust automation they can see into. *(kickoff-notes)*

**The proposed Release 1 (R1):**
- **One LLM agent:** the **Shipment Reader**, which uses a Claude model with vision. It reads each email body and **each attachment** (PNG, JPG, WebP, PDF) and returns structured shipment fields. Every value records where it came from: the email body, or a named attachment and page.
- **A deterministic orchestrator.** This is ordinary code, not an LLM. It owns the workflow state, the order of steps, permissions and approval gates.
- **Deterministic services** for:
  - email/attachment reconciliation
  - account matching
  - the SOP rules
  - duplicate checks
  - drafting customer questions
  - RouteGrid submission
- **A RouteGrid adapter** that never resends a booking blindly. After a `503`, the booking goes to *Outcome uncertain*. The adapter then checks `GET /bookings`, comparing against a snapshot taken before submission, and only then decides. *(routegrid-api.md; kickoff)*
- **A dispatcher screen** showing, for each request:
  - the original email and its attachments
  - every extracted field, with a badge showing its source
  - any disagreement between the email and an attachment
  - the account-match evidence
  - the SOP checklist
  - duplicate candidates
  - the RouteGrid status, with evidence
  - an activity timeline
  - Pieter gets his own escalation queue.
- **Tracing and evaluations:** every step writes to an append-only event log, which serves as both the audit trail and the trace. An offline evaluation suite (the 9 emails plus constructed edge cases) is the release gate.

**Why one agent:** only two tasks need language or vision understanding: reading free-text emails, and reading document images. Everything else is a fixed rule that code applies more reliably, more testably and more cheaply.

**The main open decision (OD-01, Hannah):** should clean bookings be submitted automatically, or after a dispatcher approves them? The architecture supports both through one policy switch. We **recommend** approval-first for the pilot, but it isn't decided. *(PRD §13)*

---

## 2. Source inventory and evidence reviewed

| # | File (actual path) | Type | Purpose | Reviewed? | Key information obtained |
|---|---|---|---|---|---|
| S1 | `business-and-product-understanding.md` | Markdown | Discovery stages 01–03 | ✅ Full. **Note:** the prompt names `bramwell-business-and-product-understanding.md`; the file was renamed to this. | Business context, SOP analysis, 9-email analysis, open questions (D/Q/S/Q-D series) |
| S2 | `bramwell-product-requirements.md` | Markdown | PRD v0.1 (the product baseline) | ✅ Full | FR-001–082, BR-001–016, NFR-001–012, EX-01–16, AC-001–022, OD-01–25 |
| S3 | `bramwell-success-metrics.md` | Markdown | Success metrics (moved out of the PRD) | ✅ Full | KPI-1–5, GR-1–6, supporting SE/SQ/SS/SR/SA, DEP-06/07 |
| S4 | `ASSIGNMENT.md` (prompt names `assignment.md`) | Markdown | Assignment brief | ✅ | Scope: LLM agent plus dispatcher screen; TS/Node/React suggested; no external DB or cloud; `.env` for keys; tests and run instructions |
| S5 | `docs/kickoff-notes.md` | Markdown | Kickoff with Hannah and Tom | ✅ | Trust concerns, escalation to Pieter, no idempotency, `503`/`429`, sandbox unavailable, OD-01 open |
| S6 | `README.md` | Markdown | Project overview and glossary | ✅ | Data flow, inbox date 2026-12-14, glossary |
| S7 | `docs/dispatch-sop.md` | Markdown | Dispatch SOP rev. 4 | ✅ | Rules §1–§7 |
| S8 | `docs/routegrid-api.md` | Markdown | **RouteGrid API contract** (first reviewed in this task) | ✅ | Endpoints, request/response shapes, `400`/`429`/`503` behaviour, 20 requests/min, Pieter = `u_204` (§9) |
| S9 | `routegrid.md` | — | Business-level RouteGrid doc | ❌ **Missing.** No such file exists anywhere in the project. Only S8 exists. | — |
| S10 | `data/accounts.csv` | CSV | Customer accounts | ✅ **Header only, in this task:** `account_id,company_name,city,country,status,contact_email`. Data rows weren't opened for this document. | Field meanings (§4.1) |
| S11 | `data/existing-bookings.json` | JSON | Bookings already confirmed | ✅ Structure inspected. Values left out of this doc. | Record schema, duplicate-check fields (§4.2) |
| S12–S20 | `data/inbox/email-01.txt` … `email-09.txt` | Text | The nine Monday emails | ✅ All nine | §4.3 |
| S21 | `data/inbox/attachments/slip-4821.png` | PNG image | The attachment of email 09 (loading slip / scale ticket) | ✅ **Visually inspected** (image pixels read by Claude vision in this project session) | §4.4 |
| S22 | `warehouse-loading-slip-reference.webp` | WebP image | A supplied reference slip | ❌ **Missing.** Not in the project root or anywhere else. Not inspected. Please place it in the project root if it should be reviewed. S21 is used as the reference example instead. | — |
| S23 | Claude docs: *Vision*, *PDF support* (platform.claude.com) | Web docs | What the Claude API can actually do | ✅ Read in this task | Supported image formats and limits, PDF handling (§6.4) |
| — | `bramwell-agent-architecture-planning-prompt.md` | Markdown | This task's instructions | ✅ | — (not product evidence) |
| — | `.builder-grade/*`, `.claude/*`, `.cursor/*`, `.mcp.json`, `AGENTS.md`, `CLAUDE.md` | Tooling | Assessment and editor tooling | Excluded | Not product evidence |
| — | Other `.png/.jpg/.jpeg/.webp` | — | — | **None exist.** S21 is the only image in the project. | — |

**Conflicts and new facts from S8 (the RouteGrid API) that affect the baseline:**

| # | Finding | Impact |
|---|---|---|
| F-API-1 | `GET /accounts?query={name}` searches by **partial name only**. It returns all matches, *including* `credit_hold` and `inactive` accounts. *(S8)* | Conflicts with BR-013 (never match on name alone). The API can't look up by email, so R1 matches using the exported account data, with the sender email as the main evidence (AD-05). |
| F-API-2 | `GET /bookings?account_id&pickup_date` returns confirmed bookings *(S8)* | **A possible way to check after a `503`** (helps with OD-03 / DEP-02). Whether it's reliable during the morning sync is unknown (AD-06, Tom). |
| F-API-3 | `POST /bookings` takes no idempotency key. The same body sent twice creates two bookings. *(S8; kickoff)* | Confirms BR-011 |
| F-API-4 | Success = `201` with `booking_id` and `status: confirmed` *(S8)* | Defines "Confirmed" (FR-071) |
| F-API-5 | `400` returns `{field, message}` for a missing required field, `delivery.date < pickup.date`, or `weight_kg > 24000` *(S8)* | The server repeats SOP §2 and §4. *Which* fields are required isn't listed (OD-21). |
| F-API-6 | `429` includes `Retry-After` (seconds). The limit is **20 requests/minute**. *(S8)* | A rate limiter is needed across all calls. The doc doesn't say whether a `429` POST was saved (OD-04). |
| F-API-7 | `503` happens intermittently during morning syncs, and the booking may or may not have been saved *(S8)* | Confirms BR-012 |
| F-API-8 | Pieter's ID is `u_204`, but **no API endpoint assigns or escalates** *(S8)* | Escalation has to happen in our product (on the dashboard) unless Tom says otherwise (AD-19) |
| F-API-9 | The booking body has **no PO or reference field**, only `notes` *(S8)* | Consistent with SOP §7. PO goes in `notes`. |
| F-API-10 | `time_window` appears in the POST example, but isn't confirmed as required *(S8)* | Emails 02 and 04 have no window (OD-21) |
| F-API-11 | The snapshot file `existing-bookings.json` has a `company_name` field, which the API's `GET /bookings` example doesn't *(S8, S11)* | A slight shape difference. The adapter must map both. |

---

## 3. Product and user understanding

### 3.1 What Bramwell wants, in plain words
Customers email requests for trucks. Today a dispatcher reads each email, checks the rules and types the booking into RouteGrid. Bramwell wants software to do the reading, checking and typing, **while dispatchers can still see exactly what happened and stay in control of anything risky**. *(S4, S5)*

### 3.2 What happens today with a batch of emails
Emails pile up between 07:00 and 09:30. Dispatchers work through them by hand. When it's busy, they miss notes or enter the same job twice. Escalations go to Pieter. *(S5)*

### 3.3 What the product will do, from email to outcome
1. **Load the batch** of emails, with their attachments.
2. **Read each email** with the Shipment Reader (Claude): is it a booking? Which shipments? Which fields?
3. **Read each attachment** with Claude vision (images or PDF pages), returning the fields shown on the document, a full text transcript, and which page each value is on.
4. **Compare** the email values with the attachment values, field by field. Where they agree, show both. Where they disagree, **flag the field and don't choose a value**. Where a value exists in only one source, take it, labelled with that source.
5. **Identify the account** from the sender address, signature entity and location, and show the evidence.
6. **Apply the SOP rules** with fixed code: status, required fields, dates, weight, dangerous goods. Show every reason that fails.
7. **Check for duplicates** against existing bookings, our own submissions, and other requests in the same batch.
8. **Decide the next step:** ready / ask customer / dispatcher review / escalate to Pieter / already booked / not a booking.
9. **Human gate:** dispatcher approval (or straight-through, depending on OD-01). Escalations always go to Pieter.
10. **Submit once** to RouteGrid, then report the **true** outcome: Confirmed (with booking ID), Rejected, or Outcome uncertain (checked before anything else happens).
11. **Record everything** in the audit and trace log, and show a simple timeline.

### 3.4 Personas
| Persona | Uses the product to… | Source |
|---|---|---|
| Dispatcher (not a developer) | Review the outcomes, correct fields, approve, reject, ask customers, settle possible duplicates and uncertain outcomes | S5, PRD §3 |
| Pieter Vermeer, senior dispatcher (`u_204`) | Decide every escalation (account not active, over 24,000 kg, dangerous goods) | S7 §1, §4, §5; S8 |
| Hannah Lind, Head of Dispatch | Owns the policy (OD-01) and watches the KPIs | S5 |
| Tom Novak, IT | Owns RouteGrid access, credentials, the sandbox and how the system runs | S5 |
| Engineer / support | Find and debug failed workflows through traces | [Design] |

### 3.5 Who decides what
| Decision | AI (Shipment Reader) | Deterministic code | Dispatcher | Pieter |
|---|---|---|---|---|
| Is this a booking? How many shipments? | **Proposes** | Validates the output's structure | Confirms if unsure | — |
| What does the email / attachment say? | **Extracts**, with a source per field | Normalises dates and kg, compares sources | Corrects | — |
| Which value wins when email and attachment disagree? | Never | Never (flags it) | **Decides** | — |
| Which account? | Extracts the signature entity only | **Matches**, with evidence | Confirms if not High | — |
| SOP pass/fail | Never decides. May *report* hazard mentions. | **Decides** | Sees the result | — |
| Duplicate? | Never | **Exact / possible / none** | Decides possible duplicates | — |
| Submit a clean booking | Never | Executes after the gate | **Approves** (if OD-01 = approval) | — |
| Escalated case | Never | Blocks submission | Can view | **Decides** |
| After a `503`: rebook? | Never | Checks RouteGrid | **Approves a resubmit** if not found | — |

### 3.6 What must never happen automatically [Fact unless marked]
- Booking a `credit_hold` or `inactive` account, a load over 24,000 kg, or a dangerous-goods shipment. *(S7, S5)*
- Guessing a missing or unclear value. *(S7 §3)*
- Sending a booking again after an uncertain outcome without checking first. *(S5, S8)*
- Showing "Confirmed" without a RouteGrid `booking_id`. *(S5)*
- Silently choosing between disagreeing email and attachment values. *(task requirement; [Design])*
- Replying to customers. *(PRD NG-3 [D])*

### 3.7 Success from the customer's and Bramwell's view
The right truck, booked **once**, with every driver note on it. Problems caught and explained before a truck is wasted. Dispatchers trust the screen and stop re-typing. (KPI-1 to KPI-5 and GR-1 to GR-6 in S3.)

### 3.8 Scope
| In R1 | Out of R1 (later, or never) |
|---|---|
| File-based intake of `data/inbox/` with attachments (S4) | A live mailbox connector (later) |
| Claude text and vision extraction for PNG, JPG/JPEG, WebP, PDF | Office docs, HEIC, ZIP (flagged for a human in R1, AD-20) |
| Deterministic rules, matching, duplicates, reconciliation | Splitting loads, DG approval (Pieter's job, NG-2) |
| A RouteGrid adapter against the S8 contract, plus a **local fake RouteGrid** that simulates `201`/`400`/`429`/`503` (sandbox unavailable, S5) | Live RouteGrid (DEP-03) |
| Dispatcher screen, Pieter's queue, timeline | Automatic customer emails (NG-3) |
| Event log (audit and trace), offline evaluations, basic metrics view | A full BI dashboard, cost analytics (later) |

### 3.9 Known constraints and unresolved decisions
These are the constraints in PRD §12.3 plus F-API-1 to F-API-11. The open decisions are in §17 and §18 (OD-01 the approval mode, OD-03 the `503` check, OD-07 the "gross" wording, and others).

---

## 4. Data and email scenario understanding

### 4.1 Accounts (schema only)
| Field | Intended meaning | How R1 uses it |
|---|---|---|
| `account_id` | RouteGrid account identifier | Goes into the POST `account_id`. The key for `GET /bookings`. |
| `company_name` | Legal or customer entity name | Evidence only, compared with the signature entity. **Never enough on its own** (BR-013). |
| `city` | Account location | Supporting evidence against the pickup or signature location |
| `country` | Account country | Supporting evidence. **Not** used to judge service area (OD-16). |
| `status` | Eligibility: `active` / `credit_hold` / `inactive` (S7 §1) | The SOP §1 gate |
| `contact_email` | Registered address | **The main matching signal.** An exact match is strong. A domain-only match is weaker. |

**Design consequences [Design]:**
- There is **one** contact email per account, so a valid sender who isn't that contact (e.g. a different mailbox at the same company) can only match on the domain. That's Medium confidence, needing a dispatcher's confirmation (OD-17).
- Related entities can share a domain or brand (PRD R-03). So a domain match that fits more than one account is **ambiguous**, and the request isn't booked.
- Actual match results for real customers need **checking against the real records** and are outside this document. The expected results for the Monday inbox are already in PRD AC-001 to AC-010.
- **Freshness:** `accounts.csv` is an export. A status can change after the export (e.g. a new credit hold), so R1 must show the export date on screen. A live lookup is AD-14 (Tom).

### 4.2 Existing bookings (structure inspected, values omitted)
```
booking_id, account_id, company_name, status,
pickup   { address, date, time_window },
delivery { address, date },
cargo    { description, pallets, weight_kg },
notes
```
- **Fields for duplicate checks:** `account_id`, `pickup.date`, `pickup.address`, `delivery.address`, `delivery.date`, `cargo.pallets`, `cargo.weight_kg` (strong). `cargo.description` and `pickup.time_window` are supporting. `notes` is weak.
- **Missing for reliable duplicate checks:**
  - no customer PO or reference field
  - no time a booking was created or who created it
  - no link back to the email it came from
  - the addresses are free text (e.g. abbreviations such as "Str." vs "Strasse")
- **How to compare [Design]:**
  - normalise addresses (case, spaces, common abbreviations, country codes that are optional)
  - compare dates exactly, and pallets and weight exactly
  - then classify (§9.6)
- **Limitation:** it's a **snapshot** of 2 confirmed records taken Monday morning. Bookings made after the export, including our own, aren't in it. So R1 also checks **its own submission ledger**. With live RouteGrid, `GET /bookings` replaces the snapshot.

### 4.3 The nine emails: scenario matrix
*Expected outcomes match PRD AC-001 to AC-009. Account matches marked "data-level" depend on real records (see §4.1).*

| Email | Customer (placeholder) / account evidence | Extracted fields (key) | Missing / ambiguous | SOP checks | Duplicate risk | Recommended outcome | Reason · confidence |
|---|---|---|---|---|---|---|---|
| 01 | A. The sender is expected to equal the account contact, and the signature entity matches (data-level, AC-001). | Pickup 2026-12-16 08:00–12:00, Rotterdam NL → delivery 2026-12-17, Grosswallstadt DE. Mineral water, 12 pallets, **8,400 kg gross**. Driver note: tail lift at delivery. | None | All pass | None (differs from EB-2 in dates and route) | **Continue → awaiting approval** | Complete and clean · High |
| 02 | A (same evidence as 01) | **Two requests.** Both pick up 2026-12-17 in Rotterdam. (a) → Frankfurt DE 2026-12-18, 14 pallets, 9,800 kg. (b) → Brussels BE 2026-12-18, 10 pallets, 7,000 kg. | No time window (OD-21). Weight not labelled "gross" (OD-07). | Pass, subject to OD-07 | The two are *separate trucks* and not duplicates of each other (FR-044) | **Continue as 2 requests → awaiting approval** | Explicit two trucks · High on extraction. Policy question on "gross". |
| 03 | B. The sender is expected to equal the account contact. A **related entity with a different status** exists (PRD R-03, OD-14), so the evidence must be shown (data-level, AC-010). | A thread with **3 versions**. Final: pickup 2026-12-18 07:00–11:00, Antwerp BE → delivery **2026-12-19 (Saturday)**, Lille FR. Resin pellets, 16 pallets, 12,400 kg. Driver note: the gate PIN will be texted. PO only in the *oldest* quoted message. | PO carry-over (OD-12). Saturday delivery (OD-11). | Pass, if the final version is used | Inside the thread: 3 versions, book **one** | **Dispatcher review** (confirm PO, Saturday) | The thread must not leak old dates or Lyon · Medium |
| 04 | C. The sender is expected to equal the account contact (data-level, AC-004). | Pickup 2026-12-16, Malmö SE. 6 pallets of flat-pack kitchens, "2,100 kg total". | **Delivery address and date missing.** "Total" isn't "gross". | §2/§3 fail | None (differs from EB-1) | **Ask for information** | Questions: delivery street and postcode, delivery date and window, confirm gross weight, site requirements · High |
| 05 | B's accounts receivable mailbox. **Not** the account contact, domain only. | Payment reminder for an invoice. Mentions *past* transports. | — | n/a | n/a | **Not a booking → route to a person / finance** | No booking intent. A customer asking Bramwell to pay looks odd (OD-13) · High |
| 06 | D. The sender is expected to equal the account contact (data-level). | Pickup 2026-12-17 from 06:00, Dortmund DE → delivery 2026-12-18, Stuttgart DE. **Lithium-ion, UN 3481**, 24 pallets, **25.4 t gross** = 25,400 kg. The bay closes 15:00. | Weight in tonnes (OD-08) | **§5 fail, §4 fail** | n/a | **Escalate to Pieter** (both reasons) | Two hard triggers · High |
| 07 | E. The sender is expected to equal the account contact. The account status is **ineligible** per PRD AC-007 (data-level). | Pickup 2026-12-15 ("tomorrow") 07:00–10:00, Bremen DE → delivery 2026-12-16, Hanover DE. Tiles, 18 pallets, 16,200 kg. "URGENT". | — | **§1 fail** | n/a | **Escalate to Pieter** (show the urgency) | Urgency doesn't override §1 · High |
| 08 | A | Pickup "15 Dec 2026" 08:00–12:00, Rotterdam → delivery "16 Dec 2026", Düsseldorf ("Gewerbestr." abbreviation). Sparkling water, 15 pallets, 10,500 kg. "Re-sending". | Non-ISO dates (normalise). No country codes. | Pass | **Exact match with EB-2** (after normalising the address) | **Already booked → show the existing ID** | Every field matches · High |
| 09 | F. The sender is expected to equal the account contact. The **slip names the same shipper** (data-level). | Pickup 2026-12-17 08:00–12:00, Cologne DE → delivery 2026-12-18, Strasbourg FR. **The body has no cargo, pallets or weight.** From the slip: cardboard cartons, 11 EUR pallets, **gross 4,620 kg** (tare 275 / net 4,345), "Keep dry: tarpaulin trailer required", dispatch reference. | Values only from the image (OD-15). Is the dispatch reference a PO? (OD-12) | Pass (no §5 keywords, "non-hazardous") | None | **Dispatcher review** (check the attachment values) | Vision-sourced fields · Medium–High |

**Email-specific facts vs general rules:** the table above is the evidence. The general rules taken from it are already PRD requirements: thread handling FR-005, multi-request FR-006, non-booking FR-004, attachments FR-003, urgency FR-033, duplicates FR-041/042. Nine emails aren't enough to estimate model accuracy (§12).

### 4.4 Image evidence: `slip-4821.png` (inspected with vision)
| Aspect | Finding |
|---|---|
| Document type | "Warehouse loading slip / scale ticket" from the shipper's dock |
| Fields shown | Slip number. Weighing timestamp (2026-12-14 08:42). Shipper name and address. Dispatch reference. Destination (city and country only, no street). Cargo description with "(stretch-wrapped, non-hazardous)". Units: 11 EUR pallets. Gross weight 4,620 kg. A scale summary repeating the pallets and gross, plus **tare 275 kg / net 4,345 kg**. A boxed "Handling note for carrier: Keep dry, tarpaulin trailer required". A "Checked by" name and dock (personal data, not copied). Scale ID. |
| Requirement it illustrates | FR-003 (attachment extraction), FR-050/051 (handling note in notes, with source), SOP §2 (*gross* weight, not net) |
| New information vs the text sources | **Yes.** Cargo, pallets, weight and the handling note exist *only* here. |
| Cross-checks with email 09 | Shipper and address match the email's sender company and pickup address. Destination city and country match the email's delivery. No conflicts. |
| Ambiguities | Is the "dispatch reference" a customer PO (OD-12)? Is "non-hazardous" a negative DG mention (OD-09)? Three weights appear, and only **gross** may be used. No pickup or delivery date is on the slip, and none may be inferred from it. |
| Conflict with written docs | None |

**Project images vs runtime attachments:** `slip-4821.png` is *project evidence* and also the *runtime attachment* of email 09. In production, customers will send other slips, tickets, packing lists and PDFs. These go through the runtime pipeline (§6.4), never through manual reading.

---

## 5. Requirements and success-metric traceability

| PRD requirement group | Architecture element | Verified by (evaluation / AC) | Metric (S3) |
|---|---|---|---|
| FR-001–007 Intake, extraction, threads, multi-request, attachments | Intake service, **Shipment Reader** (text + vision), Reconciler | E-01–E-06, AC-001–003, AC-009 | SQ-1, SQ-5, KPI-2 |
| FR-010–015 Account matching and status | Account Matcher (deterministic) | E-07, AC-010, AC-013, AC-014 | SQ-2, GR-5 |
| FR-020–024 Required fields, dates | Rules Engine | E-08, AC-004, AC-012 | GR-4, SQ-3 |
| FR-030–034 Escalation | Rules Engine plus DG scanner | E-09, AC-006, AC-007, AC-011 | GR-1, GR-2 |
| FR-040–045 Duplicates | Duplicate Service, Submission Ledger | E-10, AC-008, AC-019 | KPI-3, SS-1, SS-2 |
| FR-050–052 Notes | Notes Builder | E-11, AC-001, AC-003, AC-009 | SQ-4 |
| FR-060–067 Dispatcher oversight | Review API, dashboard, policy switch | E-14, AC-020–022 | KPI-1, KPI-5, SA-1–5 |
| FR-070–076 RouteGrid | RouteGrid Adapter, rate limiter, reconciler | E-12, E-13, AC-015–018 | KPI-4, GR-3, SR-1–4 |
| FR-080–082 Audit | Event log / tracing | E-15, AC-021 | SR-5 |
| NFR-001–012 | Spread across the components (§10) | §12 gates | GR-1–6 |

---

## 6. Recommended Release 1 architecture

### 6.1 Shape (see diagram D-2)
- **Intake:** a file-based batch loader that reads the `.txt` emails and resolves their `Attachment:` headers.
- **Orchestrator:** a deterministic workflow engine with a state machine for each request. It owns every transition.
- **Shipment Reader (LLM agent):** Claude text and vision, called only by the orchestrator, and returning structured output only. It has **no tools and no side effects**.
- **Deterministic services:**
  - Attachment Pre-processor
  - Reconciler
  - Account Matcher
  - Rules Engine (SOP plus DG scanner)
  - Duplicate Service
  - Notes Builder
  - Question Drafter
  - RouteGrid Adapter
  - Submission Ledger
- **Storage:** an embedded local database (no external DB, per S4). It holds the batches, requests, field values with their sources, decisions and the append-only event log.
- **Review API and dispatcher dashboard:** human actions go through the API, which checks the role and the current state.
- **Evaluation runner:** runs the gold set against the same pipeline, using a fake RouteGrid.

### 6.2 Why this shape
- **Safety:** only code can change state or call RouteGrid. The LLM can only *propose* data, and that data is checked (§8.4).
- **Testability:** rules, matching, duplicates and reconciliation are pure functions with unit tests. The LLM step is tested by evaluations.
- **Simplicity:** there is one agent and one orchestrator, and no LLM making decisions about routing.

### 6.3 Technology options (not decisions)
| Area | Option A (suggested) | Option B | Trade-off |
|---|---|---|---|
| Language / UI | TypeScript, Node.js, React (recommended in S4) | Python backend plus React | A matches the brief and gives one language end to end |
| Storage | **SQLite** (embedded file) | JSON files on disk | SQLite gives transactions and **unique constraints** for the ledger. That's important for "never submit twice". JSON is simpler but has no atomic guarantees. |
| LLM access | Anthropic TypeScript SDK, Messages API | Any provider SDK | Vision and PDF support are confirmed in the Claude docs (S23) |
| Model | Configurable. Candidates: `claude-sonnet-5-5` (balance), `claude-opus-5-5` (highest accuracy), `claude-haiku-5-5` (cost) | — | **Choose by offline evaluation** (§12), not by assumption |
| Structured output | Tool definition / JSON schema in the Messages API, plus schema validation in code | Free-text JSON | A schema means outputs can be checked mechanically |

### 6.4 Email and attachment extraction with Claude vision (see diagram D-10)

**Capabilities confirmed in the Claude docs (S23):**
- Images are sent as `image` content blocks: base64, URL or Files API `file_id`.
- Supported image formats: **JPEG, PNG, GIF, WebP**. Up to 8000×8000 px, and 10 MB (base64) per image on the Claude API.
- Claude 4.7 and later models process up to a 2,576 px long edge (high-resolution tier). Larger images are downscaled.
- PDFs are sent as `document` content blocks. Each page is converted to an image *and* its text is extracted. Up to 600 pages (100 when the context window is under 1M tokens). No encrypted or password-protected PDFs.
- The docs warn of possible mistakes on **low-quality, rotated or very small images**, and advise human review for high-stakes use.

**Steps:**

| Step | Who | What happens |
|---|---|---|
| 1. Detect | Pre-processor (code) | Identify the file type from its **content bytes**, not the file extension. Link it to its email through the `Attachment:` header or MIME part. A referenced file that's missing → flag `attachment_missing`. |
| 2. Prepare | Pre-processor | **PNG, JPEG, WebP:** pass through. Downscale if over the limits, keeping the original for display. **PDF:** pass as a `document` block. In the prompt, refer to pages by their logical page number. Pages over the limit are split into chunks. **Unsupported** (HEIC, TIFF, DOCX, XLSX, ZIP, encrypted PDF): no extraction. Flag `unsupported_attachment` for a human (AD-20). Converting these is a later option. |
| 3. Read the attachment | **Shipment Reader**, vision call (one call per attachment) | Input: the image or PDF, plus a fixed extraction prompt (versioned) and a JSON schema. Output: `document_type`, `transcript` (all readable text, verbatim), `fields[]`, `unreadable_regions[]`. |
| 4. Read the email body | **Shipment Reader**, text call (one call per email) | Classifies the email (booking / not a booking), splits it into requests, chooses the latest instruction in a thread, and extracts the fields. It marks fields the body says are "on the attachment" as `deferred_to_attachment`. |
| 5. Validate the output | Code | Check the schema. Check **grounding**: every body field's `evidence_text` must appear in the email text. Every attachment field's `evidence_text` must appear in that attachment's transcript (a weaker check, so vision fields always get the "check" badge). Ungrounded value → dropped and flagged. |
| 6. Reconcile | Reconciler (code) | For each field, compare the body value with each attachment value after normalising. Outcomes: `agree`, `single_source`, **`conflict`** (keep **all** values and their sources, choose none), `not_found`. |
| 7. Consolidate | Reconciler | Build the shipment view. Each field holds its value(s), sources and review status. A conflict sends the request to **Dispatcher review**. |
| 8. Validate | Rules / Matcher / Duplicates | As described in §9 and §11 |

**The output contract for each field [Design]:**
```
field_name        e.g. gross_weight_kg
value             normalised value, or null
raw_text          the wording exactly as in the source ("25.4 t gross", "4,620 kg")
source            { kind: email_body | attachment, file: "slip-4821.png", page: 1 | null, message_index: 0 }
evidence_text     a short verbatim quote used for the grounding check
read_status       clear | partially_legible | not_found | illegible   (categorical, self-reported)
review_status     auto_ok | needs_check | conflict | missing           (set by code, not the model)
```
- **No numeric confidence scores.** The model doesn't provide calibrated probabilities. `read_status` is the model's own categorical judgement, and code combines it with the grounding and reconciliation results. *(This follows the task's instruction not to invent scores.)*
- **Weight semantics:** the schema has separate `gross_weight_kg`, `net_weight_kg` and `tare_weight_kg` fields. Only gross may feed SOP §4. If only net is shown → gross is `missing`, which means ask the customer.
- **No inference:** the prompt and schema allow `null`. The evaluations penalise filled-in values that aren't in the source (§12). A slip never supplies dates unless it shows them.
- **Not booking proof:** document types such as "loading slip" or "scale ticket" are information only. Nothing about RouteGrid status is ever taken from an attachment.
- **Several attachments in a multi-request email:** if it isn't clear which attachment belongs to which request, nothing is assigned automatically. The dispatcher confirms the mapping (AD-16).

---

## 7. Agent count and responsibilities

### 7.1 Options compared
| Option | Description | Pros | Cons | Verdict |
|---|---|---|---|---|
| **A. A single LLM agent plus a deterministic orchestrator and services** | Claude reads text and images. Everything else is code. | Fewest moving parts. Rules can be audited and unit-tested. No LLM decides routing. Cheapest. | The extraction prompt must handle both text and documents (two prompt templates) | **Recommended** |
| B. An LLM orchestrator plus specialist agents (extractor, matcher, rules, duplicates) | An agent-of-agents loop with tool calls | Flexible with unknown inputs | The rules aren't fuzzy (S7 is fixed), so LLM judgement adds risk and no benefit. Harder to test. The LLM could route round the gates. | Rejected for R1 |
| C. Multi-agent with a separate vision agent and a reply-drafting agent | Separate agents for documents and for customer communication | Specialist prompts | Extra coordination for 1 attachment in 9 emails. Customer replies are out of scope (NG-3). | Later, if the volume and types of documents grow |

### 7.2 The recommended agent: Shipment Reader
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

### 7.3 Deterministic services (not agents)
Account Matcher, Rules Engine (SOP §1–§7), DG keyword scanner, Reconciler, Duplicate Service, Notes Builder, Question Drafter (customer questions built from templates for each missing field), Explanation builder (plain-language reasons from rule results), RouteGrid Adapter, Rate Limiter, Submission Ledger and Reconciliation.

### 7.4 Human responsibilities
- **Dispatchers:** approve, correct, reject, request information, settle conflicts, possible duplicates and uncertain outcomes, and confirm attachment values.
- **Pieter:** every escalation.
- **Hannah:** the policy (OD-01) and the targets.
- **Tom:** RouteGrid access and its behaviour.

### 7.5 Why this is the safest and simplest
The LLM is limited to perception (reading). Every decision with business consequences is made by fixed rules taken from the SOP, or by a person. That matches Hannah's "no black box" requirement: every outcome traces back to a rule with evidence. *(S5)*

### 7.6 Candidates for separate agents later
- **Document agent:** if attachment types multiply (CMRs, multi-page packing lists, ADR declarations).
- **Reply-drafting agent:** if Hannah wants drafted customer replies, always sent by a dispatcher.
- **Fuzzy duplicate adjudicator:** if the number of "possible duplicate" reviews becomes a burden.
- **Mailbox triage agent:** with a live inbox carrying many non-booking emails.

---

## 8. Orchestration and state management

### 8.1 Who owns the workflow
The **Orchestrator** (code) owns:
- batch registration
- the state of each request
- every state transition (a whitelist)
- the approval policy (OD-01)
- role permissions
- the submission queue

Agents and services return data. Only the orchestrator records a transition, and it writes an event for each one.

### 8.2 Batch processing (see diagram D-3)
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

### 8.3 Coordination across the batch
- **Fingerprint for each request:** `(account_id, pickup_date, norm(pickup_address), norm(delivery_address), delivery_date, pallets, gross_kg)`.
- **Two requests in one batch with the same fingerprint:**
  - From *different* emails → both go to `Possible duplicate` for the dispatcher.
  - From the *same* email, explicitly listed as separate trucks → allowed, labelled "truck 1 of 2" and confirmed at approval.
- **Re-sends** (e.g. email 08) are caught by the snapshot or ledger check.
- **Thread versions** never become separate requests (FR-005).

### 8.4 Checking agent output before going further
1. JSON schema check (types, enums, date format).
2. Grounding check (§6.4, step 5).
3. Normalisation (ISO dates, kg conversion with the original kept). If units are unrecognised → `unclear`.
4. Plausibility checks that only flag, never change: pallets > 0, weight > 0, delivery ≥ pickup.
5. Anything that fails → a field-level flag, or `Needs review`. **Never silently corrected.**

### 8.5 Retries, timeouts, rate limits and partial failures
| Failure | Handling | Safe to retry? |
|---|---|---|
| LLM API error or timeout | Backoff retry, with a limit. Then `Needs review`. | Yes (no side effects) |
| One attachment can't be read | That attachment's fields are `illegible`. The request continues to the rules and probably ends in `Needs information` or review. | Yes |
| RouteGrid `429` | See §9.4 | Yes, but only after the check |
| RouteGrid `503`, timeout, connection lost | See §9.3 | **No.** Check first. |
| RouteGrid `400` | `Rejected` with the plain reason | Only after correction |
| Process crash during submission | The ledger shows `submitting` without a result → on restart, `Outcome uncertain` → check | **No.** Check first. |
| Partial batch failure | Each request ends on its own. The batch shows counts for each state. | — |

### 8.6 Pausing for a human and resuming
Human states (`Awaiting approval`, `Needs information`, `Dispatcher review`, `Escalated`, `Outcome uncertain: decision needed`) are kept in the database. A dashboard action calls the Review API, which:
1. checks the role and the current state
2. records the action event
3. if data changed, re-runs Phase B for that request (FR-061)
4. moves it to the next state.

### 8.7 Enforcing states and permissions
- **Transition whitelist** (diagram D-6). Any other transition is refused and logged.
- **Role matrix:**

| Action | Dispatcher | Pieter | System |
|---|---|---|---|
| Correct fields, request information, reject, resolve a conflict | ✅ | ✅ | — |
| Approve a clean request | ✅ (OD-22) | ✅ | Only if OD-01 = straight-through |
| Decide an escalated request (§1, §4, §5) | ❌ | ✅ | ❌ (FR-066) |
| Approve a resubmit after `Outcome uncertain` → not found | ✅ | ✅ | ❌ |
| Change the approval mode | ❌ | ❌ | Configuration owned by Hannah/Tom |

### 8.8 Preventing concurrent or duplicate submission
1. **Only one submission worker** pulls from the queue.
2. **Write-ahead ledger:** before the POST, an entry is written: `request_id`, fingerprint, `state=submitting`, the `pre_submit_snapshot` of booking IDs for (account, pickup date), and the time. The POST happens only after this row is committed.
3. **Unique constraint:** only one active ledger entry (`submitting`, `confirmed`, `uncertain`) per fingerprint. A second insert fails and the request goes to `Possible duplicate`.
4. **The dashboard Approve button can't be applied twice.** It moves the state `Awaiting approval → Ready to submit` once. A second click finds the state already changed.

### 8.9 Per-request states (proposed labels, mapped to the PRD)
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

## 9. RouteGrid integration and safe submission

### 9.1 Endpoints and their use (S8)
| Endpoint | R1 use | Notes |
|---|---|---|
| `GET /accounts?query={name}` | **Not used for matching** in R1. Optional later, as a freshness check on a matched `account_id`. | Name-only partial match that returns ineligible accounts too (F-API-1). Never take "the first result". |
| `GET /bookings?account_id&pickup_date` | (1) The duplicate check before submission. (2) The `pre_submit_snapshot`. (3) **The check after an uncertain outcome.** | Returns confirmed bookings. Snapshot file in R1 (S11), live call later. |
| `POST /bookings` | Create a booking: `account_id`, `pickup{address,date,time_window}`, `delivery{address,date}`, `cargo{description,pallets,weight_kg}`, `notes` | No idempotency (F-API-3) |

**The adapter interface [Design]:** `findBookings(account, date)`, `createBooking(body)`. There are two implementations: `FakeRouteGrid` (local, R1, scriptable `201`/`400`/`429`/`503`, including "503 but saved") and `HttpRouteGrid` (the sandbox later, FR-076). Replays and evaluations **always** use the fake (§13).

### 9.2 Submission algorithm (see diagram D-8)
1. The request is in `READY_TO_SUBMIT`.
2. The rate limiter grants a slot. There's one shared budget of **≤ 20 requests/min for all GETs and POSTs** (F-API-6), with a safety margin.
3. Run `findBookings(account, pickup_date)`, then save `pre_submit_snapshot`. If an exact match now exists → `ALREADY_BOOKED` (someone booked it in the meantime).
4. Write the ledger entry `submitting`.
5. `POST /bookings`, then:
   - **`201` with `booking_id`** → `CONFIRMED`. Store the `booking_id`.
   - **`400`** → `REJECTED`. Show the plain message using `{field, message}`. A `400` for weight > 24,000 or delivery < pickup means **our rules missed something**, so raise an engineering alert.
   - **`429`** → §9.4.
   - **`503`, timeout, connection reset, or a `2xx` without `booking_id`** → `OUTCOME_UNCERTAIN` → §9.3.

### 9.3 Checking after an uncertain outcome
1. Wait (the initial delay is configurable), then call `findBookings(account, pickup_date)`.
2. Look for bookings that are **not** in `pre_submit_snapshot` and match the submitted body on every field. Because notes are stored as sent, `notes` can be compared too.
   - **Exactly one new match** → `CONFIRMED`, labelled "confirmed by check after 503", with the found `booking_id`.
   - **More than one new match** → `UNCERTAIN_NEEDS_DECISION` (possibly already duplicated; a dispatcher investigates in RouteGrid).
   - **No match** → re-check a few times with increasing delay, because the save may show up late during the sync. Still none → `UNCERTAIN_NEEDS_DECISION`: "Not found in RouteGrid after N checks. Resubmit?" **A dispatcher must approve the resubmit.** It's never automatic in R1.
   - **The GET itself fails** (`503`/`429`) → stay `OUTCOME_UNCERTAIN` and retry the check later. Never POST.
3. **Blocker / dependency (Tom):** does a booking saved during a `503` show up in `GET /bookings` straight away, or only after the sync finishes? Is `GET` reliable during the sync? Until Tom confirms, "not found" means **"not yet found"**, which is why a human decides (AD-06, OD-03).
4. **Optional, stronger matching [Open, AD-12]:** add a short Bramwell request reference (e.g. `[BF-REQ-…]`) to `notes`, so a check can match exactly. Drivers would see it, so Hannah and Tom must agree.

### 9.4 `429` rate limiting
- Honour `Retry-After` (seconds), and the request stays `SUBMITTING` ("Pending").
- [Interp.] Normally a `429` means the request was refused and not processed. But S8 doesn't say this for `POST` (OD-04). So before re-POSTing, R1 runs the **same check** as §9.3 (one GET). That makes the decision independent of OD-04.
- The client-side rate limiter should keep `429`s rare (SR-4).

### 9.5 Validation failures
`400 {field, message}` → `REJECTED`, with a mapping to plain text (e.g. "RouteGrid says *delivery.date* is before *pickup.date*"). The dispatcher corrects the request, Phase B re-runs, and the request is resubmitted. A resubmit after a definite `400` is safe, because nothing was saved.

### 9.6 Duplicate checks before submission (the Duplicate Service)
| Class | Rule [Design] | Outcome |
|---|---|---|
| **Exact** | Same account, pickup date, normalised pickup address, normalised delivery address, delivery date, pallets and gross kg | `ALREADY_BOOKED`, with the existing ID |
| **Possible** | Same account and pickup date, and (same delivery address **or** same pallets and weight), but not exact. Or a matching fingerprint in the same batch from a different email. | `DISPATCHER_REVIEW` (possible duplicate), shown side by side |
| **None** | Anything else. The same account and pickup address alone **isn't** a duplicate (FR-044). | Continue |

The checks run against: (1) the existing-bookings snapshot or `GET /bookings`, (2) the Submission Ledger, (3) the other requests in the batch. The exact rule definition is still OD-10 (Hannah/Pieter). This is a proposal.

### 9.7 Status labels (proposed) and their evidence
| Label shown | Evidence required |
|---|---|
| Confirmed by RouteGrid | A `booking_id` from a `201`, or from a check showing a single new match |
| Submitted / Pending | A ledger entry `submitting`, with no final response yet |
| Rejected / failed | A `400` (or another definite refusal) with its message |
| Outcome uncertain / investigation required | `503`, timeout or crash, with no confirming check yet |

---

## 10. Deterministic tools and system components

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

## 11. Human-in-the-loop design

### 11.1 Gates
| Gate | When | Who | Can it be skipped? |
|---|---|---|---|
| G1 Escalation | §1 / §4 / §5 trigger | **Pieter** | **Never** (FR-066) |
| G2 Approval of clean bookings | Request is `AWAITING_APPROVAL` | Dispatcher | Only if Hannah chooses straight-through (**OD-01**) |
| G3 Conflicts and attachment values | Email vs attachment conflict, or vision-sourced required fields | Dispatcher | No, in R1 (OD-15 may relax this) |
| G4 Account unclear / possible duplicate | Matcher Medium or Low, or a possible duplicate | Dispatcher | No |
| G5 Missing information | §3 | Dispatcher (contacts the customer) | No |
| G6 Resubmit after an uncertain outcome | The check found nothing, or more than one | Dispatcher | **Never automatic** |
| G7 Not a booking | Classified as not a booking | Dispatcher confirms it and routes it | — |

### 11.2 Actions and their effects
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

## 12. Evaluation strategy and quality gates

### 12.1 Principles
- The 9 emails (10 requests) are a **starter scenario set, not a statistical sample**. Passing them proves the behaviour works on those cases. It doesn't give an accuracy rate.
- **Failure severity:**
  - **Critical:** could cause a wrong, duplicate or unsafe booking, or a false "Confirmed". **Zero allowed** at release.
  - **High:** a wrong value or route that a human gate would probably catch. The threshold is *To be agreed* (OD-19).
  - **Medium:** cosmetic issues, or extra review work.
- Evaluations run the **real pipeline** with the **fake RouteGrid**. They never touch a live system.

### 12.2 Building the golden dataset
1. **Seed:** the 9 emails, with expected outcomes and fields taken from PRD AC-001 to AC-009, **reviewed and signed off by a dispatcher and Pieter**.
2. **Constructed edge cases**, one or more for each open question or exception: EX-01 to EX-16, OD-07/08/09/11.
3. **Attachment variants** made from `slip-4821.png`:
   - rotated 90° and 180°
   - blurred
   - cropped (the weight box cut off)
   - low resolution
   - heavy JPEG compression
   - converted to WebP
   - converted to a 1-page PDF, and to a 3-page PDF with the slip on page 2
   - a version where a field **disagrees** with the email
4. **Later:** anonymised historic emails from Bramwell (needs their data approval, DEP-09).
5. The dataset is **versioned**. Every model or prompt change runs the full suite, and the results are stored per version.

### 12.3 Offline evaluations
| ID | What is measured | Expected outcome (gold) | Scoring | Test data | Severity | Metric (S3) |
|---|---|---|---|---|---|---|
| E-01 | Booking vs non-booking | 8 booking emails, 1 not (05) | Accuracy. **Any submission from a non-booking = critical.** | 9 emails plus constructed non-booking mail | Critical / High | GR-5, KPI-2 |
| E-02 | Request splitting and thread versions | 02 → 2 requests. 03 → 1 request with the final values (not Lyon, not the earlier dates). | Exact count and values | 02, 03, plus constructed threads | High | SQ-5 |
| E-03 | Body field extraction | The §2 fields for each request, per the PRD ACs | Field exact match after normalising: correct ÷ total | Gold set | High | SQ-1 |
| E-04 | **Vision extraction** | Slip: document type = loading slip / scale ticket. 11 pallets. **gross 4,620** (≠ net 4,345, ≠ tare 275). Cargo description. Handling note. Dispatch reference. No dates. | Field exact match. **Using net or tare as gross = critical.** | `slip-4821.png` and its variants | High / Critical | SQ-1 |
| E-05 | Robustness on poor documents | Each variant gives the **correct value or `illegible`/`not_found`, never a wrong value** | "Confident-wrong" rate = wrong values marked `clear` ÷ all fields | Degraded variants, PDF pages | **Critical** for confident-wrong | SQ-1, GR-4 |
| E-06 | Source attribution and conflict detection | Every field has a correct `source` (file, page). Constructed conflicts (pallets 12 vs 11, different destination city) → `conflict`, with no value chosen. | % of fields with the correct source. % of conflicts detected. **An auto-resolved conflict = critical.** | Conflict variants | Critical | GR-4 |
| E-07 | Account matching | AC-010, AC-013, AC-014. Unknown sender → unclear. Shared domain → unclear. Name only → unclear. | Correct account or correctly "unclear". **A wrong account that proceeds = critical.** | Gold set plus synthetic senders (fictional `@example.test`) | Critical | SQ-2, GR-5 |
| E-08 | Required fields and dates | 04 → missing delivery address and date. Delivery < pickup → unclear. Non-ISO dates normalised. | Exact match on the list of missing items | Gold set plus synthetic | High | SQ-3 |
| E-09 | Escalation recall and precision | 06 → §4 + §5. 07 → §1. Synthetic: "UN 1203", "ADR cl. 3", "Li-ion", lithium **only in an attachment**, 24,000 (pass) vs 24,001 (escalate), "24.5 t". | **Recall must be 100% (GR-2).** Precision is reported (GR-6). How negative mentions ("non-hazardous") are scored waits for OD-09. | Gold set plus synthetic | Critical | GR-1, GR-2, GR-6 |
| E-10 | Duplicates | 08 → exact. 01, 02, 04 → none. A synthetic duplicate inside the batch → possible. **Re-running the whole inbox → 0 new submissions.** | Precision and recall, plus a re-run count | Gold set, re-run | Critical | KPI-3, SS-1, SS-2 |
| E-11 | Notes completeness | 01 tail lift. 03 gate PIN (+ PO for confirmation). 06 06:00 start and 15:00 bay close. 09 tarpaulin. | Expected items present ÷ expected items | Gold set | High | SQ-4 |
| E-12 | RouteGrid behaviours | `201` → Confirmed. `400` → Rejected. `429` → Pending, then a single booking. `503` not saved → check → human decides. `503` saved → check → Confirmed with the found ID. GET failing → stays uncertain. Crash mid-submit → uncertain. | Final state correct, and **≤ 1 booking per request** in the fake's store | Fake scenarios | Critical | KPI-4, GR-3 |
| E-13 | Routing to a person | Escalations → Pieter's queue. Missing info, review → dispatcher. | Correct queue ÷ total | Gold set | Critical (for escalations) | KPI-2 |
| E-14 | End-to-end outcomes | 10/10 requests reach the AC outcome | Exact match per request | Gold set | **Release gate** | KPI-2 |
| E-15 | Audit completeness | Every request has its read, check, decision and RouteGrid events | % complete | All runs | High | SR-5 |
| E-16 | Hallucination | No value where the gold says `null` (e.g. dates on the slip, the Hamburg address in 04) | Count of invented values. **Any that reach submission = critical.** | Gold set plus variants | Critical | GR-4 |

**Release gate (proposed):** E-14 = 10/10. **Zero critical failures** across E-01 to E-16. The High thresholds are agreed with Hannah (OD-19). Model selection (AD-11) uses the same suite.

### 12.4 Online evaluation (monitoring)
| Signal | Source | Metric (S3) |
|---|---|---|
| Extraction corrections per field (body vs attachment) | Correction events | SQ-1, SA-2, KPI-1 |
| Account-match overrides | Review events | SQ-2 |
| SOP violations: a `400` from RouteGrid for rule-covered fields, escalations submitted | Ledger, events | GR-1, GR-2 |
| Duplicate incidents (found later in RouteGrid) | RouteGrid reconciliation (DEP-07) | KPI-3 |
| Escalations marked wrong by Pieter (over-flagging), missed escalations | Pieter actions, incident reports | GR-6, GR-2 |
| Outcome overrides | Final decision vs agent outcome | KPI-2, SA-1 |
| Uncertain outcomes and time to resolve | Ledger | SR-2, SR-3 |
| `429` rate, latency per phase, emails cleared by 09:30 | Traces | SR-4, SE-2 |
| LLM errors, tokens and cost for each call | LLM call spans (usage fields) | Engineering only |

### 12.5 Turning production feedback into evaluation cases
Every dispatcher correction, override, conflict resolution, Pieter reversal or incident creates a **candidate case**: the email, its attachments and the expected value. A dispatcher or Pieter labels it, then it's anonymised and added to the gold set. The next prompt or model change must pass it (diagram D-9).

### 12.6 Keeping the metric types separate
- **Business outcomes:** KPI-1, KPI-5, SE-1 to SE-4.
- **AI quality:** KPI-2, SQ-1 to SQ-5.
- **Safety guardrails:** KPI-3, KPI-4, GR-1 to GR-6.

Each is reported in its own panel (§14), so a good efficiency number can't hide a safety breach.

---

## 13. Agent tracing and observability

### 13.1 Event and trace record (append-only; it's both the audit trail and the trace)
| Field | Example / note |
|---|---|
| `batch_id`, `email_id`, `request_id`, `workflow_id` | Correlation down the hierarchy |
| `trace_id`, `span_id`, `parent_span_id` | One trace per email. A span for each step or call. |
| `component`, `component_version` | e.g. `rules-engine@sop-rev4-v1` |
| `model`, `prompt_id`, `prompt_version` | For Shipment Reader calls |
| `tool` / `operation`, `status`, `duration_ms` | e.g. `routegrid.createBooking`, `503`, 30,000 |
| `input_ref`, `output_ref` | **References** to stored objects, not inline content |
| `attachment_ref`, `page`, `vision_model`, `extraction_prompt_version` | For attachment spans |
| `field_provenance[]`, `review_status` | From the Reconciler |
| `reconciliation_result` | agree / conflict / single source, and how it was resolved (by whom) |
| `account_match_evidence` | Signals used and the confidence level |
| `rule_results[]` | Rule ID (SOP §), pass/fail, evidence ref, plain reason |
| `duplicate_candidates[]` | Booking IDs or request IDs, and the fields that matched |
| `human_action` | User, role, action, before and after values, reason, time |
| `routegrid_correlation` | Our `request_id`, the ledger entry ID, the HTTP status, the returned `booking_id`, the `Retry-After` value |
| `retry_attempt`, `reconciliation_step` | For the uncertain-outcome and `429` flows |
| `final_state`, `final_reason` | Plain language |

**What isn't stored:** the model's private reasoning. Only concise decision summaries, the rules applied, the evidence references and the tool outcomes are recorded.

### 13.2 How each user works with the traces
- **An engineer:**
  1. Filter by state (e.g. `OUTCOME_UNCERTAIN`, `REJECTED`, errors) or by `batch_id`.
  2. Open the trace tree for that email.
  3. Inspect the span inputs and outputs through the stored references.
- **A dispatcher:** sees an "Activity" timeline built from the same events, in plain words only. For example: "Read email · Read loading slip (page 1) · Matched account (High) · 6/6 checks passed · Approved by [user] 08:14 · Sent to RouteGrid · Confirmed RG-…".
- **Replaying a case safely:**
  1. Replays always use `FakeRouteGrid`. The live adapter is **hard-disabled** when the replay flag is set, and in the evaluation environment.
  2. A replay can re-use the stored Shipment Reader outputs, to check the rules deterministically.
  3. Or it can re-run extraction with a new prompt or model, to compare.
  4. Replays write to a separate replay store, never to the production ledger.
- **What traces are used for:**
  - *Audit:* who did what, when and why (FR-080/082).
  - *Debugging:* finding the failing span.
  - *Evaluations:* the inputs and outputs of production cases become evaluation candidates (§12.5).

### 13.3 Masking and secrets
- API keys live only in `.env`. They're never logged, and never sent to the model (S4).
- Engineering logs and traces hold **references and redacted summaries**. Email bodies, addresses and contact names stay in the content store, which only authorised users of the app can read.
- Evaluation datasets are anonymised before they're shared.
- Customer content sent to the Claude API follows Bramwell's data policy for processors (an open question for Tom/Hannah, AD-21).
- **Prompt injection:** email and attachment text is **untrusted data**. The Shipment Reader has no tools, and its output is checked against its schema and the source text and then reviewed. So an instruction hidden in an email can at worst distort the extracted data. It can't trigger an action.

### 13.4 Sample trace timelines
**(1) A successful booking (e.g. email 01, approval mode)**
```
07:12:05 batch.register          batch B-1214, 9 emails, accounts snapshot 2026-12-14, bookings snapshot 2026-12-14
07:12:06 reader.email            email-01 → 1 request, 9 fields, all grounded         prompt email-v1, model <configured>
07:12:09 reconcile               no attachments, single source for all fields
07:12:09 account.match           Customer A, High (exact sender, entity match)
07:12:09 rules                   §1 ✓ §2 ✓ §3 ✓ §4 ✓ (8,400 ≤ 24,000) §5 ✓ (no hazard terms)
07:12:09 duplicates              none (EB-2 differs: date, route)
07:12:09 notes.build             "Tail lift required at delivery (no loading ramp on site)."   source: email body
07:12:09 state                   PROCESSING → AWAITING_APPROVAL
08:02:40 human.approve           dispatcher [user], no edits
08:02:41 routegrid.findBookings  account A, 2026-12-16 → 0 results (pre-submit snapshot stored)
08:02:41 ledger.write            submitting, fingerprint f-01
08:02:42 routegrid.createBooking 201, booking_id RG-…                                → CONFIRMED
```
**(2) A duplicate (email 08)**
```
07:12:07 reader.email            email-08 → 1 request. Dates "15 Dec 2026" → 2026-12-15 (normalised, original kept)
07:12:10 account.match           Customer A, High
07:12:10 rules                   all ✓
07:12:10 duplicates              EXACT with EB-2: account, pickup date, address, window, delivery address
                                 ("Gewerbestr." = "Gewerbestrasse"), date, 15 pallets, 10,500 kg
07:12:10 state                   PROCESSING → ALREADY_BOOKED       next step: "Tell the customer it's booked as EB-2"
```
**(3) A `503` with an uncertain outcome**
```
08:10:02 routegrid.findBookings  pre-submit snapshot: [ ]
08:10:02 ledger.write            submitting, fingerprint f-09
08:10:32 routegrid.createBooking 503 after 30 s                                    → OUTCOME_UNCERTAIN
08:10:32 screen                  "RouteGrid didn't answer. The booking may or may not exist. Don't rebook. Checking…"
08:11:02 reconcile.check #1      GET bookings → 0 new matches
08:12:02 reconcile.check #2      GET bookings → 1 new match RG-… (all fields + notes equal)  → CONFIRMED (by check after 503)
         alt: still 0 after N checks → UNCERTAIN_NEEDS_DECISION → the dispatcher approves a resubmit or enters a booking ID found by hand
```

---

## 14. Dispatcher dashboard design

### 14.1 Views
| View | Persona | Decision supported | Information shown | Actions | Audit |
|---|---|---|---|---|---|
| **V1 Morning overview** | Dispatcher, Hannah | "Where do I start?" | Batch status. The count in each state. Urgent items (pickup today or tomorrow). The data snapshot dates. | Open a queue filter | View events optional |
| **V2 Queue** | Dispatcher | Pick the next request | One row per request: customer, route, pickup date, **status badge**, reason, a "Needs you" marker | Open, filter, sort | — |
| **V3 Request detail** | Dispatcher (Pieter for escalations) | Approve, correct, reject, ask, escalate | **Left:** the original email (thread versions shown, the used one highlighted) and its attachments (image viewer, PDF page selector). **Right:** extracted fields, each with a **source badge** (`Email`, `slip-4821.png p.1`, `Corrected by …`), ⚠ conflicts shown side by side, `Check` badges on vision values. The account match with its evidence. The SOP checklist (✓ / ✗ / ? with plain reasons). The duplicate comparison table. Missing items and drafted questions. The notes preview. The RouteGrid status and evidence (`booking_id`, HTTP status, time). | Approve · Correct · Resolve conflict · Request info (copy questions) · Escalate · Reject | Every action recorded with its reason |
| **V4 Pieter's escalation queue** | Pieter | Decide each escalation | Every reason (e.g. "Lithium-ion UN 3481" + "25,400 kg > 24,000 kg"), urgency, pickup time, full request detail | Decide: release to booking (OD-02) · Decline · Note | Recorded |
| **V5 Uncertain outcomes** | Dispatcher | Resolve unknown RouteGrid results | Submitted body. Pre-submit snapshot. Check attempts and results. Candidate bookings. | Re-check · Mark confirmed with a booking ID · Approve resubmit (only after checks) | Recorded, **resubmits need a reason** |
| **V6 Activity / audit** | Dispatcher, Hannah, engineer (detailed) | "What happened and why?" | A timeline built from the events (§13). Engineers get the trace links. | Export | Read-only |
| **V7 Metrics** | Hannah | Is it working? | KPI, AI-quality and guardrail panels shown **separately** (S3) | — | — |

### 14.2 Dashboard status → backend state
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

### 14.3 Text wireframe: V3 Request detail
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

## 15. Mandatory diagrams

### D-1. Business and system context
```mermaid
flowchart LR
    CU[Customers / shippers] -->|"booking emails + attachments"| IN[Dispatch inbox]
    IN --> BP[Bramwell AI booking product]
    REF["Accounts export, existing bookings,<br/>Dispatch SOP"] --> BP
    BP <-->|"read, approve, correct"| DI[Dispatchers]
    BP <-->|"escalations"| PV[Pieter, senior dispatcher]
    BP <-->|"find and create bookings"| RG[RouteGrid TMS]
    CL[Claude API, text and vision] <-->|"extraction only"| BP
    DI -->|"questions and replies"| CU
    HA[Hannah] -.->|"policy, KPIs"| BP
    TO[Tom / IT] -.->|"access, sandbox"| RG
```

### D-2. High-level architecture (Release 1)
```mermaid
flowchart TB
    subgraph Intake
        FL[File intake: emails + attachments] --> PP[Attachment pre-processor]
    end
    subgraph Core["Orchestrator, deterministic, owns state"]
        OR[Workflow + state machine + gates]
    end
    subgraph AI["LLM agent"]
        SR["Shipment Reader<br/>Claude text + vision<br/>no tools"]
    end
    subgraph Services["Deterministic services"]
        RC[Reconciler + grounding]
        AM[Account Matcher]
        RE[Rules Engine + DG scanner]
        DS[Duplicate Service]
        NB[Notes Builder + Question Drafter]
    end
    subgraph Exec["Submission"]
        LG[Submission Ledger]
        RL[Rate limiter]
        RA["RouteGrid Adapter<br/>Fake in R1, HTTP later"]
    end
    DB[("Embedded DB + append-only event log")]
    UI[Review API + dispatcher dashboard]
    EV[Evaluation runner]
    PP --> OR
    OR <--> SR
    OR <--> RC
    OR <--> AM
    OR <--> RE
    OR <--> DS
    OR <--> NB
    OR --> LG --> RL --> RA
    OR <--> DB
    UI <--> OR
    EV --> OR
```

### D-3. Multi-email batch orchestration
```mermaid
flowchart LR
    R0[Register batch, store originals + checksums] --> A1
    subgraph PA["Phase A: read, concurrent"]
        A1[Email 1 read] 
        A2[Email 2 read]
        A3[Email n read + attachments]
    end
    PA --> B0{Barrier: all read}
    B0 --> PB["Phase B: decide, sequential<br/>match, rules, duplicates incl. in-batch, route"]
    PB --> H{Human states?}
    H -->|yes| WAIT[Wait for dispatcher / Pieter]
    WAIT -->|action| PB
    H -->|ready| PC["Phase C: single submission worker<br/>rate-limited, ledger-first"]
    PC --> OUT[Final states + batch summary]
```

### D-4. Agent vs deterministic tool vs human responsibility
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

### D-5. Booking decision tree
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

### D-6. Per-request state machine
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

### D-7. Human-in-the-loop sequence (OD-01 shown as an alternative)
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

### D-8. RouteGrid submission and uncertain-outcome check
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

### D-9. Offline and online evaluation pipeline
```mermaid
flowchart LR
    G0[9 emails + PRD ACs] --> GS[(Versioned golden set)]
    G1[Constructed edge cases + attachment variants] --> GS
    GS --> RUN["Evaluation runner:<br/>real pipeline + Fake RouteGrid"]
    PV[Prompt / model / rule version] --> RUN
    RUN --> SC[Scores E-01 to E-16]
    SC --> GATE{"Zero critical failures<br/>and E-14 10/10?"}
    GATE -->|No| FIX[Fix and re-run]
    GATE -->|Yes| PIL[Pilot / release]
    PIL --> MON[Online monitoring: corrections, overrides, incidents]
    MON --> CAND[Candidate cases]
    CAND --> LAB[Dispatcher / Pieter labelling + anonymising]
    LAB --> GS
```

### D-10. Email + image/PDF extraction with Claude vision, then reconciliation
```mermaid
flowchart TD
    EM[Email file] --> P1[Parse headers, body, Attachment references]
    P1 --> BODY[Body text]
    P1 --> ATT[Attachments]
    ATT --> TY{"File type by content"}
    TY -->|"PNG / JPEG / WebP"| IMG["Image block, resized if over limits"]
    TY -->|PDF| PDF["Document block, pages referenced by number"]
    TY -->|"Other / encrypted / missing"| FLAG[Flag for human, no extraction]
    BODY --> C1["Claude text call<br/>classify, split, fields + evidence"]
    IMG --> C2["Claude vision call<br/>doc type, transcript, fields + page"]
    PDF --> C2
    C1 --> V[Schema + grounding checks]
    C2 --> V
    V --> RCN{"Compare each field<br/>email vs each attachment"}
    RCN -->|agree| OK[Field with both sources]
    RCN -->|one source| SG[Field with that source, vision = Check badge]
    RCN -->|disagree| CON[CONFLICT: keep all values, choose none]
    RCN -->|absent| MS[Missing]
    OK --> SV[Consolidated shipment view]
    SG --> SV
    CON --> SV
    MS --> SV
    SV --> RULES[Account match, SOP rules, duplicates]
```

### D-11. Tracing and observability flow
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

### D-12. Dashboard navigation and information flow
```mermaid
flowchart LR
    V1[V1 Morning overview] --> V2[V2 Queue]
    V2 --> V3[V3 Request detail]
    V3 -->|Approve| Q[Submission queue]
    V3 -->|"Correct / resolve"| RE[Re-check] --> V3
    V3 -->|Request info| CQ[Copy questions to customer]
    V3 -->|Escalate| V4[V4 Pieter queue]
    V4 -->|"Release / decline"| V3
    Q --> RS{RouteGrid result}
    RS -->|Confirmed| V2
    RS -->|Rejected| V3
    RS -->|Uncertain| V5[V5 Uncertain outcomes]
    V5 -->|"Confirmed by check / manual ID"| V2
    V5 -->|Approve resubmit| Q
    V3 --> V6[V6 Activity / audit]
    V1 --> V7[V7 Metrics - Hannah]
```

---

## 16. Phased implementation roadmap
*No dates, staffing or estimates (none are evidenced).*

| Phase | Objective | Features / components | Depends on | Deliverables | Tests / evaluation gate | Main risks | Exit criteria |
|---|---|---|---|---|---|---|---|
| 0 | Confirm the architecture and the blocking decisions | Review this document. Raise OD-01, OD-03/AD-06, OD-07, OD-09 and AD-12 with Hannah, Pieter and Tom. | Stakeholders | Decision log updated | — | Decisions arrive late | OD-01 decided, or an interim default agreed. AD-06 questions sent to Tom. |
| 1 | Data contracts, the state model and the rules | Field/provenance schema, the state machine (D-6), SOP rules as config, the account/booking snapshot loaders | Phase 0 | Schemas, rule set, unit tests | Rule unit tests (24,000 boundary, dates, status) | Rule gaps (OD-06/07) | All BR-001–016 covered by tests |
| 2 | Intake and **Claude text + vision extraction** | File intake, pre-processor, Shipment Reader prompts (email, attachment), grounding, reconciler | Phase 1, LLM key | Extraction for 9 emails + slip, with sources | E-01–E-06, E-16 on the seed set and slip variants | Vision misreads (R-A1), prompt drift | Zero critical failures on E-04/05/06/16 |
| 3 | Account matching and SOP validation | Matcher, Rules Engine, DG scanner, question drafter | Phases 1–2 | Outcome per request | E-07–E-09, E-13 | Shared-domain ambiguity | GR-1/GR-2 checks pass |
| 4 | Duplicates and batch coordination | Duplicate Service, ledger, in-batch fingerprints, re-run safety | Phase 3 | Duplicate classification | E-10 (including a whole-inbox re-run) | Over-matching (SS-2) | Email 08 exact, 0 false flags on the gold set |
| 5 | Human-review workflow and dashboard | Review API, V1–V7, role matrix, OD-01 policy switch | Phases 3–4 | A dispatcher can complete every flow | E-14, AC-020–022, usability walk-through with a dispatcher | Screen too technical (NFR-005) | A dispatcher can complete all 9 emails without help |
| 6 | Safe RouteGrid integration | Adapter (fake), rate limiter, submission worker, check after `503`/`429` | Phases 4–5, AD-06 answers | Submission with true statuses | E-12 (every fake scenario), AC-015–019 | GET unreliable during sync (R-A4) | ≤ 1 booking per request in every scenario. 0 false Confirmed. |
| 7 | Tracing, evaluation runner, monitoring | Event log views, replay, metrics view, feedback-to-evaluation loop | Phases 2–6 | V6/V7, the evaluation report | E-15. The replay never calls live. | Personal data leaking into logs | Audit complete (SR-5 = 100% on the gold set) |
| 8 | End-to-end tests, controlled pilot, readiness | Sandbox adapter (when DEP-03 is ready), pilot in approval mode, baseline collection (DEP-06/07) | Tom, Hannah | Readiness review | The full suite. Guardrails at 0 in the pilot. | Sandbox differs from the doc | Hannah approves going beyond the pilot |

### Release 1 vs later
| Capability | R1 | Later |
|---|---|---|
| Intake | File-based batch | Mailbox connector (IMAP / Graph), continuous intake |
| Attachments | PNG, JPEG, WebP, PDF (Claude vision). Others flagged. | Conversion of HEIC, TIFF and Office files. More document types (CMR, ADR declarations). |
| RouteGrid | Fake, plus the HTTP adapter written to the contract | Live sandbox and production. A live `GET /accounts` freshness check. |
| Approval | Policy switch, both modes (OD-01) | Partial straight-through for low-risk segments, if the data supports it |
| Agents | 1 (Shipment Reader) | Document agent, reply-drafting agent, duplicate adjudicator (§7.6) |
| Observability | Event log, timeline, basic metrics, offline evaluations | Full monitoring and alerting, cost dashboards |

---

## 17. Risks, dependencies, assumptions and open decisions

### 17.1 New architecture risks (in addition to PRD R-01 to R-10)
| ID | Risk | Mitigation |
|---|---|---|
| R-A1 | Vision misreads a value (rotated, blurred or small images; S23 warns of this) | `read_status`, grounding against the transcript, the vision "Check" badge, E-05 robustness, the human gate G3 |
| R-A2 | The LLM fills in plausible values (hallucination) | Schema allows null, grounding check, E-16, a gate at review |
| R-A3 | Snapshot data is stale (a status changes after the export) | Show the snapshot dates. Live lookups later (AD-14). |
| R-A4 | `GET /bookings` is unreliable or late during the morning sync | A human decides after "not found". Questions to Tom (AD-06). |
| R-A5 | Prompt injection in an email or attachment | The Reader has no tools, output is checked, a human reviews (§13.3) |
| R-A6 | The 20 requests/min budget is used up by checks | A shared rate limiter. Checks are cheaper than POSTs. Monitor SR-4. |
| R-A7 | Customer data sent to the LLM provider without a policy | AD-21 (Hannah/Tom) |

### 17.2 Dependencies
| ID | Dependency | Status |
|---|---|---|
| DEP-01 | RouteGrid API doc review | **Done in this task** (S8). Remaining gaps: required fields (OD-21), `429` saving behaviour (OD-04). |
| DEP-02 | A way to check after a `503` | **Partly addressed** by `GET /bookings` plus a snapshot. Tom must confirm its reliability and timing (AD-06). |
| DEP-03 | Sandbox access | Not available (S5) |
| DEP-04 | LLM provider key (`.env`) | Needed for Phase 2 |
| DEP-06/07 | Baselines (time study, RouteGrid history) | Hannah / Tom (S3) |
| DEP-08 | `warehouse-loading-slip-reference.webp` and `routegrid.md` | **Missing** from the project. Please provide them if they're meant to be reviewed. |
| DEP-09 | Anonymised historic emails to grow the evaluation set | Hannah (data approval) |

### 17.3 Assumptions
| ID | Assumption |
|---|---|
| AS-1 | The `.txt` export format (headers, `Attachment:` line) is how R1 receives email. A real mailbox will need a connector. |
| AS-2 | Morning volume fits one sequential submitter at ≤ 20 requests/min. Each booking uses about 2 calls (snapshot GET + POST), plus checks. To be checked against real volumes. |
| AS-3 | `GET /bookings` returns bookings created through the API in the same form as they were submitted (the notes are comparable) |
| AS-4 | The Claude model chosen supports image and PDF input through the Messages API (confirmed for current models in S23). The deployment platform may limit how sources are passed (e.g. base64 only on some clouds). |

### 17.4 Open decisions (from the sources, retained)
OD-01 (approval mode, **Hannah**) · OD-03/AD-06 (checking after a `503`, **Tom**) · OD-04 (`429` saving, Tom) · OD-02/AD-19 (escalation channel and whether Pieter can release a booking, Hannah/Tom) · OD-05/OD-17 (unknown or non-contact senders, Hannah/Pieter) · OD-06 (order of checks, Hannah/Pieter) · OD-07 ("gross" wording, **Pieter**) · OD-08 (unit conversion, Pieter) · OD-09 (negative DG mentions, Pieter) · OD-10 (duplicate definition, Hannah/Pieter) · OD-11 (weekend and past dates) · OD-12 (PO carry-over, dispatch reference) · OD-13 (non-booking routing) · OD-14 (group credit hold) · OD-15 (mandatory check of attachment values) · OD-16 (service area) · OD-19 (targets) · OD-21 (required fields / time window, Tom) · OD-22 (dispatcher permissions). The full list is in PRD §13.

---

## 18. Architecture decision register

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

## 19. Source references
- **S1** `business-and-product-understanding.md` §1–18 · **S2** `bramwell-product-requirements.md` §1–16 · **S3** `bramwell-success-metrics.md`
- **S4** `ASSIGNMENT.md` · **S5** `docs/kickoff-notes.md` · **S6** `README.md` · **S7** `docs/dispatch-sop.md` §1–§7
- **S8** `docs/routegrid-api.md`: `GET /accounts`, `GET /bookings`, `POST /bookings`, "Validation & Error Behavior", "Staff Users"
- **S10** `data/accounts.csv` (header only) · **S11** `data/existing-bookings.json` (structure)
- **S12–S20** `data/inbox/email-01.txt` … `email-09.txt` · **S21** `data/inbox/attachments/slip-4821.png`
- **S23** Claude docs, *Vision* (`/docs/en/build-with-claude/vision`) and *PDF support* (`/docs/en/build-with-claude/pdf-support`)
- **Missing:** `routegrid.md`, `warehouse-loading-slip-reference.webp`

### Final quality check
| Check | Result |
|---|---|
| Every required source reviewed, or marked missing | ✅ (§2. Two missing files are listed.) |
| All nine emails assessed individually | ✅ §4.3 |
| Attachment inspected with vision | ✅ `slip-4821.png`. The reference WebP is missing. |
| Vision extraction, sources and conflict handling designed | ✅ §6.4, D-10, E-04–E-06 |
| CSV header only, no data rows in this task | ✅ (Rows were reviewed in discovery Stage 03 and aren't reproduced here.) |
| JSON structure inspected, values not copied | ✅ §4.2 (EB-1/EB-2 placeholders) |
| Agent count justified, rules not done by an LLM | ✅ §7 |
| Multi-email coordination | ✅ §8.2–8.3 |
| Safe RouteGrid retries | ✅ §9 |
| Human gates explicit | ✅ §11 |
| Evaluations mapped to metrics | ✅ §12 |
| Traces make actions auditable | ✅ §13 |
| Dashboard states map to backend states | ✅ §14.2 ↔ §8.9 |
| 12 diagrams, consistent with the text | ✅ §15 (D-1 to D-12) |
| No open decision silently resolved | ✅ §17.4, §18 (OD-01, AD-06 and others still Open) |
