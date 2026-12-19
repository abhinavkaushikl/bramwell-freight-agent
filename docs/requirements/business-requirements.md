# Business requirements

> Why the product exists, who it serves and what success looks like.
>
> Source of truth: `../../bramwell-product-requirements.md` – this file collects the relevant sections so each topic can be read on its own. If they differ, the source document wins.

### 1. Executive summary

Bramwell Freight's dispatchers re-type booking emails into RouteGrid by hand every morning (07:00 to 09:30). This leads to missed driver notes and duplicate bookings. The first release delivers:

1. **A booking agent.** It reads each email in the morning inbox with an LLM, extracts the shipment details, and checks them against the Dispatch SOP, the customer accounts and the existing bookings. It then either prepares or submits a RouteGrid booking, or stops with a clear reason.
2. **A dispatcher screen.** For every email it shows what the agent read, which rules passed or blocked, where the agent stopped, whether RouteGrid actually confirmed a booking, and what the dispatcher should do next.

The product must never book the wrong truck, never book an escalation case automatically, never create a duplicate truck, and never report success when nothing was booked. *(kickoff-notes; ASSIGNMENT.md)*

**The main open decision (OD-01, Hannah):** should clean bookings go straight into RouteGrid, or wait for a dispatcher to approve them? This PRD specifies both options and doesn't choose.

### 2. Business context and problem statement

- Bramwell is a road-freight carrier. Shippers (customers) email the dispatch desk to request trucks. Dispatchers check the requests against the SOP and enter valid bookings into RouteGrid, the transport management system. *(README)*
- The assignment brief lists NL, DE, BE, FR and SE as the operating countries. The data also contains a DK delivery (RG-BK-2026-0410) and an FI account (RG-ACC-3071), so the service area is unconfirmed (OD-16). *(ASSIGNMENT.md; discovery §13.4)*
- **The problem:** manual re-typing is slow and error-prone. Busy dispatchers miss driver notes and enter jobs twice. Errors mean wasted trucks and angry customers. *(kickoff-notes, Hannah)*
- **The condition for trust:** dispatchers aren't developers and won't trust a black box. They must see what was checked, what failed and why the agent stopped. *(kickoff-notes, Hannah)*
- **The RouteGrid constraints:** *(kickoff-notes, Tom)*
  - `POST /bookings` has no idempotency key, so a repeated request creates a second truck.
  - A `503` during the morning sync may or may not have saved the booking.
  - `429` means the rate limit was hit.
  - The real sandbox isn't reachable, so v1 is built against the documented contract.

### 3. Users and stakeholder responsibilities

| Actor | Responsibilities in v1 | Source |
|---|---|---|
| **Dispatcher** (ops desk, not a developer) | Reviews each email's outcome. Corrects details, approves or rejects (if OD-01 requires approval). Asks customers for missing information. Investigates possible duplicates and uncertain RouteGrid outcomes. | kickoff-notes; SOP §3; [P] for the specific actions |
| **Pieter Vermeer**, senior dispatcher (`u_204`) | Receives every escalation: account not active, over 24,000 kg, dangerous goods. Decides what to do with them. These are never booked automatically. | SOP §1, §4, §5; kickoff-notes |
| **Hannah Lind**, Head of Dispatch | Owns the product outcome and the open business decisions | kickoff-notes |
| **Tom Novak**, IT | Owns the RouteGrid integration, the API contract and sandbox access | kickoff-notes |
| **AI booking agent** | Reads emails, extracts details, matches accounts, applies the SOP and duplicate checks, prepares bookings, and (depending on OD-01) submits them. Reports the true outcome. **Never** decides escalation cases, guesses missing values or reports unconfirmed success. | ASSIGNMENT.md; SOP; kickoff-notes |
| **Shipper (customer)** | Sends requests and answers follow-up questions | README |
| **Finance** | Sets credit hold. Possibly receives non-booking emails such as payment reminders (OD-13). | README; [D] |

**Who decides what** (confirmed by SOP and kickoff unless marked otherwise):
- **The agent never decides:** escalation cases, missing values or duplicates.
- **The dispatcher decides:** questions to customers (§3), and possible duplicates and uncertain outcomes [P].
- **Pieter decides:** anything escalated.

### 4. Goals, success measures and non-goals

