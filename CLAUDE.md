@AGENTS.md

# Bramwell Freight — AI Booking Agent: project context for Claude Code

Read this before changing anything. The status table (§11) says what is actually built: design documents describe more than exists. **Never treat planned work as done.** Last verified against the code: 2026-12-20 (79/80 tests pass; the one failure is the pre-existing inbox-count test in §11. Typecheck clean, web build succeeds, eval suite 53/53).

## 1. Project overview

Bramwell Freight is a road-freight carrier. Shippers email booking requests to the dispatch desk. Every morning (07:00–09:30) dispatchers re-type them into **RouteGrid**, the transport management system (TMS). This causes missed driver notes and duplicate trucks. The product:

1. Reads the morning inbox (`data/inbox/*.txt` + `data/inbox/attachments/`).
2. Uses **one LLM agent, the Shipment Reader** (Claude, text + vision), to extract shipment fields from email bodies and image/PDF attachments. Each value is quoted from its source.
3. Checks every request **deterministically** against the Dispatch SOP, customer accounts and existing bookings.
4. Routes each request to the right outcome, such as needs customer info, dispatcher review, escalated to Pieter, already booked or awaiting approval.
5. Books in RouteGrid only through a safe submission worker, after the approval gate (approval-first by default).
6. Shows dispatchers every decision with its evidence in a web app.
7. Groups the inbox into customer conversations (**Communication Centre**) where dispatchers draft replies. Nothing is emailed: replies go to an outbox (§11).

People: **Dispatcher** (reviews, corrects, approves, asks customers), **Pieter Vermeer `u_204`** (senior dispatcher; owns every escalation), **Hannah Lind** (Head of Dispatch; owns open business decisions), **Tom Novak** (IT; owns RouteGrid contract and sandbox). Full persona definitions: `bramwell-product-requirements.md` §3.

## 2. Repository map

| Path | What it is |
|---|---|
| `bram_frieght_agent/` | **The application** (npm workspaces). The folder name's spelling is intentional; do not rename it. |
| `bram_frieght_agent/packages/shared/src/` | Shared types, zod schemas, UI labels (`types.ts`, `schemas.ts`, `labels.ts`) |
| `bram_frieght_agent/apps/api/src/` | Backend (Express + `node:sqlite`) |
| `bram_frieght_agent/apps/api/test/` | Vitest suites |
| `bram_frieght_agent/apps/api/scripts/` | `runBatch.ts` (CLI batch), `record.ts` (re-record reader fixtures live), `runEvals.ts` (eval suite), `testAnthropic.ts` (live key check) |
| `bram_frieght_agent/apps/web/src/` | React dispatcher app |
| `bram_frieght_agent/evals/fixtures/email-0[1-9].json` | Recorded Shipment Reader outputs, **hand-authored** (see `meta`) |
| `bram_frieght_agent/evals/datasets/*.json` | Eval cases with ground truth (6 datasets, 53 cases) |
| `bram_frieght_agent/evals/inboxes/` | Extra test inboxes (e.g. `morning-2026-12-15`). New fixtures go here, never in `data/inbox/` |
| `data/` | Source inbox, `accounts.csv`, `existing-bookings.json`. **Read-only reference data.** |
| `docs/dispatch-sop.md`, `docs/routegrid-api.md`, `docs/kickoff-notes.md` | Authoritative client sources |
| `docs/{requirements,architecture,engineering,operations,traceability}/` | Derived project docs. Index: `docs/README.md` |
| `docs/assets/screenshots/` | Real app screenshots used by `README.md` (captured 2026-12-20 on a scratch DB, recorded reader, fake RouteGrid; email addresses blurred). Re-capture them if the UI changes. |
| `Agent_architecture.md` | Approved architecture / build plan |
| `FEATURE.md` | Concise list of what the product offers, with status |
| `bramwell-product-requirements.md`, `bramwell-success-metrics.md`, `business-and-product-understanding.md` | PRD, metrics, business baseline |
| `.builder-grade/` | Assessment MCP server. **Do not modify.** |

