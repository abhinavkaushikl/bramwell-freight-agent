<a id="readme-top"></a>

<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/banner-light.svg">
  <img src="docs/assets/banner-light.svg" width="100%" alt="Bramwell Freight AI Booking Agent: a truck carries a booking request from the inbox, through the Claude reader, SOP checks and the duplicate check, waits at a barrier until a person approves, and delivers to the RouteGrid depot. Escalations branch off to Pieter.">
</picture>

<br>
<br>

[![One LLM agent: the Shipment Reader](https://img.shields.io/badge/LLM_agents-1_%C2%B7_Shipment_Reader-7C5CFF?style=flat-square&logo=claude&logoColor=white&labelColor=0E1530)](#agent-architecture-one-reader-everything-else-deterministic)
[![Human in the loop: approval-first](https://img.shields.io/badge/human_in_the_loop-approval--first-D93B87?style=flat-square&labelColor=0E1530)](#operating-it-safely)
[![Evals: 53 of 53 passing](https://img.shields.io/badge/evals-53%2F53_passing-0B9773?style=flat-square&labelColor=0E1530)](#testing-and-evaluation)
[![TypeScript, React 19, Node 22.5 or later](https://img.shields.io/badge/TypeScript-React_19_%C2%B7_Node_%E2%89%A522.5-3178C6?style=flat-square&logo=typescript&logoColor=white&labelColor=0E1530)](#quick-start)
[![Last commit](https://img.shields.io/github/last-commit/abhinavkaushikl/bramwell-freight-agent?style=flat-square&label=last%20commit&labelColor=0E1530&color=7C5CFF)](https://github.com/abhinavkaushikl/bramwell-freight-agent/commits)

**[Quick start](#quick-start)** &nbsp;·&nbsp; [The problem](#the-problem) &nbsp;·&nbsp; [How it works](#how-it-works-end-to-end) &nbsp;·&nbsp; [Architecture](#architecture) &nbsp;·&nbsp; [Screenshots](#screenshots) &nbsp;·&nbsp; [Safety](#operating-it-safely) &nbsp;·&nbsp; [Docs](#documentation-map)

<br>

<a href="docs/assets/screenshots/02-command-centre.png" title="Open full size"><img src="docs/assets/screenshots/02-command-centre.png" alt="Command Centre after the morning batch: ten booking requests in a priority queue, with the selected request escalated to Pieter for dangerous goods and overweight" width="900"></a>

</div>

---

## Contents

- [The problem](#the-problem)
- [What the product does](#what-the-product-does)
- [Who uses it](#who-uses-it)
- [How it works, end to end](#how-it-works-end-to-end)
- [Architecture](#architecture)
- [Features](#features)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Testing and evaluation](#testing-and-evaluation)
- [Operating it safely](#operating-it-safely)
- [Troubleshooting](#troubleshooting)
- [Limitations](#limitations)
- [Repository layout](#repository-layout)
- [Documentation map](#documentation-map)
- [Glossary and client source files](#glossary-and-client-source-files)

---

## The problem

Bramwell Freight is a road-freight carrier operating across Europe. Shippers (its customers) book trucks by **emailing the dispatch desk**. Every weekday between **07:00 and 09:30**, dispatchers read those emails, check each one against Bramwell's Dispatch SOP and **re-type the valid ones into RouteGrid**, the transport management system (TMS).

What goes wrong today (from [`docs/kickoff-notes.md`](docs/kickoff-notes.md)):

| Failure | Cost |
|---|---|
| Driver notes (tail lift, keep dry) are missed while re-typing | A wasted trip or damaged cargo |
| The same job is entered twice | A duplicate truck is sent |
| A rule is missed (credit hold, overweight, dangerous goods) | A booking that should have gone to the senior dispatcher |
| RouteGrid is unstable in the morning (`429` / `503`) and has **no idempotency key** | A retry can silently create a second booking |
| Software says "done" when nothing was booked | Dispatchers and customers lose trust |

Hannah Lind, Head of Dispatch, wants the typing gone. Her condition is that **dispatchers can see and trust what the software did**. A black box is not acceptable.

## What the product does

1. **Reads** the morning inbox, attachments included (`data/inbox/*.txt` and `data/inbox/attachments/`).
2. **Extracts** shipment fields with **one LLM agent, the Shipment Reader** (Claude, text and vision). Every value must be quoted from its source, or it is dropped.
3. **Checks** each request **deterministically** against the Dispatch SOP, customer accounts and existing bookings. All failures are listed, not just the first one.
4. **Routes** each request to a clear outcome, such as *Ready – approve?*, *Needs customer info*, *Needs your review*, *With Pieter* or *Already booked*.
5. **Books** in RouteGrid only after a person approves (the interim default). Booking goes through a safe submission worker: rate-limited, with a write-ahead ledger, no blind retries and reconciliation of uncertain results.
6. **Shows** every decision with its evidence in a dispatcher web app. The app also has customer conversations, approvals, monitoring, an audit log and agent evaluations.

> **The AI never books, never changes state and never makes an SOP decision.** It reads. Deterministic code and people decide.

## Who uses it

| Who | Type | Responsibilities in the product |
|---|---|---|
| **Dispatcher** | Person, primary user | Reviews each request, corrects values, approves clean bookings, asks customers for missing details and decides on uncertain RouteGrid outcomes. Cannot release an escalation. |
| **Pieter Vermeer** (`u_204`), senior dispatcher | Person, escalation owner | Decides every escalation: account on credit hold or inactive, over 24,000 kg, dangerous goods. May release an escalation for booking (interim default OD-02), but it still needs approval. |
| **Hannah Lind**, Head of Dispatch | Person, business owner | Owns open business decisions, such as approval-first or straight-through booking (OD-01). |
| **Tom Novak**, IT | Person, technical owner | Owns the RouteGrid contract, credentials and sandbox access. |
| **Shipment Reader** | AI (Claude) | Extracts fields from email text, images and PDFs, quoting the source of each value. Nothing else. |
| **Orchestrator, rules engine and submission worker** | Deterministic code | Enforce SOP rules, duplicate checks, the state machine, the role matrix, the approval gate and safe RouteGrid submission. |

Full persona definitions: [`bramwell-product-requirements.md`](bramwell-product-requirements.md) §3.

---

## How it works, end to end

```mermaid
flowchart TB
  subgraph IN["1 · Intake"]
    direction LR
    A["Morning inbox<br/>emails + attachments"] --> B["Parse, checksum,<br/>sniff file types"]
  end
  subgraph AI["2 · Read (the only AI step)"]
    direction LR
    C["Shipment Reader<br/>Claude text + vision"] --> G["Grounding guardrail<br/>drop unquoted values"]
  end
  subgraph CHK["3 · Check (deterministic)"]
    direction LR
    D["Normalise + reconcile<br/>email vs attachment"] --> E["Match account"]
    E --> F["SOP rules §1–5<br/>all failures collected"]
    F --> H["Duplicate check<br/>snapshot + ledger + batch"]
  end
  subgraph OUT["4 · Decide and act"]
    O{"Orchestrator<br/>+ state machine"}
    O --> P["With Pieter"]
    O --> Q["Needs customer info"]
    O --> R["Needs your review"]
    O --> X["Already booked"]
    O --> N["Not a booking"]
    O --> S["Ready – approve?"]
    S -->|"person approves"| W["Submission worker"]
    W --> RG[("RouteGrid")]
  end
  B --> C
  G --> D
  H --> O
```

### What happens to the Monday inbox

The nine sample emails cover the main scenarios. Their expected outcomes are asserted in [`apps/api/test/e2e.test.ts`](bram_frieght_agent/apps/api/test/e2e.test.ts).

| Email | Scenario | Outcome | Why |
|---|---|---|---|
| 01 | Valid booking | Ready – approve? | All checks pass. The tail-lift note goes into RouteGrid notes. |
| 02 | One email, two trucks | 2 × Ready – approve? | Split into two requests. |
| 03 | Email thread with changes | Needs your review | The latest version is used. A PO from an earlier message must be confirmed. |
| 04 | Missing delivery details | Needs customer info | Questions for the customer are drafted, never guessed. |
| 05 | Payment reminder | Not a booking | Passed to the right team. |
| 06 | 25,400 kg **and** lithium UN 3481 | With Pieter | Both reasons are shown (SOP §4 and §5). |
| 07 | Account on credit hold, "URGENT" | With Pieter | Urgency wording changes nothing (SOP §1). |
| 08 | Re-sent booking | Already booked | Matches an existing RouteGrid booking, after address normalisation. |
| 09 | Values only on a loading-slip photo | Needs your review | Cargo, pallets and **gross** weight are read from `slip-4821.png`, never net or tare weight. A person confirms them. |

### Request lifecycle

Every state change goes through [`stateMachine.ts`](bram_frieght_agent/apps/api/src/orchestrator/stateMachine.ts). It whitelists each transition and the roles allowed to trigger it. The diagram shows the main paths.

```mermaid
stateDiagram-v2
  [*] --> PROCESSING
  PROCESSING --> NOT_A_BOOKING
  PROCESSING --> NEEDS_INFORMATION
  PROCESSING --> DISPATCHER_REVIEW
  PROCESSING --> ESCALATED
  PROCESSING --> ALREADY_BOOKED
  PROCESSING --> AWAITING_APPROVAL
  NEEDS_INFORMATION --> PROCESSING: dispatcher corrects
  DISPATCHER_REVIEW --> PROCESSING: confirm / correct
  ESCALATED --> AWAITING_APPROVAL: Pieter releases
  ESCALATED --> CLOSED: Pieter closes
  AWAITING_APPROVAL --> READY_TO_SUBMIT: person approves
  READY_TO_SUBMIT --> SUBMITTING
  SUBMITTING --> CONFIRMED: 201 + booking ID
  SUBMITTING --> REJECTED: 400
  SUBMITTING --> OUTCOME_UNCERTAIN: 503 / timeout / crash
  OUTCOME_UNCERTAIN --> CONFIRMED: reconciliation finds exactly one
  OUTCOME_UNCERTAIN --> UNCERTAIN_NEEDS_DECISION: not found / ambiguous
  UNCERTAIN_NEEDS_DECISION --> READY_TO_SUBMIT: person checked, resubmit
  UNCERTAIN_NEEDS_DECISION --> CONFIRMED: person enters booking ID
  REJECTED --> PROCESSING: correct a value
  NOT_A_BOOKING --> CLOSED
  CONFIRMED --> [*]
  ALREADY_BOOKED --> [*]
  CLOSED --> [*]
```

---

## Architecture

### System components

```mermaid
flowchart TB
  subgraph WEB["Dispatcher app · React 19 + Vite (apps/web)"]
    UI["7 pages: Command Centre · Communication Centre · AI Booking Studio<br/>Approvals · Operations Monitor · Activity & Audit · Agent Monitor"]
  end

  subgraph API["API · Express 5 + node:sqlite (apps/api)"]
    AUTH["auth/auth.ts<br/>demo sign-in, session cookie, lockout"]
    ROUTES["api/server.ts · mail/router.ts<br/>observability/router.ts · evals/router.ts"]
    ORCH["orchestrator/<br/>orchestrator.ts · stateMachine.ts"]
    INTAKE["intake/emailIntake.ts"]
    READER["ai/shipment-reader/reader.ts<br/>+ ai/guardrails/grounding.ts"]
    SVC["services/<br/>normalize · reconciler · accountMatcher<br/>rulesEngine · duplicateService · notesBuilder"]
    WORKER["integrations/routegrid/submissionWorker.ts<br/>rate limit · ledger · reconcile"]
    MAIL["mail/<br/>conversations · suggestions · drafting (off)"]
    OBS["observability/monitoring.ts<br/>evals/runner.ts"]
  end

  DB[("SQLite<br/>batches · emails · requests · events<br/>ledger · llm_usage · eval_runs · mail_*")]
  CLAUDE(["Anthropic API<br/>live mode only"])
  FIX[("evals/fixtures<br/>recorded reader outputs")]
  RG[("RouteGrid<br/>local, built in (default)<br/>HTTP adapter, unverified")]
  DATA[("data/<br/>inbox · accounts.csv · existing-bookings.json")]

  UI -->|"/api/*, session cookie"| AUTH --> ROUTES
  ROUTES --> ORCH
  ORCH --> INTAKE --> DATA
  ORCH --> READER
  READER -.->|live| CLAUDE
  READER -.->|recorded| FIX
  ORCH --> SVC --> DATA
  ORCH --> WORKER --> RG
  ROUTES --> MAIL
  ROUTES --> OBS
  ORCH --> DB
  WORKER --> DB
  MAIL --> DB
  OBS --> DB
```

### Agent architecture: one reader, everything else deterministic

```mermaid
flowchart TB
  subgraph INPUT["Inputs per email"]
    T["Email body<br/>text"]
    I["Images: PNG · JPEG · WebP<br/>sent as base64 image blocks"]
    P["PDFs<br/>sent as base64 document blocks"]
  end
  subgraph READER["Shipment Reader · ANTHROPIC_MODEL (default claude-sonnet-5-5)"]
    PR["Prompts<br/>email-v1 · attachment-v1"]
    CALL["Messages API<br/>forced tool call<br/>max_tokens 4096"]
    PR --> CALL
  end
  T --> CALL
  I --> CALL
  P --> CALL
  CALL --> Z["Schema<br/>validation"]
  Z --> GR["Grounding guardrail<br/>value must be quoted<br/>from the source"]
  GR -->|"kept, with provenance"| NEXT["Normalise → reconcile →<br/>rules → duplicates → state"]
  GR -->|"not quoted"| DROP["Dropped<br/>(never guessed)"]
  CALL -.-> EV[("events: reader.email /<br/>reader.attachment / reader.error")]
  CALL -.-> US[("llm_usage: tokens,<br/>latency, prompt version")]
```

| The AI may | The AI may never |
|---|---|
| Read email text, images and PDFs | Call RouteGrid |
| Return structured fields with a source quote for each | Change a request's state |
| | Make an SOP, duplicate or escalation decision |
| | Fill in a value it cannot quote |

There are two more LLM uses. Neither is an agent: each is one call with no tools, and both are **off unless configured**.
- **AI reply drafting** (`AI_DRAFTING=live`) suggests reply text for a dispatcher to edit. It needs approval before it is switched on, because it sends customer email text to Anthropic.
- **The LLM eval judge** adds semantic scores to eval runs (`judge: "llm"`).

### Safe RouteGrid submission

`POST /bookings` has **no idempotency key**, and a `503` may still have saved the booking. So the worker never retries blindly:

```mermaid
sequenceDiagram
  autonumber
  actor D as Dispatcher
  participant O as Orchestrator
  participant W as Submission worker
  participant L as Ledger (SQLite)
  participant RG as RouteGrid
  D->>O: Approve request
  O->>W: READY_TO_SUBMIT
  W->>RG: GET /bookings (pre-submit check)
  alt identical booking already in RouteGrid
    W->>O: ALREADY_BOOKED
  else not found
    W->>L: Write-ahead entry (unique shipment fingerprint)
    alt same shipment already active or confirmed in ledger
      W->>O: ALREADY_BOOKED
    end
    W->>RG: POST /bookings (rate limit 18/min, contract 20)
    alt 201 Created
      RG-->>W: booking ID
      W->>O: CONFIRMED (only with a RouteGrid ID)
    else 400
      W->>O: REJECTED, reason shown
    else 429
      W->>W: wait Retry-After
      W->>RG: GET /bookings (check before any re-POST)
    else 503 / timeout / crash
      W->>O: OUTCOME_UNCERTAIN, do not rebook
      loop up to RECONCILE_ATTEMPTS
        W->>RG: GET /bookings
      end
      alt exactly one match
        W->>O: CONFIRMED
      else none or ambiguous
        W->>O: UNCERTAIN_NEEDS_DECISION, a person decides
      end
    end
  end
```

A `429` is treated as possibly saved too (interim default OD-04): the worker waits for `Retry-After` and checks before posting again. Design rationale and decision register: [`Agent_architecture.md`](Agent_architecture.md) and [`docs/architecture/`](docs/architecture/).

---

## Features

Status key: ✅ built and covered by automated tests · 🧪 built, checked by hand in a headless browser · ⏸ built, **off by default** · ⬜ not built yet. Detail and evidence: [`FEATURE.md`](FEATURE.md).

| Area | Feature | Status |
|---|---|---|
| Pipeline | Inbox intake, once per email (checksum) | ✅ |
| Pipeline | Shipment Reader, recorded mode (offline, deterministic) | ✅ |
| Pipeline | Shipment Reader, live Claude text + vision | Built, **not verified live** (fixtures are hand-authored) |
| Pipeline | Grounding, normalisation, provenance, email-vs-attachment conflicts shown side by side | ✅ |
| Pipeline | SOP §1–7 checks, all failures listed | ✅ |
| Pipeline | Duplicate check against snapshot, ledger and same batch | ✅ |
| Pipeline | Drafted customer questions for missing details | ✅ |
| Booking | Approval gate (approval-first interim default) | ✅ |
| Booking | Safe submission: ledger, rate limit, reconciliation | ✅ against the **local** RouteGrid |
| Booking | Real RouteGrid HTTP adapter | Built, **never run** against a real server (sandbox not open) |
| App | Demo sign-in: HttpOnly session cookie, lockout after repeated failures | ✅ |
| App | 7 pages, light and dark themes, keyboard focus, reduced motion | 🧪 (no automated UI tests) |
| Communication | Conversations, folders, search, star, archive, drafts, reply / reply all / forward, suggested replies | ✅ API · 🧪 UI |
| Communication | AI reply drafting | ⏸ `AI_DRAFTING=off` |
| Communication | Sending email to customers | ⬜ outbox only, nothing is delivered |
| Monitoring | Operations Monitor (throughput, latency, failures, queue depth) | ✅ |
| Monitoring | Agent Monitor (evals, live traces, errors, tokenomics, judge insights) | ✅ API · 🧪 UI |
| Monitoring | Activity & Audit (append-only event log) | ✅ |
| Quality | Eval suite: 6 datasets, 53 cases, any critical failure fails the run | ✅ 53/53 |
| Security | User role taken from the session (today the role comes from the browser) | ⬜ |

---

## Screenshots

Real screenshots of the running app, captured on 2026-12-20 at 1440 × 900. **Click any screenshot to open it full size.** Setup: recorded reader, local RouteGrid, demo sign-in, a fresh scratch database after **Run morning batch** and one eval run. All customer data is the fictional sample data supplied with the assignment. Email addresses are blurred.

| | |
|---|---|
| <a href="docs/assets/screenshots/01-sign-in.jpg" title="Open full size"><img src="docs/assets/screenshots/01-sign-in.jpg" alt="Sign-in page" width="440"></a><br/>**Sign-in.** Demo account checked server-side, HttpOnly session cookie, "Demo environment" badge. | <a href="docs/assets/screenshots/02-command-centre.png" title="Open full size"><img src="docs/assets/screenshots/02-command-centre.png" alt="Command Centre" width="440"></a><br/>**Command Centre.** KPIs, a priority queue and the selected request's progress, next step and reasons (here: dangerous goods + over 24 t → Pieter). |
| <a href="docs/assets/screenshots/03-communication-centre.png" title="Open full size"><img src="docs/assets/screenshots/03-communication-centre.png" alt="Communication Centre" width="440"></a><br/>**Communication Centre.** Inbox grouped into conversations linked to their booking request. Shows an "Outbox only" warning, as nothing is emailed. | <a href="docs/assets/screenshots/04-booking-studio.png" title="Open full size"><img src="docs/assets/screenshots/04-booking-studio.png" alt="AI Booking Studio" width="440"></a><br/>**AI Booking Studio.** Email 09: values read from the loading-slip photo wait for human review; RouteGrid says "Not booked". |
| <a href="docs/assets/screenshots/05-approvals.png" title="Open full size"><img src="docs/assets/screenshots/05-approvals.png" alt="Approval Workspace" width="440"></a><br/>**Approvals.** Ready, escalated and outcome-unknown queues. Interim policy warnings (OD-07) are shown inline. | <a href="docs/assets/screenshots/06-operations-monitor.png" title="Open full size"><img src="docs/assets/screenshots/06-operations-monitor.png" alt="Operations Monitor" width="440"></a><br/>**Operations Monitor.** KPIs, throughput and outcome mix computed from the audit log; it says so when the reader runs on fixtures. |
| <a href="docs/assets/screenshots/07-activity-audit.png" title="Open full size"><img src="docs/assets/screenshots/07-activity-audit.png" alt="Activity and Audit" width="440"></a><br/>**Activity & Audit.** Append-only log of every AI read, rule check, state change and RouteGrid call, with trace and request IDs. | <a href="docs/assets/screenshots/08-agent-monitor.png" title="Open full size"><img src="docs/assets/screenshots/08-agent-monitor.png" alt="Agent Monitor overview" width="440"></a><br/>**Agent Monitor.** Agent executions, eval pass rate, critical failures and RouteGrid success. |
| <a href="docs/assets/screenshots/10-agent-monitor-evaluations.png" title="Open full size"><img src="docs/assets/screenshots/10-agent-monitor-evaluations.png" alt="Agent Monitor evaluations" width="440"></a><br/>**Evaluations.** 6 datasets, 53 cases; run all, with the live reader, or with the LLM judge. | <a href="docs/assets/screenshots/09-command-centre-dark.png" title="Open full size"><img src="docs/assets/screenshots/09-command-centre-dark.png" alt="Command Centre in dark theme" width="440"></a><br/>**Dark theme.** Every page has hand-tuned light and dark themes. |

---

## Quick start

**Requirements:** Node.js **≥ 22.5**, because the app uses the built-in `node:sqlite` (developed on Node 24). No external database, no cloud account and no API key are needed.

```bash
cd bram_frieght_agent
npm install
npm run dev          # API on http://localhost:3001 · app on http://localhost:5173
```

1. Open **http://localhost:5173** and sign in with the local demo account. It defaults to `admin` / `admin` unless `DEMO_USERNAME` / `DEMO_PASSWORD` are set, and it is refused in production.
2. Click **Run morning batch** in Command Centre.
3. Work through the queues. Use the profile menu (top right) to switch the role to **Pieter · Ops lead** for escalations. Approve email 01 to see a booking confirmed in the **local** RouteGrid.
4. **Reset:** stop the server and delete `bram_frieght_agent/.data/`.

Without an API key the reader uses the **recorded** outputs in `evals/fixtures/`, so the whole demo runs offline. Full run guide, failure-path demos and troubleshooting: [`RUN.md`](RUN.md).

## Configuration

Copy [`bram_frieght_agent/.env.example`](bram_frieght_agent/.env.example) to `.env`, either in `bram_frieght_agent/` or in the repository root. Both locations are git-ignored. **Never commit `.env`.**

| Variable | Default | What it controls |
|---|---|---|
| `ANTHROPIC_API_KEY` | empty | Turns on the live Shipment Reader. Live mode **sends customer email content to Anthropic**. |
| `READER_MODE` | `live` if a key is set, else `recorded` | Force `recorded` for deterministic runs |
| `ANTHROPIC_MODEL` | `claude-sonnet-5-5` | Reader model |
| `ROUTEGRID_MODE` | `fake` (the local RouteGrid) | `http` uses the unverified real adapter. Never used in tests or evals. |
| `FAKE_ROUTEGRID_SCENARIO` | empty | Scripts the local RouteGrid's responses, e.g. `503_saved`, `503_lost`, `429,201` |
| `APPROVAL_MODE` | `approval` | OD-01, interim. `straight_through` skips the approval gate. |
| `PIETER_CAN_RELEASE` · `GROSS_WEIGHT_POLICY` · `DG_NEGATIVE_MENTIONS` · `NOTES_REQUEST_REF` | `true` · `lenient_with_warning` · `escalate` · `false` | Other interim decision switches (OD-02, OD-07, OD-09, AD-12) |
| `AUTH_MODE` | `demo` outside production, `unconfigured` in production | `off` opens the API (local tooling only) |
| `AI_DRAFTING` | `off` | AI reply drafting; needs approval first |
| `MAIL_TRANSPORT` | `outbox` | The only value: replies are stored, **never sent** |
| `LLM_PRICE_INPUT_PER_MTOK` / `LLM_PRICE_OUTPUT_PER_MTOK` | empty | Cost in Tokenomics. Empty shows tokens only, never a guessed cost. |

The interim switches are **not stakeholder decisions**. They stay configurable until Bramwell decides; see [`docs/requirements/open-decisions.md`](docs/requirements/open-decisions.md). Every variable is listed in [`RUN.md`](RUN.md#configuration-reference).

---

## Testing and evaluation

```bash
cd bram_frieght_agent
npm test                # Vitest: SOP rules, duplicates, state machine, RouteGrid failures, auth, mail, monitoring, 9-email e2e
npm run typecheck       # strict TypeScript, API + web
npm run build -w apps/web

# Agent evaluation suite (no npm alias yet). Always use a scratch DB, never .data/
cd apps/api && DB_PATH=/tmp/bramwell-evals.sqlite npx tsx scripts/runEvals.ts [--live] [--datasets=a,b]
```

**Latest results (run 2026-12-20):**

| Check | Result |
|---|---|
| `npm test` | **79 / 80 pass.** The one failure is a known, pre-existing mismatch: `morning-inbox-2026-12-15.test.ts` expects 18 emails, but `evals/inboxes/morning-2026-12-15/` holds 21. Whether the test or the inbox is right has not been decided. |
| `npm run typecheck` | Clean |
| Web production build | Succeeds |
| Eval suite (recorded reader) | **53 / 53 pass, 0 critical** |

Any **critical** eval failure fails the run, whatever the average score. Critical failures include an auto-booked escalation, a false "Confirmed", a duplicate POST and a fabricated value. There are no automated browser tests; the UI was checked by hand in a headless browser. Details: [`docs/agent-evaluation-framework.md`](docs/agent-evaluation-framework.md) and [`docs/engineering/testing-strategy.md`](docs/engineering/testing-strategy.md).

---

## Operating it safely

The golden rule: **if the screen says "Outcome unknown", do not rebook by hand.** The system checks RouteGrid first, and only then asks a person.

- Escalations (credit hold or inactive account, over 24,000 kg, dangerous goods, ADR, UN numbers, lithium) are **never** booked automatically. A dispatcher cannot release them; only Pieter can.
- Missing or unclear details are **never guessed**. Questions are drafted, and a dispatcher sends them.
- Email-versus-attachment disagreements are **shown**, never silently merged.
- "Confirmed" always carries a RouteGrid booking ID.
- Use the local RouteGrid (**`ROUTEGRID_MODE=fake`**, the default) for development, tests, evals and demos.

Situation-by-situation guide for dispatchers: [`docs/operations/runbook.md`](docs/operations/runbook.md).

## Troubleshooting

| Symptom | Fix |
|---|---|
| The API fails at start-up with an error about `node:sqlite` | Upgrade to Node ≥ 22.5 (`node -v`) |
| Port 3001 or 5173 already in use | Stop the other process. The web dev server always proxies `/api` to port 3001. |
| Sign-in refused | Check `DEMO_USERNAME` / `DEMO_PASSWORD` in `.env`. After 5 failures the sign-in is locked for 5 minutes (`AUTH_MAX_FAILURES`, `AUTH_LOCKOUT_MS`). `AUTH_MODE=unconfigured` refuses every sign-in by design. |
| "The email could not be read reliably" | Live reader error. Check the key and model with `npm run test:anthropic`, or set `READER_MODE=recorded`. |
| Batch reports "skipped 9" | Expected: the same email is never processed twice. Delete `.data/` to start a fresh demo. |
| Stale or odd demo state | Stop the server and delete `bram_frieght_agent/.data/`. **Never** do this while a booking outcome is uncertain in a real setting. |

More: [`RUN.md`](RUN.md#troubleshooting).

## Limitations

Stated plainly, so nobody relies on something that is not there:

- **No email is sent.** Replies go to an outbox, and dispatchers copy them into their mail client.
- **No live RouteGrid.** Bookings go to a local RouteGrid built into the app, which follows `docs/routegrid-api.md`. The HTTP adapter for the real RouteGrid has never run against a real server, because the sandbox is not open yet.
- **The live Claude reader is not verified.** The reader fixtures are hand-authored, not recorded from live runs.
- **Roles are trusted from the browser** for booking actions. The server enforces the role matrix, but takes the role from the request body.
- **No automated UI tests**, no alerting, no parent/child trace spans and no safe replay tooling.
- **No performance targets** on the charts, because OD-19 is still open.
- Reference data is a **snapshot export of 2026-12-14**, not live.

## Repository layout

```text
.
├── README.md · RUN.md · FEATURE.md          ← start here
├── ASSIGNMENT.md                            the original brief
├── Agent_architecture.md                    approved architecture and build plan
├── bramwell-product-requirements.md         PRD (+ success metrics and business understanding docs)
├── data/                                    client data: inbox, accounts.csv, existing-bookings.json (read-only)
├── docs/                                    client sources + derived requirements / architecture / ops docs
│   └── assets/screenshots/                  screenshots used in this README
└── bram_frieght_agent/                      the application (npm workspaces)
    ├── packages/shared/                     types, zod schemas, UI labels
    ├── apps/api/                            Express API, pipeline, SQLite, Vitest suites, scripts
    ├── apps/web/                            React dispatcher app
    └── evals/                               reader fixtures, eval datasets, extra test inboxes
```

The application folder name `bram_frieght_agent` is spelled that way on purpose. Code-level map: [`bram_frieght_agent/README.md`](bram_frieght_agent/README.md).

## Documentation map

| I want to… | Read |
|---|---|
| Run it, try the failure paths, fix set-up problems | [`RUN.md`](RUN.md) |
| See every feature and its status | [`FEATURE.md`](FEATURE.md) |
| Understand the code layout | [`bram_frieght_agent/README.md`](bram_frieght_agent/README.md) |
| Browse all documentation by topic | [`docs/README.md`](docs/README.md) |
| Understand the business and the problem | [`business-and-product-understanding.md`](business-and-product-understanding.md) · [`bramwell-product-requirements.md`](bramwell-product-requirements.md) · [`bramwell-success-metrics.md`](bramwell-success-metrics.md) |
| See the architecture and the reasons behind it | [`Agent_architecture.md`](Agent_architecture.md) · [`docs/architecture/`](docs/architecture/) |
| Check the rules the system must follow | [`docs/dispatch-sop.md`](docs/dispatch-sop.md) · [`docs/routegrid-api.md`](docs/routegrid-api.md) · [`docs/requirements/business-rules.md`](docs/requirements/business-rules.md) |
| See open decisions | [`docs/requirements/open-decisions.md`](docs/requirements/open-decisions.md) · [`docs/traceability/decision-log.md`](docs/traceability/decision-log.md) |
| Operate it day to day | [`docs/operations/runbook.md`](docs/operations/runbook.md) |

---

## Glossary and client source files

| Word | Meaning here |
|---|---|
| Shipper | The customer paying Bramwell Freight to move goods by truck |
| Dispatcher | A person on Bramwell's ops desk who checks and books trucks (not a developer) |
| TMS / RouteGrid | Transport management system, where confirmed bookings live |
| Credit hold | Finance has paused new bookings for an account until overdue bills are paid |
| ADR / UN number | European rules and hazard codes (such as `UN 3481`) for dangerous goods like lithium batteries |
| Tail lift | A lift at the back of a truck, used when a delivery site has no loading dock |
| Tarpaulin trailer | A covered trailer for cargo that must stay dry |
| Gross / net / tare | Total weight / goods only / packaging. Only **gross** counts against the 24,000 kg limit. |

| Client file | What it is |
|---|---|
| [`docs/kickoff-notes.md`](docs/kickoff-notes.md) | Notes from the first meeting with Hannah Lind (Head of Dispatch) and Tom Novak (IT) |
| [`docs/dispatch-sop.md`](docs/dispatch-sop.md) | Bramwell's dispatch rules (SOP rev. 4), as their team wrote them |
| [`docs/routegrid-api.md`](docs/routegrid-api.md) | RouteGrid REST API contract, including limits and errors |
| `data/accounts.csv` | Customer accounts exported from RouteGrid, with account status |
| `data/existing-bookings.json` | Bookings already confirmed in RouteGrid on Monday morning |
| `data/inbox/email-*.txt` | Nine emails from Monday morning, **2026-12-14** |
| `data/inbox/attachments/` | Attachments referenced by those emails (`slip-4821.png`) |
