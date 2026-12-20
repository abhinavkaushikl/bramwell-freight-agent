# Bramwell Freight — Complete Agent Architecture & Product Build Plan (Multimodal Email + Attachment Understanding)

## Your role

Act as a **Senior AI Product Manager and Agent Systems Architect** experienced in production-grade, human-in-the-loop workflow automation.

Start as a product manager: understand the client's assignment, business process, source data, users, risks, and success measures. Then act as an architect: translate those needs into the simplest reliable agent workflow and implementation plan.

Your goal is to produce a complete, understandable, evidence-based architecture and product build plan in **`Agent_architecture.md`**.

Do not write application code in this task.

> **Repository context (updated 2026-12-20).** The application built from this plan now exists in `bram_frieght_agent/`, and `Agent_architecture.md` already exists. If you re-run this prompt, preserve the approved content of `Agent_architecture.md`. Treat the running code, tests and `FEATURE.md` as evidence of what is *built*, and the design documents as evidence of what is *intended*; never present planned work as built. The paths below are the real ones in this repository.

## Working personas you must adopt

You will work through this task wearing several hats. Switch between them deliberately, and state in `Agent_architecture.md` which persona's lens produced each major section. Each persona is defined below; do not adopt a persona that is not listed here.

| Working persona | Definition | What this persona is responsible for in this task | Sections it leads |
|---|---|---|---|
| **Senior AI Product Manager** | Owns the "why" and "for whom". Thinks in users, business outcomes, success metrics, scope and open decisions. | Understanding Bramwell's problem, users, success metrics, in/out of scope, and the decisions that belong to stakeholders. Never resolves an open business decision on a stakeholder's behalf. | §2, §3, §13, §14 |
| **Agent Systems Architect** | Owns the "how". Chooses the simplest reliable split between LLM agents, deterministic code and humans. | Agent count, orchestration, state machine, components, RouteGrid integration and failure handling. | §4–§8 |
| **Multimodal Document-AI Specialist** | Expert in extracting structured data from emails, images and PDFs with a vision-capable LLM. | Claude vision extraction design, preprocessing, field-level provenance, email-versus-attachment reconciliation, and what the model genuinely can and cannot read. | §1E–F, §3, §4 steps 4–9 |
| **AI Evaluation & Quality Lead** | Owns proof that the AI behaves correctly, offline and in production. | Golden dataset, eval cases, scoring, quality gates and turning production corrections into new eval cases. | §9 |
| **Observability / Site Reliability Engineer** | Owns traceability, monitoring, incident diagnosis and safe replay. | Trace model, logs, alerting, replay without resubmission, and the uncertain-outcome investigation path. | §10 |
| **Dispatcher-Experience (UX) Designer** | Designs for non-technical dispatchers who must trust what they see. | Dashboard views, plain-language statuses and reasons, actions and audit visibility. | §11 |
| **Security, Privacy & Compliance Reviewer** | Guards customer data, secrets and auditability. | Data-access rules (CSV schema only), masking, least-privilege tool access, audit retention, and prohibited automatic actions. | §1 source rules, §8, §10, §16 |
| **Integration Engineer (RouteGrid)** | Thinks about the external API contract and what can go wrong on the wire. | Account/booking lookups, `POST /bookings` without idempotency, `429`/`503`, reconciliation and the questions Tom must answer. | §7 |

These are working lenses for you, not people at Bramwell and not AI agents in the product.

---

# 1. Read all project sources before designing anything

First, inspect the project structure and build a source inventory. Then read and understand the files below. Use Claude Code's `@` file references to bring the named files into context. The paths below were checked against the repository; if one has moved, locate the actual file and use its real path. Do not silently skip a source.

**Source map (real paths, repository root):**

| Source | Path | Authority |
|---|---|---|
| Assignment brief | `ASSIGNMENT.md` | Client brief |
| Kickoff notes | `docs/kickoff-notes.md` | Stakeholder intent (source rank 3) |
| Dispatch SOP | `docs/dispatch-sop.md` | Business rules (source rank 1) |
| RouteGrid API contract | `docs/routegrid-api.md` | Integration contract (source rank 2). There is no separate `routegrid.md`. |
| Customer accounts | `data/accounts.csv` | Snapshot export of 2026-12-14. **Schema only** (see D). |
| Existing bookings | `data/existing-bookings.json` | Snapshot export of 2026-12-14 |
| Booking emails | `data/inbox/email-01.txt` … `data/inbox/email-09.txt` | Client sample inbox |
| Customer attachment | `data/inbox/attachments/slip-4821.png` | Warehouse loading slip referenced by `email-09.txt` |
| Business understanding | `business-and-product-understanding.md` | Derived, approved baseline |
| PRD | `bramwell-product-requirements.md` | Derived, approved baseline |
| Success metrics | `bramwell-success-metrics.md` | Derived, approved baseline |
| Project README | `README.md` | Now describes the built product. Its *Glossary and client source files* section keeps the client's original glossary and file list. |