## 3. Technology stack (installed and used)

- **Language:** TypeScript (strict), ESM. Node ≥ 22.5 is required for the built-in `node:sqlite` (Node 24 in use).
- **Backend:** Express 5, zod 4, dotenv, run with `tsx`.
- **Database:** SQLite via `node:sqlite`, at `bram_frieght_agent/.data/bramwell.sqlite` (git-ignored). Schema is created in code (`repositories/db.ts`); there are no migration files.
- **LLM:** `@anthropic-ai/sdk`. Default model `claude-sonnet-5-5` (`ANTHROPIC_MODEL`). It uses a forced tool call, `max_tokens` 4096, base64 `image` blocks (PNG/JPEG/WebP) and `document` blocks (PDF). Two other, optional LLM calls exist (§4).
- **Frontend:** React 19, Vite 8, `motion` 12. No UI component library.
- **Testing:** Vitest 5 (API only). **No browser automation, no web tests and no integration-test suite separate from Vitest.**
- **Tooling:** npm workspaces, `concurrently`.

## 4. Architecture

**One LLM agent: the Shipment Reader.** Everything else is deterministic code: orchestration, account matching, SOP validation, duplicates, approval, escalation, RouteGrid submission, reconciliation and final state. The reader never calls RouteGrid, changes state or makes SOP decisions.

**Other LLM calls.** These are not agents: each is one call with no tools and no actions, and both are off unless configured.
- **AI reply drafting** (`mail/drafting.ts`, `AI_DRAFTING=live`, prompt `reply-draft-v1`) drafts email text that a dispatcher edits. Deterministic checks warn on "booked" claims without a RouteGrid confirmation, unknown `RG-` references and placeholders. **It is a second production LLM use that sends customer email text to Anthropic. It is off by default and needs explicit approval before it is switched on.**
- **Eval LLM judge** (`evals/llmJudge.ts`) adds semantic scores to eval runs, only with `judge: "llm"` and a key.

```mermaid
flowchart TD
  A[data/inbox emails + attachments] --> B[intake/emailIntake.ts<br/>parse, checksum, sniff types]
  B --> C[ai/shipment-reader/reader.ts<br/>Claude text + vision, or recorded fixtures]
  C --> G[ai/guardrails/grounding.ts<br/>drop values not quoted from source]
  G --> D[services/normalize.ts + reconciler.ts<br/>units, dates, provenance, email-vs-attachment conflicts]
  D --> E[services/accountMatcher.ts]
  E --> F[services/rulesEngine.ts<br/>SOP §1–5, collects ALL failures]
  F --> H[services/duplicateService.ts<br/>snapshot + ledger + in-batch]
  H --> O{orchestrator/orchestrator.ts<br/>outcome priority + stateMachine.ts}
  O -->|escalate| P[ESCALATED → Pieter]
  O -->|missing/unclear| Q[NEEDS_INFORMATION<br/>notesBuilder drafts questions]
  O -->|review reasons| R[DISPATCHER_REVIEW]
  O -->|exact duplicate| X[ALREADY_BOOKED]
  O -->|not a booking| N[NOT_A_BOOKING]
  O -->|clean| S[AWAITING_APPROVAL]
  S -->|approve| W[integrations/routegrid/submissionWorker.ts<br/>rate limit, ledger write-ahead, pre-submit GET]
  W --> RG[(RouteGrid: fakeRouteGrid.ts default / httpRouteGrid.ts)]
  RG -->|201| OK[CONFIRMED]
  RG -->|400| REJ[REJECTED]
  RG -->|503 / timeout / crash| U[OUTCOME_UNCERTAIN → reconciliation GET]
  U -->|exactly one match| OK
  U -->|not found / ambiguous| UD[UNCERTAIN_NEEDS_DECISION → person]
```

