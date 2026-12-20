# Bramwell Freight AI Booking Agent: features

What the product offers today. Status was checked against the code on 2026-12-20. Detail and evidence: `CLAUDE.md` §11. Overview, diagrams and screenshots: [`README.md`](README.md); how to run: [`RUN.md`](RUN.md).

**Status key:**
- **Available:** built and covered by automated tests.
- **Browser-tested:** tried in a headless browser; there are no automated UI tests.
- **Off by default:** built, but needs a decision before use.
- **Not yet:** not built.

## Booking pipeline

| Feature | What it does | Status |
|---|---|---|
| Inbox intake | Reads the morning inbox and its attachments. Each email is processed once (checksum). | Available |
| Shipment Reader (AI) | Claude reads email text, images and PDFs and extracts the shipment fields. Each value is quoted from its source; a value it cannot quote is dropped. | Available (recorded mode). Live mode is built but not yet verified with a working key. |
| Email vs attachment conflicts | Shows both values side by side; never merges them silently. | Available |
| SOP checks | Account status, required fields, dates, the 24,000 kg limit and dangerous goods. Every failure is listed, not just the first. | Available |
| Duplicate check | Compares against the RouteGrid export, the booking ledger and the same batch. | Available |
| Outcome routing | Each request becomes one of: needs customer info, dispatcher review, escalated to Pieter, already booked, awaiting approval or not a booking. | Available |
| Customer questions | Drafts the questions for missing or unclear details. A dispatcher sends them. | Available |
| Safe RouteGrid booking | Approval first and rate-limited. A write-ahead ledger prevents double bookings, nothing is blindly retried, and uncertain results are reconciled. | Available against the local RouteGrid built into the app. The real sandbox is not open yet. |
| RouteGrid notes | Driver notes, handling requirements and PO go into the booking notes. | Available |

## Dispatcher app

On 2026-12-20 every page opened without errors in a headless browser. The pages marked "browser-tested" were also worked through in depth.

| Page | What it is for | Status |
|---|---|---|
| [Command Centre](docs/assets/screenshots/02-command-centre.png) | Work queue and request detail, with the evidence highlighted in the original email. | Available (API), browser-tested |
| [Communication Centre](docs/assets/screenshots/03-communication-centre.png) | Customer conversations linked to their booking requests (see below). | Available (API), browser-tested |
| [AI Booking Studio](docs/assets/screenshots/04-booking-studio.png) | Every email the reader read, what it extracted and what the rules decided. | Available (API). At 1440 px wide, the status badge in the detail header is clipped at the right edge (seen 2026-12-20). |
| [Approval Workspace](docs/assets/screenshots/05-approvals.png) | Decide what goes to RouteGrid. The server enforces who may do what. | Available (API) |
| [Activity & Audit](docs/assets/screenshots/07-activity-audit.png) | Append-only log of every AI read, rule decision, human action and RouteGrid call. | Available (API) |
| [Operations Monitor](docs/assets/screenshots/06-operations-monitor.png) | Throughput, latency, failure rate, queue depth and decision time over time, with filters, table views and drill-down. | Available (API), browser-tested |
| [Agent Monitor](docs/assets/screenshots/08-agent-monitor.png) | Evaluation runs, live traces, errors, judge insights and token usage. Cost appears once prices are configured. | Available (API) |
| General | [Demo sign-in](docs/assets/screenshots/01-sign-in.jpg), [light and dark themes](docs/assets/screenshots/09-command-centre-dark.png), keyboard use and mobile layouts. | Browser-tested |

## Sign-in

| Feature | Status |
|---|---|
| Demo sign-in (`AUTH_MODE=demo`, the default outside production): one local account checked server-side, HttpOnly session cookie, "keep me signed in" | Available |
| Lockout after repeated failures (`AUTH_MAX_FAILURES`, `AUTH_LOCKOUT_MS`) | Available |
| Production safety: the demo account is refused when `NODE_ENV=production`; `unconfigured` mode refuses every sign-in | Available |
| Real identity provider, and booking roles taken from the session | **Not yet.** Booking actions take the role from the browser's role selector. |

## Communication Centre

| Feature | Status |
|---|---|
| Conversations grouped by customer and subject, with the quoted history split into messages | Available |
| Folders (Inbox, Unread, Sent, Drafts, Starred, Archived), search, filters and sort | Available |
| Read/unread, star and archive | Available |
| Reply, Reply all and Forward, with drafts saved automatically | Available |
| Suggested replies built from the booking checks: missing-info questions, or a confirmation that includes the RouteGrid reference | Available |
| AI reply drafting, with warnings for unconfirmed booking claims, unknown references and placeholders | **Off by default** (`AI_DRAFTING`). It is a second AI use and needs approval. |
| Sending email | **Not yet.** "Add to outbox" stores and logs the message; nothing reaches the customer. |

## Quality and safety

| Feature | Status |
|---|---|
| Evaluation suite: 53 cases in 6 datasets. Any critical failure fails the run. Optional AI judge. | Available. 53/53 passed on 2026-12-20 (recorded reader). |
| AI is one reader only. Rules, approvals and booking are deterministic code. | Available |
| No secrets or message text in logs. Customer email goes to the AI only in live mode. | Available |

## Not offered yet

- Sending replies by email; replies are never sent automatically, by design.
- A live RouteGrid connection.
- User roles taken from the sign-in session (today the role comes from the browser).
- Automated browser tests.
- Performance targets on the charts (waiting on OD-19).