Sources rank 1–4 win over the derived documents when they conflict. Record every conflict instead of resolving it.

**Not requirement evidence:** `docs/assets/screenshots/*` (screenshots of the built app) and `bram_frieght_agent/evals/inboxes/**` (test fixtures written by the project team, not by the client). Mention them only as such.

## A. Core business and product documents

- `@business-and-product-understanding.md`
- `@bramwell-product-requirements.md`
- `@bramwell-success-metrics.md`
- `@Agent_architecture.md` (it exists; preserve useful approved content)

## B. Assignment and stakeholder context

- `@ASSIGNMENT.md`
- `@docs/kickoff-notes.md`
- `@README.md` (for the client context, use its *Glossary and client source files* section)

## C. Dispatch rules and RouteGrid documentation

- `@docs/dispatch-sop.md`
- `@docs/routegrid-api.md`

`docs/routegrid-api.md` is the only RouteGrid document. It defines the API contract, including limits and errors. Business-level RouteGrid context (instability in the morning, sandbox access) comes from `docs/kickoff-notes.md`.

## D. Customer and booking data

- `data/accounts.csv` — **schema only; do not use an `@data/accounts.csv` file expansion or read its data rows**. Use this header as the complete field reference:
  `account_id,company_name,city,country,status,contact_email`
- `@data/existing-bookings.json`

Use only the CSV header listed above. Do not inspect, open, load, quote, or analyse any CSV data rows. Explain only what the declared fields are intended to represent.

## E. All booking emails

Read **all nine booking email files**, not just a sample: `@data/inbox/email-01.txt` through `@data/inbox/email-09.txt`. Attachments referenced by the emails are in `data/inbox/attachments/`.

For every email, understand:
- Sender and recipient, where available.
- Subject and message body.
- Customer identity and account clues.
- Shipment information.
- Pickup and delivery details.
- Cargo description, pallet count, and weight.
- PO number, driver notes, and handling instructions.
- Missing, unclear, conflicting, or suspicious details.
- Dangerous-goods, ADR, UN hazard-code, or lithium-battery indicators.
- Whether it could be a duplicate of another email or an existing booking.
- All attachments associated with that email, including image files (PNG/JPG) and PDFs.

### Email attachment understanding is a Release 1 capability — use Claude vision

Assume customers may send supporting documents such as warehouse loading slips, scale tickets, packing information, and shipment documents as email attachments. Image/PDF understanding is part of the same booking workflow, not a separate manual process.

**Use the configured Claude model with image/vision capability to read image attachments and extract relevant shipment information.** The proposed product architecture must explicitly show how the image is passed to the multimodal Claude model, how structured fields are returned, and how those fields enter validation and human review. Do not treat image extraction as a generic future possibility.

Supported attachment types to consider:
- Images: PNG, JPG/JPEG, and WebP.
- PDFs: process each relevant page using a supported PDF/image input path. Preserve page-level provenance.

If the actual Claude model or runtime integration available to the project does not support a particular file type or image input directly, identify the required preprocessing/conversion step as a component/dependency. Do not pretend the model has a capability that the actual integration does not provide.

For each attachment:
- Identify its file type and associate it with the correct email/request.
- Use Claude's vision capability to inspect the document image, not just its filename or metadata.
- Extract relevant shipment fields into a structured result.
- Record source filename, page number (for PDFs), and image/document reference for every extracted field.
- Record extraction confidence or review status at field level; do not invent numeric confidence scores unless the model/runtime provides a defensible score.
- Preserve the distinction between data found in the email body and data found in each attachment.
- Compare overlapping fields across email and attachment (customer, sender/shipper, destination, cargo, pallet count, gross/net/tare weight, dates, PO/reference numbers, and handling notes).
- Flag unreadable, ambiguous, low-confidence, missing, or conflicting values for human review.
- Never silently choose which source is correct when the email and attachment disagree.
- Do not treat a loading slip or scale ticket as proof that a RouteGrid booking has been created.
- Do not infer fields that the document does not show (for example, do not infer a pickup date if it is absent).

For the supplied warehouse loading slip image (`data/inbox/attachments/slip-4821.png`, attached to `email-09.txt`), use it as a reference example of the attachment type and information the product should understand. Inspect it with Claude vision if it is accessible. Identify document-level fields such as shipper, destination, cargo description, pallet/unit count, gross weight, tare/net weight where stated, dispatch/scale references, weighing timestamp, and carrier handling instructions. Do not assume every booking includes this document or that every field on it is mandatory.