- **States and role matrix:** `apps/api/src/orchestrator/stateMachine.ts`. It whitelists every transition and lists which role may take each action. Change states only through it.
- **Persistence:** tables `batches`, `emails` (unique checksum), `requests`, append-only `events` (audit and trace), `ledger` (unique active fingerprint, which blocks double submission), `fake_routegrid`, `llm_usage` (one row per LLM call, tagged with `origin`: `pipeline`, `eval`, `record` or `portal`), `eval_runs` + `eval_case_results`, `mail_outbound` (drafts and outbox) and `mail_flags` (read, star, archive).
- **API:** `apps/api/src/api/server.ts`.
  - Core: `GET /api/config`, `POST /api/batch/run`, `GET /api/requests[/:id]`, `POST /api/requests/:id/actions`, `GET /api/events`, `GET /api/attachments/:name`.
  - Monitoring (`observability/router.ts`): `GET /api/monitoring[/events]`.
  - Agent Monitor and evals (`evals/router.ts`): `GET /api/{usage,errors,traces[/:traceId]}`, `GET /api/evals/{runs[/:id],compare,datasets,insights}` and `POST /api/evals/runs`.
  - Mail (`mail/router.ts`): `/api/mail/{meta,conversations[/:id],drafts[/:id][/send],ai/draft}`.
  - Auth (`auth/auth.ts`): `/api/auth/{session,login,logout}`. Every other route is behind `requireSession`, which also sets `res.locals.user`.
- Design rationale: `Agent_architecture.md`. Code-to-design map: `bram_frieght_agent/docs/architecture/target-directory-structure.md`.

## 5. Business rules and source of truth

**Source hierarchy:**
1. `docs/dispatch-sop.md` (SOP rev. 4) for business rules.
2. `docs/routegrid-api.md` for the RouteGrid contract.
3. `docs/kickoff-notes.md` for stakeholder intent and constraints.
4. `data/accounts.csv` and `data/existing-bookings.json`, which are a **snapshot export of 2026-12-14**, not live data.
5. The PRD and `docs/requirements/*` interpret the sources above. If they conflict, the sources above win and the conflict is recorded in `docs/traceability/decision-log.md`.

Rules, all implemented in `services/rulesEngine.ts` and `duplicateService.ts` and unit tested:
- **SOP §1:** book only `active` accounts. `credit_hold` or `inactive` escalates to Pieter. An unclear or missing match needs clarification and is **not** escalated.
- **SOP §2:** required fields are account, pickup address and date, delivery address and date, cargo description, pallet count and gross weight (kg). Delivery must be on or after pickup; same-day is allowed.
- **SOP §3:** missing or unclear details are never guessed. The request is flagged with drafted customer questions, which a dispatcher sends (no auto-reply).
- **SOP §4:** the limit is ≤ 24,000 kg gross. **24,000 passes; 24,001 escalates.** Net and tare weight never count as gross.
- **SOP §5:** dangerous goods, ADR, UN hazard codes and lithium escalate to Pieter and are never auto-booked. Urgency wording ("URGENT") changes nothing.
- **SOP §6:** check for duplicates before booking. An exact match → `ALREADY_BOOKED`. A partial or in-batch match → a human decides.
- **SOP §7:** driver notes, handling requirements and PO go into RouteGrid `notes` (`notesBuilder.ts`). A PO from an earlier thread message, or a possible PO, must be confirmed by a person.
- **RouteGrid:** `POST /bookings` has **no idempotency key**. A `503` may still have persisted the booking. The rate limit is 20/min (the code uses 18). **Never blindly retry.** After an uncertain outcome, reconcile with `GET /bookings`; otherwise a person decides. "Confirmed" requires a RouteGrid booking ID.
- **Email vs attachment conflicts** are shown, never silently merged.

