# Bramwell Freight · AI booking agent: application

This is the application behind the [project README](../README.md). It reads the morning inbox (`../data/inbox/`) and extracts shipments with **one** LLM agent, the Shipment Reader (Claude, text and vision). It checks every request deterministically against the dispatch SOP, `accounts.csv` and existing bookings. It books in RouteGrid only through a safe submission worker, after a person approves. The dispatcher app shows every decision with its evidence.

- Problem, architecture diagrams, features and screenshots: [`../README.md`](../README.md)
- Full run guide, configuration and troubleshooting: [`../RUN.md`](../RUN.md)
- Feature inventory with status: [`../FEATURE.md`](../FEATURE.md)
- Design: [`../Agent_architecture.md`](../Agent_architecture.md). Code-to-design map: [`docs/architecture/target-directory-structure.md`](docs/architecture/target-directory-structure.md)

## Run

Requires Node ≥ 22.5, for the built-in `node:sqlite` (developed on Node 24).

```bash
npm install
npm run dev         # API http://localhost:3001 · app http://localhost:5173 (demo sign-in, default admin/admin)
npm test            # 80 Vitest tests, offline (recorded reader + local RouteGrid)
npm run typecheck   # strict TypeScript, API + web
```

In the app: sign in, click **Run morning batch**, and work through the queues. Switch the role to **Pieter · Ops lead** in the profile menu to act on escalations. Approve email 01 to see a booking confirmed in the **local** RouteGrid. To reset, stop the server and delete `.data/`.

**Test status (2026-12-20):** 79 of 80 pass. The one failure, `test/morning-inbox-2026-12-15.test.ts`, expects 18 emails, but `evals/inboxes/morning-2026-12-15/` holds 21. It is a pre-existing mismatch and has not been resolved. The eval suite passes 53/53, with 0 critical failures (see [`../RUN.md`](../RUN.md#evaluation-suite)).

### Live Claude extraction
Put `ANTHROPIC_API_KEY=...` in `.env` (see `.env.example`; `.env` is git-ignored). With a key, the reader calls Claude live, **sending customer email content to Anthropic**. `npm run test:anthropic` checks the key and model with one small call. `npm run record` re-records `evals/fixtures/*.json` from live output. The checked-in fixtures are **hand-authored** from the emails and the slip, and marked as such in `meta`, so tests run offline and deterministically. Command-line batch without the UI: `npm run batch`.

### Try the failure paths
```bash
FAKE_ROUTEGRID_SCENARIO=503_saved npm run dev   # approve → "outcome unknown" → check finds it → Confirmed, one booking
FAKE_ROUTEGRID_SCENARIO=503_lost  npm run dev   # approve → "decision needed"; resubmit only after a person checks
FAKE_ROUTEGRID_SCENARIO=429,201   npm run dev   # waits Retry-After, checks, then posts once
```

## Dispatcher app (apps/web)

Seven lazy-loaded, hash-routed pages, behind a demo sign-in (`components/auth/*`):

| Page | Route | What it is for |
|---|---|---|
| Command Centre | `#/command` | KPIs, the priority work queue and request detail, with evidence highlighted in the original mail |
| Communication Centre | `#/mail/<conversation>` | Customer conversations linked to booking requests: folders, search, drafts, reply / reply all / forward, suggested replies. **Outbox only**: nothing is emailed. |
| AI Booking Studio | `#/studio/<id>` | Every email the reader read, what it extracted (with source badges), the SOP checks and the next step |
| Approvals | `#/approvals` | Ready-to-approve, escalated-to-Pieter and outcome-unknown queues, plus decision history |
| Operations Monitor | `#/analytics` | Throughput, latency, failure rate, queue depth and time to decision, computed from the audit log. Each chart has a table view and CSV export. |
| Activity & Audit | `#/activity` | Filterable append-only event log with trace and request IDs |
| Agent Monitor | `#/monitor` | Evaluations, live traces, errors, tokenomics and judge insights |

Design: `styles/tokens.css` (design tokens, light and dark themes, a single violet accent), primitives in `components/ui.tsx`, charts in `components/viz.tsx`, and hooks in `hooks/`. All API calls go through `api.ts`. There is no UI component library. The UI shows only the actions the API allows; every rule is enforced server-side.

## What happens to the Monday inbox (fixtures)
| Email | Outcome | Why |
|---|---|---|
| 01 | Ready – approve | All checks pass; the tail-lift note goes into RouteGrid notes |
| 02 | 2 × Ready – approve | One email, two trucks → two requests |
| 03 | Needs review | The final version of the thread is used; a PO taken from an earlier message must be confirmed; Saturday delivery warning |
| 04 | Needs customer info | No delivery address or date; draft questions shown |
| 05 | Not a booking | Payment reminder |
| 06 | With Pieter | Over 24,000 kg **and** lithium UN 3481 (both reasons shown) |
| 07 | With Pieter | Account on credit hold; "URGENT" changes nothing |
| 08 | Already booked | Identical to an existing RouteGrid booking (address abbreviation normalised) |
| 09 | Needs review | Cargo, pallets, gross weight and "keep dry" read from `slip-4821.png` (gross, not net or tare); confirm against the slip |

## Safety properties (tested)
- The LLM never calls RouteGrid, changes state or makes SOP decisions. Its output is schema-validated, and every value must be quoted verbatim from the source (grounding), or it is dropped.
- Email-versus-attachment disagreements are shown as conflicts, never merged silently.
- `POST /bookings` is never retried blindly. The worker uses a write-ahead ledger with a unique shipment fingerprint and a pre-submit snapshot. A 429 means wait, then check. A 503 or timeout means *outcome unknown*: check RouteGrid, then either confirm or ask a person to decide. A crash mid-submit is recovered the same way.
- The backend is authoritative: allowed actions per state and role are enforced server-side, and the UI only shows them. *Known gap:* booking actions take the role from the request body, not from the session.
- The live RouteGrid adapter is off by default and always off in tests. Customer rows from `accounts.csv` are loaded only at runtime, and nothing is logged.

## Layout
```text
packages/shared/src         types, zod schemas, UI labels (used by API and web)
apps/api/src
  ai/shipment-reader        prompts (email-v1, attachment-v1), Claude reader (forced tool call; image/document blocks)
  ai/guardrails             grounding check
  ai/usage.ts               llm_usage recording (tokens, latency, origin)
  intake                    email parsing, attachment sniffing, checksums
  services                  normalize, reconciler, accountMatcher, rulesEngine, duplicateService, notesBuilder, referenceData
  orchestrator              state machine (+ role matrix), orchestrator (batch phases, review actions)
  integrations/routegrid    interface, local RouteGrid (fakeRouteGrid.ts), HTTP adapter, rate limiter + submission worker
  repositories/db.ts        SQLite schema and store (requests, append-only events, ledger, usage, evals, mail)
  auth                      demo sign-in, sessions, lockout
  mail                      conversations, threads, suggestions, drafting (off by default), outbox
  observability             Operations Monitor queries
  evals                     eval runner, store, router, optional LLM judge
  api/server.ts             Express API
apps/api/test               Vitest suites (10 files, 80 tests)
apps/api/scripts            runBatch, runEvals, record, testAnthropic
apps/web/src                React dispatcher app (pages/, components/, hooks/, styles/)
evals/fixtures              recorded Shipment Reader outputs for the 9 emails (hand-authored)
evals/datasets              6 eval datasets, 53 cases with hand-written ground truth
evals/inboxes               extra test inboxes (morning-2026-12-15: `npm run dev:inbox-1215`)
```