#### 4.1 Goals
| ID | Goal | Source |
|---|---|---|
| G-1 | Remove manual re-typing of morning booking emails | kickoff; ASSIGNMENT.md |
| G-2 | Zero missed driver notes, handling requirements or PO numbers on bookings | kickoff (Hannah); SOP §7 |
| G-3 | Zero duplicate trucks | kickoff (Hannah, Tom); SOP §6 |
| G-4 | Zero automatic bookings of escalation cases | kickoff (Hannah); SOP §1, §4, §5 |
| G-5 | Zero false "booked" messages | kickoff (Hannah) |
| G-6 | Every decision visible and explainable to a dispatcher | kickoff (Hannah); ASSIGNMENT.md |

#### 4.2 Success measures (no numbers are invented; targets are an open decision, OD-19)
| ID | Measure | How it could be measured | Why it matters | Baseline / target |
|---|---|---|---|---|
| SM-1 | Duplicate bookings created by the product | Count RouteGrid bookings that match another on account, route, dates and load | Each one is a wasted truck (Tom, Hannah) | Baseline unknown. Target: OD-19. (G-3 says "zero".) |
| SM-2 | False "Confirmed" statuses | Compare screen statuses with what's actually in RouteGrid | The top trust concern (Hannah) | Target: OD-19 |
| SM-3 | Escalation cases submitted automatically | Count bookings where §1, §4 or §5 triggered but a submission happened without Pieter | A hard rule (SOP, kickoff) | Target: OD-19 |
| SM-4 | Notes completeness | Share of bookings whose notes contain every driver note, handling requirement and PO in the source email | The missed-note problem (Hannah) | Baseline unknown. Target: OD-19. |
| SM-5 | Extraction accuracy | Share of extracted fields the dispatcher had to correct | Shows whether the LLM step can be trusted | Target: OD-19 |
| SM-6 | Manual effort | Emails handled without re-typing, and dispatcher time per morning | The core business problem | Baseline unknown, not in the sources. Target: OD-19. |
| SM-7 | Time to resolve uncertain outcomes | Time from a `503` to a verified status | Morning sync instability (Tom) | Target: OD-19 |

*The full metric definitions, formulas, data sources, baselines and tiers (KPI / guardrail / supporting) are in the separate file **`bramwell-success-metrics.md`**.*

#### 4.3 Non-goals for v1
| ID | Non-goal | Basis |
|---|---|---|
| NG-1 | Connecting to the live RouteGrid sandbox | kickoff (Tom): not open to outside networks yet [C] |
| NG-2 | Making escalation decisions for Pieter (e.g. splitting overweight loads, approving dangerous goods) | SOP §4, §5; kickoff [C] |
| NG-3 | Replying to customers automatically | Not in the sources. SOP §3 says a *dispatcher* replies. [D] |
| NG-4 | Handling finance or payment emails | Out of the booking scope (email 05) [D] |
| NG-5 | External databases or cloud setup | ASSIGNMENT.md [C] |

### 5. Scope and assumptions

#### 5.1 First-release scope [C unless marked]
- Processing the nine-email Monday inbox (`data/inbox/`, including attachments [D]) *(ASSIGNMENT.md)*
- Checks against `docs/dispatch-sop.md`, `data/accounts.csv` and `data/existing-bookings.json` *(ASSIGNMENT.md)*
- A local RouteGrid client that follows `docs/routegrid-api.md` *(ASSIGNMENT.md; kickoff)*
- A dispatcher screen showing what was read, the checks, where the agent stopped, and the next step *(ASSIGNMENT.md)*
- Automated tests or checks for the most important behaviour *(ASSIGNMENT.md)*

#### 5.2 Assumptions (kept as assumptions, not requirements)
| ID | Assumption | Status |
|---|---|---|
| A1 | The operating countries are NL, DE, BE, FR and SE | **Contradicted by the data** (DK booking, FI account). Unresolved (OD-16). |
| A2 | `existing-bookings.json` is the reference for duplicate checks | Supported by SOP §6. Draft. |
| A3 | Approval before booking fits Hannah's trust concerns best | **Recommendation only.** Not a decision (OD-01). |
| A4 | A `429` response means nothing was saved, so retrying is safe | **Unverified.** Depends on the API doc (OD-04, DEP-01). |
| A5 | The extraction step (LLM) can make mistakes. Its output is checked by the SOP rules and shown to a dispatcher, not trusted blindly. | Proposed [P] |