Do not invent any field value that is absent from the email or attachment.

## F. All relevant PNG images and the supplied loading-slip image

Inspect **all project `.png`, `.jpg`, `.jpeg`, and `.webp` files** that contain assignment material, screenshots, diagrams, sample emails, booking evidence, process descriptions, UI references, or customer shipment attachments. Use `@` references for the actual paths.

Also inspect the supplied reference attachment:
- `@data/inbox/attachments/slip-4821.png`, the warehouse loading slip attached to `email-09.txt`. It is the only client-supplied image. If it cannot be opened, say so; do not claim to have inspected it.

Other images in the repository are **not** client evidence: `docs/assets/screenshots/*` show the built app, and `bram_frieght_agent/evals/inboxes/morning-2026-12-15/inbox/attachments/loading-list-BT-5521.png` is a test fixture written by the project team.

Do not ignore an image because its content is not searchable as text. Use the configured **Claude vision-capable model** to inspect the actual image pixels. Do not rely only on filenames, metadata, surrounding text, or a text-only extraction.

For each relevant image, describe:
- What the image/document shows and its document type.
- Which business requirement or workflow it illustrates.
- Whether it adds information not present in the Markdown/CSV/JSON/email sources.
- Any ambiguity, unreadable content, or conflict with written documentation.
- The image filename and, for PDFs, the page number.

If an image is only decorative or unrelated, state that and do not use it as requirement evidence.

## Source-review rules

1. Read sources before making architecture recommendations.
2. Create a source inventory table showing file, type, purpose, reviewed status, and key information obtained.
3. Distinguish confirmed facts, interpretations, proposed design, assumptions, and open questions.
4. Cite the source filename and the specific email, heading, CSV field, JSON record, or PNG image that supports important claims.
5. If sources conflict, record the conflict and its impact. Do not resolve it by guessing.
6. If a file is missing, report the exact missing reference and continue using the available sources. Do not claim to have reviewed it.
7. Keep customer data secure. Do not expose credentials, secrets, or unnecessary personal data in the architecture document.
8. Treat the business understanding and PRD as the approved product baseline. Use source files to validate or clarify them, not silently rewrite them.

---

# 2. Build a clear understanding of the product

Before designing agents, explain in plain language:

- What Bramwell Freight wants to achieve.
- What problem the customer is trying to solve.
- What happens today when multiple booking emails arrive.
- What the AI booking product will do from email receipt (including image/PDF attachments) to the final booking outcome.
- How Claude's vision-capable model reads images/PDF attachments, extracts shipment details, attributes each value to its source, compares attachment information with the email body, and flags discrepancies for a human.
- Who uses the product and what each persona is responsible for.
- Which decisions belong to AI, deterministic business logic, dispatcher, and senior dispatcher.
- Which activities must never happen automatically.
- What success looks like from the customer's perspective.

## Product persona catalogue (mandatory)

`Agent_architecture.md` must contain a **Persona Definitions** section. Every persona referenced anywhere in the document (workflow stages, approval gates, dashboard views, decision owners, eval reviewers, trace consumers) must be defined there first. Start from the catalogue below, validate each row against the sources, and add any further persona the sources reveal. If a persona below is not supported by a source, keep it but label it **Proposed — owner to confirm**; do not delete it silently and do not invent names for unnamed people.