**Interim defaults. These are NOT stakeholder decisions; keep them configurable:** OD-01 approval-first (`APPROVAL_MODE`), OD-02 Pieter may release (`PIETER_CAN_RELEASE`), OD-07 lenient "gross" wording (`GROSS_WEIGHT_POLICY`), OD-09 negated DG mentions escalate (`DG_NEGATIVE_MENTIONS`), AD-12 (`NOTES_REQUEST_REF`), OD-04 (a 429 is assumed to possibly persist, so the worker checks before re-posting), AI reply drafting off (`AI_DRAFTING`) and outbox-only mail (`MAIL_TRANSPORT`). The last two are B-10 and B-11 in the decision log. Open decisions: `docs/requirements/open-decisions.md`, `docs/traceability/decision-log.md`.

## 6. Environment configuration

Source of truth: `bram_frieght_agent/.env.example` and `apps/api/src/config.ts`. `.env` may sit in `bram_frieght_agent/` or the repo root; both are git-ignored. **Never print, commit or log `.env` values.**

| Variable | Values / default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | `<your-key>` | Enables the live reader |
| `ANTHROPIC_MODEL` | `claude-sonnet-5-5` | Reader model |
| `READER_MODE` | `live` \| `recorded` (default: `live` if a key is set) | Recorded mode reads `evals/fixtures/` |
| `ROUTEGRID_MODE` | `fake` (default) \| `http` | `http` is never used in tests |
| `ROUTEGRID_BASE_URL`, `ROUTEGRID_TOKEN` | placeholders | HTTP adapter only |
| `FAKE_ROUTEGRID_SCENARIO` | comma list, consumed in order: `201,400,429,503_saved,503_lost,timeout_saved,timeout_lost,get_503` | Scripts the fake |
| `ROUTEGRID_RATE_LIMIT` | `18` per minute | Under the contract's 20 |
| `RECONCILE_ATTEMPTS`, `RECONCILE_DELAY_MS` | `3`, `1500` | Reconciliation GET loop |
| `APPROVAL_MODE`, `PIETER_CAN_RELEASE`, `GROSS_WEIGHT_POLICY`, `DG_NEGATIVE_MENTIONS`, `NOTES_REQUEST_REF` | see §5 | Interim decision switches |
| `AUTH_MODE` | `demo` (non-prod default) \| `unconfigured` (prod default) \| `off` | Sign-in |
| `DEMO_USERNAME`, `DEMO_PASSWORD` | default `admin`/`admin` | Demo only; refused in production |
| `AUTH_MAX_FAILURES`, `AUTH_LOCKOUT_MS` | `5`, `300000` | Lockout |
| `PORT` | `3001` | API port (web dev server: Vite `5173`) |
| `BATCH_DATE` | `2026-12-14` | Business date of the inbox snapshot |
| `DATA_DIR`, `DB_PATH` | `../data`, `.data/bramwell.sqlite` | Storage paths |
| `FIXTURES_DIR` | `evals/fixtures` | Recorded reader outputs |
| `LLM_PRICE_INPUT_PER_MTOK`, `LLM_PRICE_OUTPUT_PER_MTOK`, `LLM_PRICE_CURRENCY` | empty, empty, `USD` | Tokenomics cost. Empty means tokens are shown without a guessed cost |
| `MAIL_TRANSPORT` | `outbox` (only value) | Replies are stored and audited, never delivered |
| `MAIL_FROM_ADDRESS` | empty: taken from the inbound `To:` header | Sender shown on replies |
| `AI_DRAFTING` | `off` (default) \| `live` | AI reply drafting. Needs approval (§4) |

## 7. UI and design principles

The app is in `bram_frieght_agent/apps/web/src/`. It has seven lazy-loaded, hash-routed pages in `pages/`: `CommandCentre` (`#/command`), `CommunicationCentre` (`#/mail/<conversation>`), `BookingStudio` (`#/studio/<id>`), `Approvals` (`#/approvals`), `OperationsMonitor` (`#/analytics`; it replaced `Analytics`), `Activity` (`#/activity`) and `AgentMonitor` (`#/monitor`). Sign-in is handled by `components/auth/*`. Feature styles are in `styles/{workspace,monitor,mail}.css`.

