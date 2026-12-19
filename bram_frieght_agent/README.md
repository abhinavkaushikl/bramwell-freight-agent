# Bramwell Freight – AI booking agent (working slice)

Reads the morning inbox (`../data/inbox/`), extracts shipments with **one** LLM agent (the Shipment Reader, Claude text + vision),
checks every request deterministically against the dispatch SOP, `accounts.csv` and existing bookings, and books in RouteGrid
only through a safe submission worker. A dispatcher screen shows every decision with its evidence.
Design: `../Agent_architecture.md`. Implementation status: [`docs/engineering/implementation-roadmap.md`](docs/engineering/implementation-roadmap.md); full project docs in [`../docs/`](../docs/).

## Run

Requires Node ≥ 22.5 (uses the built-in `node:sqlite`; tested on Node 24).

```bash
cd bram_frieght_agent
npm install
npm test            # 40 tests: SOP rules, duplicates, state machine, RouteGrid failure scenarios, 9-email end-to-end
npm run typecheck   # strict TypeScript, API + web
npm run dev         # API on http://localhost:3001, dispatcher screen on http://localhost:5173
```

In the screen: **Run morning batch** → work through the *Needs you*, *Pieter* and *Outcome unknown* tabs.
Switch the role selector to *Pieter* to act on escalations. Approve email 01 to see a booking confirmed in (fake) RouteGrid.

### Live Claude extraction
Put `ANTHROPIC_API_KEY=...` in `.env` (see `.env.example`; `.env` is git-ignored). With a key the reader calls Claude live.
Test the configured key and model with one small API call using `npm run test:anthropic`.
`npm run record` re-records `evals/fixtures/*.json` from live output (the checked-in fixtures are **hand-authored** from the
emails and the slip, marked as such in `meta`, so tests run offline and deterministically).
Command-line batch without the UI: `npm run batch`.

### Try the failure paths
```bash
FAKE_ROUTEGRID_SCENARIO=503_saved npm run dev   # approve → "outcome unknown" → check finds it → Confirmed, one booking
FAKE_ROUTEGRID_SCENARIO=503_lost  npm run dev   # approve → "decision needed"; resubmit only after a person checks
FAKE_ROUTEGRID_SCENARIO=429,201   npm run dev   # waits Retry-After, checks, then posts once
```
Reset local state: delete `.data/`.

## Dispatcher app (apps/web)
Five screens, deep-linkable (`#/command`, `#/studio/<id>`, `#/approvals`, `#/analytics`, `#/activity`):
**Command Centre** (KPIs, status mix, alerts, recent activity), **AI Booking Studio** (queue + extraction with source badges, real
processing steps, SOP checks, account evidence, original email and slip image, audit trail), **Approvals** (approve / reject /
escalate queues, Pieter queue, decision history), **Analytics** (manual-intervention rate, RouteGrid reliability, blocking checks,
fields corrected by people, intake→decision time, all computed from the audit log) and **Activity & Audit** (filterable event log
with trace and request IDs). Dark and light themes (saved), collapsible sidebar, reduced-motion support, keyboard focus states.
Structure: `styles/tokens.css` (design tokens), `components/` (ui primitives, ActionBar, RequestDetail, Shell, Toast, Icon),
`hooks/` (data, session, theme, route, count-up), `pages/` (lazy-loaded). No UI dependency beyond React. The UI shows only the actions
the API allows; every rule is enforced server-side.

## What happens to the Monday inbox (fixtures)
| Email | Outcome | Why |
|---|---|---|
| 01 | Ready – approve | all checks pass; tail-lift note goes into RouteGrid notes |
| 02 | 2 × Ready – approve | one email, two trucks → two requests |
| 03 | Needs review | final version of the thread used; PO taken from an earlier message must be confirmed; Saturday delivery warning |
| 04 | Needs customer info | no delivery address/date; draft questions shown |
| 05 | Not a booking | payment reminder |
| 06 | With Pieter | > 24,000 kg **and** lithium UN 3481 (both reasons shown) |
| 07 | With Pieter | account on credit hold; "URGENT" changes nothing |
| 08 | Already booked | identical to an existing RouteGrid booking (address abbreviation normalised) |
| 09 | Needs review | cargo, pallets, gross weight and "keep dry" read from `slip-4821.png` (gross, not net/tare) – confirm against the slip |

## Safety properties (tested)
- The LLM never calls RouteGrid, changes state or makes SOP decisions; its output is schema-validated and every value must be quoted verbatim from the source (grounding) or it is dropped.
- Email vs attachment disagreements are shown as conflicts, never merged silently.
- POST /bookings is never retried blindly: write-ahead ledger with a unique shipment fingerprint, pre-submit snapshot, 429 → wait + check, 503/timeout → *outcome unknown* → check RouteGrid → confirmed or human decision. Crash mid-submit is recovered the same way.
- The backend is authoritative: allowed actions per state and role are enforced server-side; the UI only shows them.
- Live RouteGrid adapter is off by default and always off in tests. Customer rows from `accounts.csv` are loaded at runtime only; nothing is logged.

## Layout
```
packages/shared      types, zod schemas, labels (used by API and web)
apps/api/src
  ai/shipment-reader prompts, Claude reader (forced tool call; image/document blocks), recorded reader
  ai/guardrails      grounding check
  intake             email parsing, attachment sniffing, checksums
  services           normalize, reconciler, accountMatcher, rulesEngine, duplicateService, notesBuilder
  orchestrator       state machine (+ role matrix), orchestrator (batch phases A/B/C, review actions)
  integrations/routegrid  interface, fake simulator, HTTP adapter, rate limiter + submission worker
  repositories       SQLite store (requests, append-only events, submission ledger)
  api                Express review API
apps/api/test        vitest
apps/web             React dispatcher screen
evals/fixtures       Shipment Reader outputs for the 9 emails
```