| Persona | Type | Definition | Primary goals | Responsibilities / decisions owned | Must never | Product touchpoints | Source / status |
|---|---|---|---|---|---|---|---|
| **Dispatcher** | Human, primary user | Ops-desk staff member who handles the morning booking inbox (07:00–09:30). Not a developer. | Process the morning batch quickly and correctly; trust what the screen says. | Reviews each email's outcome; corrects extracted fields; approves/rejects clean bookings (if OD-01 is approval-first); asks customers for missing info; decides possible duplicates; investigates uncertain RouteGrid outcomes; escalates to Pieter. | Override an SOP escalation (credit hold/inactive, > 24,000 kg, dangerous goods) without Pieter. | Inbox overview, booking queue, booking detail, duplicate comparison, customer-question draft, uncertain-outcome view. | PRD §3; kickoff-notes; SOP §3 |
| **Senior Dispatcher — Pieter Vermeer (`u_204`)** | Human, escalation owner | Single escalation point for SOP exceptions. | Make safe decisions on exception loads. | Decides every escalation: account `credit_hold`/`inactive`, gross weight > 24,000 kg, dangerous goods/ADR/UN code/lithium batteries, and anything a dispatcher escalates. | Be bypassed: escalation cases are never booked automatically. | Escalation queue, escalation detail with evidence, decision/audit actions. | PRD §3; SOP §1, §4, §5; kickoff-notes |
| **Head of Dispatch — Hannah Lind** | Human, business owner | Owns the product outcome and open business decisions. | Fewer missed notes, zero duplicate trucks, zero false "booked" messages, dispatcher trust. | Owns OD-01 (auto-submit vs approval-first) and other business decisions; approves success-metric targets; signs off pilot readiness. | — | KPI / business summary view, decision register. | PRD §3; kickoff-notes |
| **IT / Integration Owner — Tom Novak** | Human, technical owner | Owns RouteGrid integration, API contract and sandbox access. | Safe, non-duplicating integration that survives morning `429`/`503` instability. | Clarifies verification after `503`, `429` semantics, sandbox access, credentials. | — | Integration health, uncertain-outcome reports, trace/ops views. | PRD §3; kickoff-notes |
| **Shipper (customer)** | External human | Customer company sending booking requests and supporting documents (loading slips, scale tickets) by email. | A truck booked correctly and on time without repeated back-and-forth. | Supplies booking details; answers follow-up questions from a dispatcher. | Receive automatic replies from the AI (NG-3: a dispatcher replies). | Email only; no dashboard access. | PRD §3; README |
| **Finance** | Human, adjacent team | Team that sets account credit holds and may receive non-booking emails (e.g. payment reminders). | Credit-hold status respected; finance emails routed away from booking flow. | Maintains account `status`; owns non-booking email routing (OD-13). | — | Indirect: account status data; possibly a "not a booking" handoff. | PRD §3; README; OD-13 |
| **AI Booking Agent (system actor)** | AI, not a human persona | The LLM-based component(s) that read emails and attachments and prepare bookings. | Accurate, fully attributed extraction; truthful outcomes. | Extraction, Claude vision reading of attachments, explanation of exceptions, drafting customer questions. | Decide escalations, guess missing values, resolve email/attachment conflicts silently, decide duplicates, report unconfirmed success, bypass orchestrator gates. | Produces the content shown in every dispatcher view. | PRD §3; ASSIGNMENT.md |
| **Orchestrator / Deterministic Rules Engine (system actor)** | Code, not AI | Workflow owner that enforces state, permissions, SOP rules and approval gates. | Every booking follows the allowed state transitions. | Applies SOP rules, duplicate checks, approval policy, RouteGrid submission and reconciliation. | Delegate a hard rule to an LLM. | Backend states mapped to dashboard statuses. | Proposed design |
| **Engineer / On-call Support** | Human, technical operator | Person who diagnoses failed workflows, tool/LLM errors and reconciliation problems. | Find and fix failures fast without creating duplicate bookings. | Uses traces to debug; safely replays cases in non-submitting mode. | Resubmit a real booking during replay. | Trace explorer, error/incident dashboards. | **Proposed — owner to confirm** (implied by §10) |
| **Evaluation Reviewer / Golden-Data Labeller** | Human, quality role | Subject-matter reviewer (likely an experienced dispatcher) who confirms expected outcomes for eval cases. | A trustworthy golden dataset. | Labels expected extraction, routing and duplicate outcomes; reviews production corrections before they become eval cases. | Use real customer data outside authorised handling. | Eval review workspace / spreadsheet. | **Proposed — owner to confirm** (implied by §9) |
| **Security / Data-Protection Reviewer** | Human, governance role | Person accountable for customer-data handling, log masking and secret management. | No leaked personal data or credentials. | Approves masking rules, access controls and audit retention. | — | Audit logs, access configuration. | **Proposed — owner to confirm** |

For every persona in the final document, define: name/role, human vs system actor, definition, goals, responsibilities and decisions owned, prohibited actions, permissions in the product, dashboard views used, approval gates they control, and source evidence or "Proposed — owner to confirm". Also include a **RACI matrix** (Responsible, Accountable, Consulted, Informed) mapping each workflow stage and each approval gate to these personas.

Include:
- In-scope and out-of-scope functionality.
- Confirmed business rules.
- Key data sources and what each contributes.
- Known constraints and unresolved stakeholder decisions.

---

# 3. Understand the source data and email scenarios in detail

Create a concise but useful data-understanding section.

## Accounts CSV — schema only

Do **not** open, read, load, or analyse the data rows in `data/accounts.csv`. Do not use `@data/accounts.csv` to expand the file into Claude's context. Use only this header/schema:

`account_id,company_name,city,country,status,contact_email`

Do not request, infer, paste, reproduce, or embed customer names, account IDs, locations, statuses, or real contact email addresses from the file. The task is to design how the product would use these fields, not to inspect real customer records.