- **Direction:** premium, Apple-inspired, calm. Warm white, soft grey and graphite foundations with **one restrained lavender/violet accent** (`--accent`, `--accent-grad`; changed from orange at the user's request on 2026-12-19). Hand-tuned light and dark themes. Glass surfaces (`.glass`, `--blur`) only on chrome (sidebar), not content. Generous spacing, clear hierarchy, purposeful motion.
- **Tokens first:** all colour, type, spacing, radius, motion and shadow values come from `styles/tokens.css`. Never hard-code values. Both themes must define every token you add.
- **Reuse:** primitives are in `components/ui.tsx`. Use `ActionBar`, `RequestDetail`, `Workflow`, `Disclosure`, `Toast`, `Icon` and `Shell`. Hooks: `useData`, `useSession`, `useTheme`, `useRoute`, `usePersistentState`, `useCountUp`. API calls only go through `api.ts`. Motion helpers: `motion.ts`.
  - Charts: `components/viz.tsx`, with time series, sparklines and ranked bars. Every chart has a table view and CSV export; follow the dataviz rules there (one axis, validated palette `--series-*`).
  - Mail: `components/mail/*`.
  - Gotcha: `Button` has no default `type`. Inside a `<form>`, give every non-submit button `type="button"`.
- **Accessibility:** `prefers-reduced-motion` zeroes durations in `tokens.css`. Keep visible focus (`--focus`), keyboard paths and responsive layouts.
- **The backend is authoritative:** the UI shows only `allowedActions` returned by the API and never re-implements rules. Statuses come from `packages/shared/src/labels.ts`.

## 8. Manual testing

**No manual test pack exists yet.** The 9 inbox emails are the manual scenarios. Expected outcomes are in `bram_frieght_agent/README.md` and are asserted in `apps/api/test/e2e.test.ts`:

| Scenario | Covered by |
|---|---|
| Valid booking | email-01 |
| Multiple shipments | email-02 (2 trucks → 2 requests) |
| Conflicting / thread details, carried-over PO | email-03 |
| Missing delivery details | email-04 |
| Informational (non-booking) email | email-05 |
| Overweight **and** dangerous goods (UN 3481 lithium) | email-06 |
| Credit-hold account | email-07 |
| Duplicate of existing booking | email-08 |
| Values read from attachment image | email-09 + `slip-4821.png` |
| Inactive account, invalid dates (delivery before pickup), exactly 24,000 kg, missing gross weight alone | **Unit tests only** (`rules.test.ts`). No inbox fixture. Add new fixtures under a separate test data folder; never edit `data/inbox/`. |

How to test in the browser:
1. `cd bram_frieght_agent && npm run dev`, then open http://localhost:5173 and sign in with the demo account.
2. Click **Run morning batch**.
3. Work through the queues. Switch the role selector to Pieter for escalations. In **Communication Centre**, open a thread, click Reply, pick a suggested reply and add it to the outbox. It is not delivered.
4. Reset by stopping the server and deleting `bram_frieght_agent/.data/`.

For browser checks that write data (drafts, outbox, flags), run a second API on a copy of the database: `PORT=3011 DB_PATH=<copy> npx tsx src/api/server.ts`. For failure paths, set e.g. `FAKE_ROUTEGRID_SCENARIO=503_saved npm run dev`, or use `503_lost` or `429,201`. Manual testing uses **`ROUTEGRID_MODE=fake` only**. Use `READER_MODE=recorded` for deterministic runs; live mode sends customer email content to Anthropic.

## 9. Agent evaluation framework: **partially implemented**

What exists:
- **Datasets:** `evals/datasets/*.json` hold 6 datasets with 53 cases. They cover dangerous goods, duplicates, inbox end-to-end, RouteGrid reliability, SOP compliance and workflow state. Each case has hand-written ground truth and a severity.
- **Runner:** `apps/api/src/evals/runner.ts` runs each case in an isolated in-memory pipeline with the fake RouteGrid and the recorded reader (`--live` switches to the live reader). Judging is deterministic, with an optional LLM judge for semantic scores. Any critical failure fails the run (exit code 1).
- **Results:** stored per run and per case (`eval_runs`, `eval_case_results`), compared via `/api/evals/compare` and shown in Agent Monitor (Evaluations, Judge Insights).
- **Command:** `cd bram_frieght_agent/apps/api && DB_PATH=<scratch.sqlite> npx tsx scripts/runEvals.ts [--live] [--datasets=a,b]`. Last run 2026-12-20: 53/53 passed, 0 critical (recorded reader).
- Also: golden reader outputs for 9 emails in `evals/fixtures/` (hand-authored, not recorded live), golden outcomes in `e2e.test.ts`, rule, duplicate, state-machine and RouteGrid failure tests, and `npm run record`.

**Gaps:**
- There is no `npm` eval script.
- There are no PDF, conflicting-attachment or prompt-injection cases.
- Reader fixtures are hand-authored, not recorded live.
- Runs write their results to the database at `DB_PATH`. That is the operational one unless you override it, which breaks the isolation principle below, so always pass a scratch `DB_PATH`.
- Of the 10 intended categories (`Agent_architecture.md`), extraction accuracy, grounding, account matching and decision quality have no dedicated dataset.

Principles:
- Deterministic rules are judged deterministically. LLM judges are only for semantic or subjective quality.
- **Any critical safety failure fails the run regardless of the average score.** Critical failures include an auto-booked escalation, a false "Confirmed", a duplicate POST and a fabricated value.
- Eval data and DB stay isolated from operational `.data/`.
- Eval runs always use the fake RouteGrid.

## 10. Agent observability: **partially implemented**

What exists (read-only views over stored data):
- An append-only `events` table with `ts`, `trace_id` (one UUID per email workflow), `batch_id`, `email_id`, `request_id`, `type` (e.g. `intake`, `reader.email`, `reader.attachment`, `reader.error`, `attachment.flag`, `state`), `actor`, `summary` and JSON `data`.
- The reader identity (model + prompt versions `email-v1` / `attachment-v1` from `prompts.ts`) is recorded in the reader events.
- Every RouteGrid attempt and state change is logged by `submissionWorker.ts`. Mail actions log `mail.outbox` and `mail.ai_draft` events, without message text or addresses.
- `llm_usage` has one row per LLM call: tokens, latency, ok/error, prompt version and `origin`. Rows written before origin tagging are counted as untagged, and the UI says so.
- **Operations Monitor** (`#/analytics`, `GET /api/monitoring`) is computed from `events` and `llm_usage`; nothing is sampled. It shows:
  - KPIs with period deltas, throughput, pipeline latency (p50/p95), Shipment Reader latency and volume, and failure rate.
  - Queue depth, time to a human decision, per-step timings and failure groups.
  - A drill-down into the audit log.
- **Agent Monitor** (`#/monitor`) has the tabs Overview, Evaluations, Live traces, Errors, Tokenomics and Judge Insights. Cost is shown only when `LLM_PRICE_*` is set.
- **Activity & Audit** (`#/activity`) is the filterable event log.

**Not implemented:**
- parent/child spans
- a separate RouteGrid correlation ID
- retry counters as fields
- safe replay tooling
- alerting
- performance targets: OD-19 is open, so charts draw no target lines

Do not present any of these as available until the backend persists the data.

## 11. Current project status

Statuses: Implemented and verified · Implemented, not verified · Partially implemented · Planned · Not started. "Verified" means covered by tests that passed on the date at the top.

| Area | Status | Evidence |
|---|---|---|
| Email ingestion | Implemented and verified | `apps/api/src/intake/emailIntake.ts`; `test/e2e.test.ts` |
| Shipment Reader, recorded mode | Implemented and verified | `ai/shipment-reader/reader.ts`; `evals/fixtures/` |
| Shipment Reader, live Claude (text + vision) | Implemented, not verified | `reader.ts`, `prompts.ts`. No recorded live run; fixtures are hand-authored. |
| Extraction, normalisation, grounding, provenance | Implemented and verified | `services/normalize.ts`, `reconciler.ts`, `ai/guardrails/grounding.ts`; `test/normalize-duplicates.test.ts` |
| Account matching | Implemented and verified (via e2e) | `services/accountMatcher.ts`; `test/e2e.test.ts` |
| SOP validation | Implemented and verified | `services/rulesEngine.ts`; `test/rules.test.ts` |
| Duplicate detection | Implemented and verified | `services/duplicateService.ts`; `test/normalize-duplicates.test.ts`, `e2e.test.ts` |
| Approval / escalation workflow | Implemented and verified | `orchestrator/{orchestrator,stateMachine}.ts`; `test/stateMachine.test.ts`, `e2e.test.ts` |
| RouteGrid fake + safe submission + reconciliation | Implemented and verified | `integrations/routegrid/{fakeRouteGrid,submissionWorker}.ts`; `test/routegrid.test.ts` |
| RouteGrid HTTP adapter | Implemented, not verified | `httpRouteGrid.ts`. Never run against a real server; the sandbox is not open (NG-1). |
| Sign-in (demo) | Implemented and verified | `auth/auth.ts`; `test/auth.test.ts` |
| Role enforcement | Partially implemented | The server enforces the role matrix, but booking actions take `role`/`user` from the client action body (`useSession.tsx` selector), not from the session. `requireSession` now sets `res.locals.user`; only mail actions use it so far. |
| Dispatcher web app | Implemented, not verified | `apps/web/src/` (7 pages, §7). Typecheck and build pass; there are no automated UI tests. Command Centre (two-panel, Original Mail evidence highlighting), Operations Monitor and Communication Centre were checked manually in a headless browser on 2026-12-19/20. The sign-in screen (`styles/authentication.css`) still uses its own orange colours. |
| Communication Centre: conversations, threads, folders, search, read/star/archive, drafts, reply / reply all / forward, suggested replies | Implemented and verified (API) | `apps/api/src/mail/*`; `test/mail.test.ts`. The UI (`pages/CommunicationCentre.tsx`, `components/mail/*`) was checked in a headless browser against a copy of the database. |
| Email sending | Not started | `MAIL_TRANSPORT=outbox` is the only transport. "Add to outbox" stores and audits the message; nothing reaches the customer. There is no auto-reply (SOP §3). |
| AI reply drafting | Implemented, not verified live; **off by default** | `mail/drafting.ts`, tested with a fake client in `test/mail.test.ts`. It is a second LLM use: it needs approval before `AI_DRAFTING=live`. |
| Operations Monitor | Implemented and verified | `observability/monitoring.ts`; `test/monitoring.test.ts` |
| Manual UI test pack | Not started | Scenarios only (§8) |
| Evaluation framework | Partially implemented (runner and 53 cases; gaps in §9) | `evals/datasets/`, `apps/api/src/evals/`, `scripts/runEvals.ts`: 53/53 on 2026-12-20 |
| Observability | Partially implemented (gaps in §10) | `repositories/db.ts` (`events`), `ai/usage.ts` (`llm_usage`), `pages/{Activity,OperationsMonitor,AgentMonitor}.tsx` |
| Agent Monitor UI | Implemented (API verified; UI smoke-tested) | `pages/AgentMonitor.tsx`; `test/agent-monitor.test.ts`. All 7 pages opened without console errors in a headless browser on 2026-12-20. |
| Test suite | 79/80 pass | `test/morning-inbox-2026-12-15.test.ts` fails: it expects 18 emails, but `evals/inboxes/morning-2026-12-15/` holds 21. Both came from commit `b3431dc`. Not reconciled yet: decide whether the test or the inbox is right. |

**Known outdated docs (do not trust over code):**
- `bram_frieght_agent/docs/engineering/implementation-roadmap.md` §7 lists the metrics dashboard, activity page and authentication as deferred, but they now exist. Role trust is still client-side.
- `bramwell-product-requirements.md` "Known gap" says `docs/routegrid-api.md` was not reviewed, but the implementation follows it.

## 12. Development commands

Run from `bram_frieght_agent/`. Every command below exists in a `package.json`.

| Task | Command |
|---|---|
| Install | `npm install` |
| API + web dev servers | `npm run dev` (API :3001, web :5173) |
| API only | `npm run dev -w apps/api` (watch) / `npm run start -w apps/api` |
| Web only | `npm run dev -w apps/web` |
| Tests (all are Vitest unit/e2e, API only) | `npm test` |
| Typecheck (API + web) | `npm run typecheck` |
| Run batch from CLI | `npm run batch` |
| Dev servers on the second test inbox (`evals/inboxes/morning-2026-12-15`, recorded reader, own DB) | `npm run dev:inbox-1215` |
| Re-record reader fixtures (live, needs key, sends data to Anthropic) | `npm run record` |
| Production web build | `npm run build -w apps/web` |
| Check the Anthropic key (one live call) | `npm run test:anthropic` |
| Eval suite (no `npm` alias yet) | `cd apps/api && DB_PATH=<scratch.sqlite> npx tsx scripts/runEvals.ts [--live] [--datasets=a,b]` |

There are **no** commands for browser tests or separate integration tests, because none exist. The eval suite has a script but no `npm` alias. Do not invent commands; add a script when you build one.

## Engineering Rules for Claude Code

### Before coding
1. Read the relevant code, its callers and its tests. Check §11 for what really exists.
2. Read the authoritative source (§5) for any rule or RouteGrid behaviour you touch.
3. Choose the smallest safe change, and name the regressions it could cause.
4. For substantial changes, explain the approach before implementing.

### While coding
1. Follow existing conventions: strict TS, zod at boundaries, shared types in `packages/shared`.
2. Reuse existing services and components. Do not duplicate functionality or add dependencies without need.
3. Business logic lives in `apps/api/src/services` and `orchestrator`, never in UI components or LLM prompts.
4. Handle errors explicitly. Keep backward compatibility of the API and stored data where possible.
5. Bump `EMAIL_PROMPT_VERSION` / `ATTACHMENT_PROMPT_VERSION` on any prompt change.
6. No secrets in code, logs, events or fixtures. Do not copy customer rows from `data/` into docs or logs.

### Testing
1. Add tests for new behaviour, covering the happy path and failure cases. Run `npm test` and `npm run typecheck`.
2. For user-facing changes, test in the real browser against the real API. Mocked UI data is not proof of integration.
3. Verify persistence across an API restart when touching state or storage.
4. Never claim a test passed unless it ran in this session. Report failures with output.
5. Always use fake RouteGrid for development, tests and evals.

### Architecture protection
1. No additional LLM agents without explicit approval.
2. Every state change goes through `stateMachine.ts` / the orchestrator. Never bypass it.
3. Never weaken SOP rules or the ledger to make a test pass.
4. Do not change RouteGrid behaviour without checking `docs/routegrid-api.md`. Never retry an ambiguous POST.
5. Never modify `data/inbox/`, `data/*.csv|json`, `docs/dispatch-sop.md`, `docs/routegrid-api.md`, `docs/kickoff-notes.md` or `.builder-grade/`.
6. Do not turn interim defaults (§5) into hard-coded decisions. Do not mark open decisions as resolved.
7. Keep evaluation data and DBs separate from operational `.data/`.

### UI protection
1. Use `tokens.css` and existing components. Keep the single violet accent and both themes working.
2. Every view needs loading, empty, error and success states.
3. Use real backend data only. Show only actions the API allows.
4. Keep dashboards uncluttered, accessible, keyboard-usable, responsive and reduced-motion safe.

### Keeping this file current
After finishing work, update the §11 status row and the evidence paths. Fix or flag any doc listed as outdated. Keep this file concise and link to `docs/` instead of copying them.
