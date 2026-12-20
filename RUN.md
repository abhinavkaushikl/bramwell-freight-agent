# How to run

Everything runs locally and offline by default. There is no external database, no cloud account and no API key to set up. The application lives in [`bram_frieght_agent/`](bram_frieght_agent/README.md); run every command below from that folder unless a step says otherwise.

**Contents:** [Requirements](#requirements) · [Install and start](#install-and-start) · [A guided demo](#a-guided-demo) · [Tests, typecheck and build](#tests-typecheck-and-build) · [Evaluation suite](#evaluation-suite) · [Failure-path demos](#failure-path-demos) · [Other commands](#other-commands) · [Live Claude reader](#live-claude-reader-optional) · [Configuration reference](#configuration-reference) · [Reset](#reset) · [Troubleshooting](#troubleshooting)

## Requirements

| Need | Version |
|---|---|
| Node.js | **≥ 22.5**, for the built-in `node:sqlite` (developed on Node 24) |
| npm | Comes with Node (npm workspaces) |
| Browser | Any current browser |
| Anthropic API key | **Optional.** Only for the live reader. Without one, the recorded reader is used. |

## Install and start

```bash
cd bram_frieght_agent
npm install
npm run dev
```

| Service | URL |
|---|---|
| Dispatcher app (Vite) | http://localhost:5173 |
| API (Express) | http://localhost:3001. The app proxies `/api` to it. |

On start the API logs its mode, for example `reader: recorded fixtures (evals/fixtures), RouteGrid: fake, auth: demo`. Check this line before you demo anything.

**Sign-in.** With the default `AUTH_MODE=demo`, one local account is checked server-side and kept in an HttpOnly session cookie. It defaults to `admin` / `admin`, or `DEMO_USERNAME` / `DEMO_PASSWORD` if set. The demo account is refused when `NODE_ENV=production`.

## A guided demo

1. Sign in, then click **Run morning batch** in **Command Centre**. The nine emails become ten requests (email 02 asks for two trucks).
2. **Approvals → Ready to approve:** approve email 01. The local RouteGrid returns a booking ID and the request shows **Confirmed**.
3. **AI Booking Studio → email 09:** compare the values read from the loading-slip photo (`slip-4821.png`) with the image, then confirm or correct them.
4. **Communication Centre:** open email 04's thread, click **Reply** and pick the suggested missing-information questions. **Add to outbox** stores the reply; **nothing is emailed**.
5. **Profile menu (top right) → Pieter · Ops lead:** open emails 06 and 07 in the escalation queue. Only Pieter can release or close them.
6. **Activity & Audit**, **Operations Monitor** and **Agent Monitor** show what happened, computed from the audit log.

Expected outcome for every email: [`README.md`](README.md#what-happens-to-the-monday-inbox).

## Tests, typecheck and build

```bash
npm test                    # Vitest (API only): rules, duplicates, state machine, RouteGrid failures, auth, mail, monitoring, e2e
npm run typecheck           # strict TypeScript, API + web
npm run build -w apps/web   # production web build into apps/web/dist (git-ignored)
```

Tests always use the recorded reader and the local RouteGrid. They never call Anthropic or a real RouteGrid.

**Known state (2026-12-20):** 79 of 80 tests pass. `test/morning-inbox-2026-12-15.test.ts` fails because it expects 18 emails, while `evals/inboxes/morning-2026-12-15/` holds 21. This mismatch is pre-existing and has not been resolved: someone still needs to decide whether the test or the inbox is right. There are no browser or UI tests.

## Evaluation suite

There is no `npm` alias yet. Always pass a **scratch** `DB_PATH`, because results are written to that database and must stay out of the operational `.data/`.

```bash
cd apps/api
DB_PATH=/tmp/bramwell-evals.sqlite npx tsx scripts/runEvals.ts                            # all 6 datasets, 53 cases
DB_PATH=/tmp/bramwell-evals.sqlite npx tsx scripts/runEvals.ts --datasets=dangerous_goods # one dataset
DB_PATH=/tmp/bramwell-evals.sqlite npx tsx scripts/runEvals.ts --live                     # live reader: sends emails to Anthropic
```

Each case runs in an isolated in-memory pipeline against the local RouteGrid. Any critical failure gives exit code 1. Last run, 2026-12-20: **53/53 pass, 0 critical** (recorded reader). Runs can also be started and compared in **Agent Monitor → Evaluations**.

## Failure-path demos

The local RouteGrid can be scripted to return failures. Outcomes are consumed in order, one per call.

```bash
FAKE_ROUTEGRID_SCENARIO=503_saved npm run dev   # approve → "Outcome unknown" → reconciliation finds it → Confirmed, one booking
FAKE_ROUTEGRID_SCENARIO=503_lost  npm run dev   # approve → "decision needed"; resubmit only after a person checks
FAKE_ROUTEGRID_SCENARIO=429,201   npm run dev   # waits for Retry-After, checks, then posts once
```

Other values: `201`, `400`, `timeout_saved`, `timeout_lost` and `get_503`. What a dispatcher should do in each case is in [`docs/operations/runbook.md`](docs/operations/runbook.md).

## Other commands

| Task | Command |
|---|---|
| API only (watch) / API only (no watch) | `npm run dev -w apps/api` / `npm run start -w apps/api` |
| Web only | `npm run dev -w apps/web` |
| Run the batch from the command line, without the UI | `npm run batch` |
| Second test inbox (21 emails, 2026-12-15, recorded reader, its own database) | `npm run dev:inbox-1215` |
| Check the Anthropic key and model (one live call) | `npm run test:anthropic` |
| Re-record reader fixtures from live output (sends data to Anthropic) | `npm run record` |

## Live Claude reader (optional)

1. Copy `bram_frieght_agent/.env.example` to `.env`, in `bram_frieght_agent/` or the repository root. Both are git-ignored.
2. Set `ANTHROPIC_API_KEY`. With a key, `READER_MODE` defaults to `live`.
3. Check the key and model: `npm run test:anthropic`.

> **Privacy:** live mode sends customer email text and attachments to Anthropic. Use `READER_MODE=recorded` for demos and anything that must be deterministic. Never commit `.env`, and never paste keys into docs, logs or tickets.

The live reader is built but **has not been verified** with a recorded live run; the checked-in fixtures are hand-authored.

## Configuration reference

Source of truth: [`bram_frieght_agent/.env.example`](bram_frieght_agent/.env.example) and `apps/api/src/config.ts`.

| Variable | Default | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | empty | Turns on the live reader |
| `ANTHROPIC_MODEL` | `claude-sonnet-5-5` | Reader model |
| `READER_MODE` | `live` with a key, else `recorded` | `recorded` reads `evals/fixtures/` |
| `ROUTEGRID_MODE` | `fake` (the local RouteGrid) | `http` = real adapter (unverified; never in tests or evals) |
| `ROUTEGRID_BASE_URL`, `ROUTEGRID_TOKEN` | empty | HTTP adapter only |
| `FAKE_ROUTEGRID_SCENARIO` | empty | Scripts the local RouteGrid's responses (see above) |
| `ROUTEGRID_RATE_LIMIT` | `18` per minute | Kept under the contract's 20 |
| `RECONCILE_ATTEMPTS`, `RECONCILE_DELAY_MS` | `3`, `1500` | Reconciliation `GET` loop after an uncertain outcome |
| `APPROVAL_MODE` | `approval` | OD-01 interim default; `straight_through` skips the gate |
| `PIETER_CAN_RELEASE` | `true` | OD-02 interim default |
| `GROSS_WEIGHT_POLICY` | `lenient_with_warning` | OD-07 interim default; `strict` rejects weights not labelled gross |
| `DG_NEGATIVE_MENTIONS` | `escalate` | OD-09 interim default ("non-hazardous" still escalates) |
| `NOTES_REQUEST_REF` | `false` | AD-12: add our request reference to RouteGrid notes |
| `AUTH_MODE` | `demo` (non-prod), `unconfigured` (prod) | `off` = no sign-in, local tooling only |
| `DEMO_USERNAME`, `DEMO_PASSWORD` | `admin`, `admin` | Demo account; refused in production |
| `AUTH_MAX_FAILURES`, `AUTH_LOCKOUT_MS` | `5`, `300000` | Sign-in lockout |
| `PORT` | `3001` | API port. The web dev server proxies to 3001. |
| `BATCH_DATE` | `2026-12-14` | Business date of the inbox snapshot |
| `DATA_DIR`, `DB_PATH`, `FIXTURES_DIR` | `../data`, `.data/bramwell.sqlite`, `evals/fixtures` | Storage paths |
| `LLM_PRICE_INPUT_PER_MTOK`, `LLM_PRICE_OUTPUT_PER_MTOK`, `LLM_PRICE_CURRENCY` | empty, empty, `USD` | Tokenomics cost. Empty = tokens only. |
| `MAIL_TRANSPORT` | `outbox` | Only value. Replies are stored and audited, never delivered. |
| `MAIL_FROM_ADDRESS` | empty | Sender shown on replies (default: the inbound `To:` header) |
| `AI_DRAFTING` | `off` | `live` = AI reply drafting, a second LLM use that **needs approval** first |

The interim switches are **not stakeholder decisions**. See [`docs/requirements/open-decisions.md`](docs/requirements/open-decisions.md).

## Reset

Stop the server and delete `bram_frieght_agent/.data/`. The database is recreated on the next start.

To try things without touching your main demo state, run a second API on a copy of the database:

```bash
cd bram_frieght_agent/apps/api
PORT=3011 DB_PATH=/tmp/bramwell-copy.sqlite npx tsx src/api/server.ts
```

> Outside a demo, never delete the database while any booking shows **Outcome unknown**. The ledger is what prevents a second truck.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| The API fails at start-up with an error about `node:sqlite` | Node is older than 22.5 | `node -v`, then upgrade |
| `EADDRINUSE` on 3001 or 5173 | Another dev server is running | Stop it. The web dev server always proxies `/api` to 3001. |
| The app loads but every call fails, or the app keeps returning to sign-in | The API is not running, or the session expired | Check the `[api]` lines in the `npm run dev` output, then sign in again |
| Sign-in refused | Wrong demo credentials, a lockout, or `AUTH_MODE=unconfigured` | Check `.env`; wait 5 minutes after 5 failures |
| "The email could not be read reliably" | Live reader error (key, model or network) | `npm run test:anthropic`, or set `READER_MODE=recorded` |
| Batch says "skipped 9" | The inbox was already processed (checksums) | Expected. Reset `.data/` for a fresh demo. |
| A booking shows **Outcome unknown** | RouteGrid returned `503`, timed out or the server crashed mid-send | Wait: the system checks RouteGrid itself. **Do not rebook by hand.** |
| Agent Monitor shows no evaluation runs | No eval has been run against this database | Run one from **Agent Monitor → Evaluations**, or with the script above using the same `DB_PATH` |
| Tokenomics shows tokens but no cost | `LLM_PRICE_*` is not set | Intended: no cost is guessed |