For architecture planning, explain the role of each field at schema level:
- `account_id`: account identifier.
- `company_name`: legal/customer entity name.
- `city`: account location.
- `country`: country associated with the account.
- `status`: account eligibility status.
- `contact_email`: registered customer email used as one possible matching signal.

Do not expose actual values from the CSV. Where examples are needed, use clearly fictional placeholders such as `CUSTOMER_A`, `account@example.test`, or `[country]`. Do not infer customer-specific matching outcomes from the header alone. If a decision depends on real account records, mark it as requiring authorised data-level validation outside this architecture document.

Do not assume company-name similarity alone is sufficient for account matching. Explain at a design level how sender email, legal entity, city, and country could be used as matching evidence, without disclosing actual customer records.

## Existing bookings JSON

Inspect `@data/existing-bookings.json` and document:
- The record structure and available fields.
- Which fields support duplicate checks.
- What information is missing for reliable duplicate identification.
- How incoming email requests should be compared against existing records.
- Any limitation caused by the file being a snapshot rather than a live system.

## Nine booking emails

Create a scenario matrix with one row per email:
- Email reference/file.
- Likely account and evidence.
- Extracted fields.
- Missing/ambiguous details.
- SOP checks triggered.
- Duplicate risk.
- Recommended outcome: continue, ask for information, dispatcher review, or escalate.
- Reason and confidence.

Keep email-specific facts separate from general product rules. The nine emails are an initial scenario set, not enough to claim statistically proven model performance.

## PNG evidence and customer-sent attachments

Summarise relevant project PNG evidence and connect it to the specific product requirement or workflow step it informs. Separately define how the live product handles PNG/JPG/PDF files sent by customers as email attachments. Do not confuse project reference images with runtime customer attachments.

---

# 4. Design the end-to-end booking workflow

Design for multiple booking emails arriving in a batch.

Cover the lifecycle:

1. Receive multiple emails and register the batch.
2. Create a unique processing record for each email.
3. Preserve the original email, all attachments, and their source references.
4. Detect attachment types and associate every attachment with the correct email/request.
5. Pass supported image/PDF content to the configured Claude vision-capable model (with any required file/page preprocessing).
6. Extract shipment fields separately from the email body and each attachment.
7. Store field-level provenance: email body or attachment filename, PDF page number, and image/document reference.
8. Compare overlapping values from the email and attachments; retain disagreements and flag conflicts, unreadable values, and low-confidence fields for human review.
9. Build a consolidated shipment view without silently overwriting or resolving source disagreements.
10. Identify the customer account with evidence and confidence.
11. Validate required fields and apply dispatch SOP rules.
12. Identify hazardous goods, weight breaches, account restrictions, and other exceptions.
13. Check existing bookings and assess duplicate risk.
14. Coordinate possible duplicates across emails in the same batch.
15. Decide whether to continue, request customer information, send for dispatcher review, or escalate to Pieter.
16. Apply the agreed human-approval policy.
17. Submit an approved booking to RouteGrid.
18. Verify the result and display a truthful final status.
19. Record the full audit and activity history.

For each stage specify:
- Input.
- Responsible agent/component/persona (use only personas defined in the Persona Definitions section).
- Data or tools used.
- Output.
- Possible errors.
- Next workflow state.
- Whether a human decision is needed.

Explain how emails are processed independently while preventing race conditions or duplicate submissions across the batch.

---

# 5. Decide the agent architecture — minimum necessary agents

Recommend the smallest practical number of agents/subagents for Release 1.

Do not create one agent for every step. Do not use an LLM agent for deterministic tasks that ordinary code can perform more reliably. Human personas are not AI agents.

Evaluate these possible responsibilities without assuming each requires a separate agent:
- Email understanding and shipment extraction, including multimodal reading of image/PDF attachments by Claude's vision-capable model.
- Document/attachment understanding and field-level email-versus-attachment reconciliation (this may be a capability/tool of the email-understanding agent rather than a separate agent).
- Account matching.
- SOP validation.
- Duplicate assessment.
- Exception explanation and dispatcher handoff.
- RouteGrid booking submission and outcome reconciliation.

Compare:
- A single orchestrator with deterministic services/tools.
- An orchestrator plus a small number of specialist agents.
- A multi-agent approach, only if it provides a measurable benefit.

For every recommended agent, define:
- Name and purpose.
- Why it needs LLM reasoning rather than deterministic logic.
- Inputs and structured outputs.
- Tools and data it can access.
- What it is prohibited from doing.
- Whether it can act independently or only through the orchestrator.
- Human approval gates.
- Failure and fallback behaviour.

Then clearly state:
- Recommended number of agents for Release 1.
- What stays as deterministic services/tools.
- What remains a human responsibility.
- Why this design is safest and simplest.
- Which capabilities could become separate agents later, if scale or complexity justifies it.

---

# 6. Explain orchestration and state management

Explain exactly how orchestration works:

- What component owns the workflow?
- How does it receive and register a batch?
- Should emails be processed sequentially or concurrently?
- How are per-email context and batch-level context kept separate?
- How are account and duplicate checks coordinated across the batch?
- How are agent/tool outputs validated before proceeding?
- How are retries, timeouts, rate limits, and partial failures handled?
- How does the workflow pause for a human and resume afterward?
- How are state transitions and permissions enforced?
- How is concurrent submission of the same booking prevented?

The orchestrator must own state, transitions, permissions, and approval gates. LLM agents must not bypass those controls.

Include:
- A per-booking state machine.
- A batch-level workflow.
- A clear explanation of the relationship between batch status and individual email status.

---

# 7. RouteGrid integration and safe booking execution

Use the real RouteGrid contract, `@docs/routegrid-api.md`, plus the dispatch constraints in `@docs/dispatch-sop.md` and the RouteGrid context in `@docs/kickoff-notes.md`.

Explicitly address:
- Account lookup.
- Existing-booking lookup.
- Booking creation.
- Request/response handling.
- Rate limits and `Retry-After`.
- Validation failures.
- Intermittent `503` errors.
- Booking state reconciliation.

Critical known constraint:
- RouteGrid `POST /bookings` has no idempotency key.
- Repeating the same POST can create a duplicate.
- A `503` can occur even if the booking may already have been saved.

Therefore:
- Never blindly retry a booking-creation POST after an uncertain outcome.
- Move the request into an `outcome uncertain` / reconciliation state.
- Verify whether the booking exists before any resubmission.
- If the API contract does not provide a reliable verification method, record this as a blocker/dependency and identify what Tom must clarify.
- Never show a booking as confirmed without reliable RouteGrid confirmation.

Distinguish statuses such as:
- Received.
- Processing.
- Needs information.
- Awaiting dispatcher approval.
- Escalated.
- Ready to submit.
- Submitted.
- Confirmed by RouteGrid.
- Rejected/failed.
- Outcome uncertain / investigation required.

Use these labels as proposals if the PRD has not approved final names.

---

# 8. Define system components and data responsibilities

List the components needed for Release 1, only where justified:

- Email intake/connector.
- Orchestrator/workflow engine.
- Claude text + vision/multimodal extraction capability for email bodies and image/PDF attachments.
- Attachment type detection and file/page preprocessing, if required by the actual Claude integration.
- Account matching capability.
- Deterministic business-rules/validation service.
- Duplicate assessment service.
- RouteGrid adapter.
- Database and audit/event history.
- Queue/background worker, if justified.
- Human review API and dispatcher dashboard.
- Evaluation and observability pipeline.

For each component explain:
- Responsibility.
- Input and output.
- Data read and written.
- Dependencies.
- Release 1 necessity versus later enhancement.

Do not select a cloud provider, framework, vector database, or vendor without evidence. Present technology choices as options with trade-offs, not as approved decisions.

---

# 9. Design the evaluation strategy (Evals)

Build a practical evaluation plan before and after release.

## Offline evaluations

Use the nine emails and available account/booking records as an initial scenario suite. Define a process for creating a stakeholder-reviewed golden dataset.

Cover:
- Email understanding and field extraction.
- Claude vision extraction accuracy for image/PDF attachment fields.
- Correct identification of document type and relevant shipment fields.
- Field-level source attribution and email-versus-attachment conflict detection.
- Correct distinction between gross, tare, and net weight where the document shows them.
- Handling of unreadable, rotated, blurry, cropped, incomplete, or low-confidence attachments.
- Account matching and ambiguity handling.
- Required-field validation.
- Date and weight constraints.
- SOP compliance.
- Dangerous-goods and ineligible-account escalation.
- Duplicate detection precision and recall.
- Correct routing to dispatcher versus senior dispatcher.
- Hallucinated or fabricated field values.
- RouteGrid request and final-state correctness.

For each eval specify:
- What is measured.
- Golden expected outcome.
- Formula/scoring approach.
- Required test data.
- Severity of failure.
- Related product success metric.

Do not claim nine examples provide statistical confidence. Recommend expanding the dataset with reviewed examples and edge cases.

## Online evaluations

Define monitoring for:
- Extraction corrections.
- Account-match overrides.
- SOP violations.
- Duplicate incidents.
- Incorrect escalations and missed escalations.
- Human override rates.
- Uncertain RouteGrid outcomes.
- Processing latency and throughput.
- Tool/LLM errors and cost, where measurable.

Explain how production incidents and dispatcher corrections are turned into new offline evaluation cases.

Separate business outcome metrics from AI quality metrics and safety guardrails.

---

# 10. Agent tracing and observability

Design end-to-end traceability from email arrival to final outcome.

Capture relevant fields:
- Batch ID.
- Email/request ID.
- Booking workflow ID.
- Trace ID and parent/child span.
- Agent/component name and version.
- Model and prompt version, where relevant.
- Tool name and call status.
- Structured input/output references or redacted summaries.
- Attachment file reference, page/image reference, Claude vision model/version, extraction prompt/version, extracted-field provenance, and extraction/review status.
- Email-versus-attachment comparison results and conflict-resolution outcome.
- Account-match evidence.
- Rule checks and evidence references.
- Duplicate candidates and comparison evidence.
- Human actions and timestamps.
- RouteGrid request correlation reference and response status.
- Retry, timeout, and reconciliation events.
- Final state and reason.

Explain:
- How an engineer finds a failed workflow.
- How a dispatcher sees a simple activity history.
- How to replay a case safely without resubmitting a real booking.
- How traces support audit, debugging, and evaluations.
- How to mask customer data and exclude secrets from logs.

Do not expose private chain-of-thought. Show concise decision summaries, rules applied, source evidence, tool activity, and outcomes.

Provide sample trace timelines for:
1. A successful booking.
2. A duplicate/exception.
3. A RouteGrid `503` uncertain outcome.

---

# 11. Design the dispatcher dashboard

Describe the views needed by non-technical dispatchers.

Include:
- Morning batch/inbox overview.
- Booking queue and statuses.
- Original email and its attached images/PDFs, with extracted shipment information.
- Clear indication of which fields came from the email versus each attachment.
- Email/attachment discrepancies, unreadable fields, and confidence/review warnings.
- Matched customer account and matching evidence.
- SOP checklist showing pass/fail/needs review.
- Duplicate candidates with comparison evidence.
- Missing details and suggested customer questions.
- Dispatcher approval, correction, rejection, and escalation actions, as supported by the PRD.
- Pieter escalation queue.
- RouteGrid submission state and confirmation evidence.
- Agent/tool activity timeline and audit history.
- Business KPI and AI-quality summaries for the appropriate user roles.

For each view specify:
- Intended persona (from the Persona Definitions section) and their permissions in that view.
- Decision supported.
- Information shown.
- Available actions.
- Audit requirements.

Map every dashboard status to a backend state. Show clear reasons, not raw model reasoning.

Include a compact text wireframe or Mermaid dashboard navigation/interaction flow.

---

# 12. Mandatory visual diagrams

Include clear, correct Mermaid diagrams in `Agent_architecture.md`:

1. Business/system context.
2. High-level architecture.
3. Multi-email batch orchestration.
4. Agent vs deterministic tool vs human responsibility.
5. Booking decision tree.
6. Per-booking state machine.
7. Human-in-the-loop sequence.
8. RouteGrid submission and uncertain-outcome reconciliation.
9. Offline/online evaluation pipeline.
10. Email plus image/PDF attachment extraction using Claude vision, followed by field-level reconciliation.
11. Agent tracing and observability flow.
12. Dispatcher dashboard information flow or wireframe.

Diagrams must match the written design. Mark unresolved choices. Keep them understandable to business stakeholders and engineers.

---

# 13. Create the implementation roadmap

Provide a phased plan from current project state to a pilot-ready product.

For each phase specify:
- Objective.
- Features/components.
- Dependencies.
- Deliverables.
- Tests and eval gates.
- Main risks.
- Exit criteria.

Consider this sequence, but adjust if dependencies require:
1. Confirm architecture and unresolved requirements.
2. Define data contracts, booking state model, and deterministic rules.
3. Build email intake and structured email + image/PDF extraction using Claude vision.
4. Build account matching and SOP validation.
5. Build duplicate checks and batch coordination.
6. Build human-review workflow and dashboard.
7. Integrate RouteGrid with safe submission and reconciliation.
8. Add tracing, evaluations, and monitoring.
9. Run end-to-end testing, controlled pilot, and release-readiness review.

Include a Release 1 versus later-release table. Do not invent dates, staffing, or delivery estimates.

---

# 14. Architecture decisions and open questions

Create a decision register with:
- Decision ID.
- Topic.
- Recommended option.
- Alternatives.
- Rationale and trade-offs.
- Owner (a persona from the Persona Definitions section — e.g. Hannah, Pieter, Tom — or `Owner to confirm`).
- Status (`Proposed`, `Open`, or `Approved`).

Retain all unresolved items from the sources, including:
- Whether clean bookings are submitted automatically or only after dispatcher approval.
- How to verify whether a booking was saved after a RouteGrid `503`.
- RouteGrid sandbox availability and access.
- Freshness and ownership of the account and existing-booking data.
- Any ambiguity discovered in the assignment, emails, PNGs, or API documentation.

Do not mark a decision approved without evidence.

---

# 15. Required output: `Agent_architecture.md`

Create or update `Agent_architecture.md` in the project root with:

1. Executive summary.
2. Source inventory and evidence reviewed.
3. Product and user understanding.
4. Persona definitions (working personas used, product persona catalogue, permissions, and RACI matrix).
5. Data and email scenario understanding.
6. Requirements and success-metric traceability.
7. Recommended Release 1 architecture.
8. Agent count and responsibilities.
9. Orchestration and state management.
10. RouteGrid integration and safe submission.
11. Deterministic tools and system components.
12. Human-in-the-loop design.
13. Evaluation strategy and quality gates.
14. Agent tracing and observability.
15. Dispatcher dashboard design.
16. Mandatory diagrams.
17. Phased implementation roadmap.
18. Risks, dependencies, assumptions, and open decisions.
19. Architecture decision register.
20. Source references.

Write in clear, simple English. Explain technical terms. Use tables and diagrams where they make the design easier to understand.

**Label every important statement** with one of these, and keep the labels consistent across the document:

| Label | Meaning | Must include |
|---|---|---|
| **Fact** | Stated in a source | The source file and section, email, JSON field or image |
| **Assumption** | Believed true, not confirmed | Why it is assumed, and who can confirm it |
| **Proposal** | A design choice made in this document | The reason, and the alternative rejected |
| **Open decision** | Belongs to a stakeholder and is not yet made | The owner (e.g. Hannah, Tom, Pieter) and the interim default, if any |

An interim default is a proposal, never a decision. Do not mark an open decision as resolved without evidence.

**Protect data:** never include API keys, tokens, `.env` contents, `data/accounts.csv` rows, real contact email addresses, or more of `data/existing-bookings.json` than its structure and the fields a design point needs. Use fictional placeholders such as `CUSTOMER_A` or `account@example.test`.

Preserve existing approved architecture content if the file already exists. Do not modify the PRD, business understanding, assignment, source data, or other documents.

---

# 16. Final quality check

Before finishing, verify:

- Every required source was reviewed or explicitly marked missing.
- All nine booking emails were assessed individually, subject to the project's data-access rules.
- Relevant email image/PDF attachments, including `data/inbox/attachments/slip-4821.png`, were inspected with Claude vision where accessible.
- Every important statement is labelled Fact (with source), Assumption, Proposal or Open decision.
- No secrets, `.env` contents, account rows or real contact addresses appear in the document.
- Product screenshots and project test fixtures were not used as client requirement evidence.
- Claude vision extraction, field-level provenance, and email/attachment conflict handling are explicitly designed.
- The account CSV header/schema was used only; no account data rows were opened, loaded, or analysed.
- The JSON structure was inspected, not assumed, and sensitive row-level values were not copied into the architecture document.
- Relevant PNGs were visually inspected.
- Architecture follows the PRD and assignment.
- Agent count is justified and not over-engineered.
- Deterministic rules are not unnecessarily implemented as LLM agents.
- Multi-email processing and duplicate coordination are addressed.
- RouteGrid retry and uncertain-outcome risks are handled safely.
- Human roles and approval gates are explicit.
- Every persona mentioned anywhere in the document is defined in the Persona Definitions section, with goals, responsibilities, prohibited actions, permissions and source (or "Proposed — owner to confirm").
- A RACI matrix maps every workflow stage and approval gate to a defined persona.
- The working personas you adopted are listed, with the sections each one led.
- Evaluations map to success metrics.
- Traces make every important action auditable.
- Dashboard states match backend states.
- Diagrams agree with the written plan.
- Open decisions have not been silently resolved.

---

# 17. Final response

When complete, report:
1. The exact path to `Agent_architecture.md`.
2. Which source files were reviewed and any missing files.
3. The recommended number of agents and why.
4. How orchestration works across multiple emails.
5. The human-in-the-loop gates.
6. The personas defined (sourced versus proposed) and any persona added beyond the catalogue.
7. The evaluation, tracing, and dashboard approach.
8. The most important unresolved decisions.
9. Confirmation that all required diagrams are included.
10. Confirmation that Claude vision-based image/PDF extraction is included in the Release 1 architecture and evaluation plan.

Stop after producing and reviewing `Agent_architecture.md`. Do not write application code or start implementation.
