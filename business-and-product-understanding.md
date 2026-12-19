# Bramwell Freight: Business and Product Understanding

A living requirements document. Each stage adds to it. Nothing here is a technical design.

**Status legend**
- **Draft (pending review)**: new in this stage, not yet approved.
- **Agreed**: approved by the reviewer.

**Sources used so far**
- `README.md` (top-level)
- `docs/kickoff-notes.md` (kickoff meeting, 11 Dec 2026)

**Not yet inspected:** `docs/dispatch-sop.md`, `docs/routegrid-api.md`, `data/accounts.csv`, `data/existing-bookings.json`, `data/inbox/*`.

---

## 1. Business context
*Status: Draft (pending review). Added in Stage 01.*

- Bramwell Freight is a road-freight carrier. It moves customers' goods by truck. *(README, intro)*
- The assignment brief names the countries it operates in as the Netherlands, Germany, Belgium, France and Sweden. The README says only "across Europe". *(ASSIGNMENT.md; README intro)*
- **Shippers** are the paying customers. They ask for a truck by sending an email to the dispatch desk. *(README, "Words you'll meet")*
- **Dispatchers** on the ops desk check each request against Bramwell's rules. They then enter valid bookings into **RouteGrid**, Bramwell's transport management system (TMS). RouteGrid is where confirmed bookings live. *(README)*
- The cargo can include things that need special handling: dangerous goods (ADR / UN numbers, e.g. lithium batteries), deliveries needing a tail lift, and cargo that must stay dry and so needs a tarpaulin trailer. *(README, glossary)*. These are glossary terms only. The rules for them are in the SOP, which has not been inspected yet.
- Finance can put an account on **credit hold**, which pauses new bookings until overdue bills are paid. *(README glossary)*

## 2. Problem statement
*Status: Draft (pending review). Added in Stage 01.*

Every weekday morning, booking emails pile up and dispatchers re-type them into RouteGrid by hand. This is slow, and it causes errors. When the desk is busy, driver notes get missed and the same job gets entered twice. Each error costs real money (a wasted truck) and hurts the customer relationship (an angry customer). *(kickoff-notes, Hannah's 1st and 2nd statements)*

Hannah wants that manual typing replaced by an AI booking agent. Her condition is that dispatchers can see and trust what it did. She will not accept a black box. *(kickoff-notes, Hannah's 2nd statement; README)*

## 3. Current-state workflow
*Status: Draft (pending review). Added in Stage 01.*

```mermaid
flowchart TD
    A[Shipper emails booking request<br/>07:00 to 09:30] --> B[Dispatch inbox]
    B --> C[Dispatcher reads email]
    C --> D{Check against Bramwell rules}
    D -->|Hazardous, over one standard truck,<br/>or customer on credit hold| E[Hand to Pieter Vermeer<br/>senior dispatcher]
    D -->|Valid| F[Dispatcher re-types addresses,<br/>dates, weights into RouteGrid]
    F --> G[Booking confirmed in RouteGrid]
    F -.->|Known failure modes| H[Missed driver note /<br/>duplicate booking]
```

Sources: the 07:00 to 09:30 window, the re-typing and the failure modes come from kickoff-notes (Hannah, 1st statement). The escalation to Pieter comes from kickoff-notes (Hannah, 3rd statement). The overall flow comes from the README, "How it fits together".

What the two sources do not say: how the current process handles invalid or incomplete emails (does someone reply to the customer?), what Pieter does with escalated jobs, and whether anyone confirms the booking back to the customer. See Open Questions.

## 4. Users and stakeholders
*Status: Draft (pending review). Added in Stage 01.*

| Person / role | Responsibility | What they care about | Source |
|---|---|---|---|
| **Dispatchers** (ops desk) | Read booking emails, check rules, enter bookings in RouteGrid | They are not developers. They need to see what was checked, what failed and why it stopped. They are the ones who deal with the fallout of mistakes. | kickoff-notes (Hannah); README |
| **Hannah Lind**, Head of Dispatch | Owns the dispatch desk and the business outcome | No wrong trucks, no false "success" messages, and nothing her team can't see into. She has not yet decided whether to auto-book or require approval. | kickoff-notes |
| **Pieter Vermeer**, senior dispatcher | Handles all escalated bookings (hazardous, over one truck, credit hold) | Must receive these jobs and must never have them booked automatically | kickoff-notes (Hannah, 3rd statement) |
| **Tom Novak**, IT | Owns the RouteGrid integration and its constraints | RouteGrid's reliability problems (duplicates, 503s, 429s). Wants the build to follow the documented contract so the real sandbox can be plugged in later. | kickoff-notes (Tom) |
| **Shippers** (customers) | Send booking requests by email | Indirect stakeholders: they need the right truck, booked once | README; kickoff-notes |
| **Finance** | Sets credit hold on accounts | Indirect stakeholders: no new bookings for accounts on hold | README glossary |

## 5. Business goals and product outcomes
*Status: Draft (pending review). Added in Stage 01.*

**Confirmed goals** (stated in the sources):
1. Stop dispatchers re-typing morning booking emails into RouteGrid by hand. *(kickoff-notes; README)*
2. Cut down on missed driver notes and duplicate entries. *(kickoff-notes, Hannah 1st)*
3. Never book the wrong truck, and never report success when nothing was booked. *(kickoff-notes, Hannah 2nd)*
4. Make the agent's work visible: what it checked, what failed and why it stopped. *(kickoff-notes, Hannah 2nd)*
5. Never auto-book hazardous jobs, jobs over one standard truck, or jobs for customers on credit hold. Send them to Pieter. *(kickoff-notes, Hannah 3rd)*
6. Never create a duplicate truck in RouteGrid, given that it has no idempotency key and its 503 responses leave the outcome unclear. *(kickoff-notes, Tom 1 & 2)*
7. Build against the documented RouteGrid contract, so the real sandbox can be swapped in later. *(kickoff-notes, Tom)*

**Confirmed v1 scope** (from the assignment brief): a booking agent that reads the inbox with an LLM, checks the rules and calls a local RouteGrid client, plus a dispatcher screen showing what was read, which rules passed or blocked, where it stopped and what to do next.

**Proposed outcome measures** *(assumption, not a requirement, for Hannah to confirm)*: zero duplicate bookings; zero false "booked" messages; zero escalation cases booked automatically; less manual typing time each morning.

## 6. Confirmed facts from kickoff
*Status: Draft (pending review). Added in Stage 01.*

| # | Fact | Source |
|---|---|---|
| F1 | Booking emails arrive mainly between 07:00 and 09:30 | kickoff-notes, Hannah 1st |
| F2 | Dispatchers currently copy addresses, dates and weights into RouteGrid by hand | kickoff-notes, Hannah 1st |
| F3 | Known errors: missed driver notes and duplicate entries | kickoff-notes, Hannah 1st |
| F4 | Dispatchers are not developers | kickoff-notes, Hannah 2nd; README |
| F5 | Hazardous jobs, jobs heavier than one standard truck and customers on credit hold go to Pieter Vermeer and are **never** auto-booked | kickoff-notes, Hannah 3rd |
| F6 | `POST /bookings` has no idempotency key. Sending the same booking twice creates two trucks. | kickoff-notes, Tom 1 |
| F7 | During the morning sync window, RouteGrid sometimes returns `503`. The booking may or may not have been saved. | kickoff-notes, Tom 2 |
| F8 | RouteGrid returns `429` when it gets too many requests at once | kickoff-notes, Tom 2 |
| F9 | The RouteGrid sandbox is not reachable from outside. v1 builds against the exported files and the API doc. | kickoff-notes, Tom |
| F10 | The inbox was exported on Monday, 14 Dec 2026 | README |
| F11 | Whether to auto-book clean bookings or require dispatcher approval is **undecided** | kickoff-notes, "Open" |

## 7. Open questions and decisions
*Status: Draft (pending review). Added in Stage 01.*

### Decisions needed (owner in brackets)

| # | Question | Why it matters | Owner |
|---|---|---|---|
| D1 | **Should clean bookings auto-book into RouteGrid, or wait for a dispatcher to approve them?** | This is the main trust and risk trade-off: speed against the risk of a wrong truck. The brief tells us to choose a v1 direction and record the assumption. | Hannah |
| D2 | When a `503` leaves it unclear whether a booking was saved, can we check RouteGrid for it before retrying? | This decides how we avoid duplicates. The answer depends on the API doc (next stage). | Tom |
| D3 | How should escalations reach Pieter: a queue on the screen, email, or something else? | The sources say "goes to Pieter" but not how | Hannah |

### Open questions (information missing)

| # | Question | Source gap |
|---|---|---|
| Q1 | What exactly counts as "one standard truck" (weight, pallets, length)? | kickoff-notes does not define it. Probably in the SOP. |
| Q2 | What counts as "hazardous": any UN number, only some ADR classes, or certain keywords? | Not defined in kickoff. Probably in the SOP. |
| Q3 | What happens today with emails that are incomplete or unclear? Who replies to the customer? | Not covered |
| Q4 | Does the customer get a confirmation once the booking is made, and if so, who sends it? | Not covered |
| Q5 | When exactly is the "morning sync window" when 503s happen? | kickoff-notes says only "morning" |
| Q6 | What does a "duplicate" mean in business terms: the same customer, route and date, or a matching reference number? | The duplicate problem is described but not defined |
| Q7 | What do dispatchers need to do to correct or override the agent's decision? | Not covered |

### Assumptions (not requirements, kept for review)

| # | Assumption |
|---|---|
| A1 | The countries listed in the assignment brief (NL, DE, BE, FR, SE) are where Bramwell operates. The README says only "Europe". |
| A2 | "Existing bookings" (per the README) are meant for detecting duplicates. To be confirmed when the data is inspected. |
| A3 | For v1, a "safe by default" stance (approval before booking) is likely to fit Hannah's trust concerns best. This is a **recommendation only**. The decision is Hannah's (D1). |

---

# Stage 02: Dispatch SOP

**Source inspected in this stage:** `docs/dispatch-sop.md` ("Dispatch SOP: road freight bookings (rev. 4, 2026)"). It has seven numbered rules, cited below as **SOP §1–§7**.

**Note on Stage 01 items:** this stage partly answers Q1 ("one standard truck"), Q2 ("hazardous") and Q6 ("duplicate"). The details are in sections 9 to 12. The Stage 01 entries are left unchanged until they are reviewed.

## 8. Dispatch SOP and operational rules
*Status: Draft (pending review). Added in Stage 02.*

The SOP's own wording (abridged), one row per rule:

| SOP | Trigger | Required action | Outcome | Who |
|---|---|---|---|---|
| §1 | Every email: match the customer to an account in `accounts.csv` | Book only if status is `active`. If `credit_hold` or `inactive`: "do not book" | **Escalate** | Pieter Vermeer (`u_204`) |
| §2 | Every booking | Must have: account, pickup address, pickup date, delivery address, delivery date, cargo description, pallet count, gross weight (kg) | Defines when a booking is complete | n/a |
| §3 | Any required detail "missing or unclear" | "do not guess and do not book" | **Flag** for a dispatcher to **ask the customer** "the specific questions needed" | A dispatcher (not necessarily Pieter) |
| §4 | Gross weight > 24,000 kg | "cannot be booked as a single standard truck" | **Escalate** | Pieter Vermeer (`u_204`) |
| §5 | The shipment *mentions* dangerous goods, ADR, a UN hazard code or lithium batteries | "must not be booked automatically" | **Escalate** | Pieter Vermeer (`u_204`) |
| §6 | Before creating any booking | Check existing bookings "so we do not book the same truck twice" | **Stop** if it is a duplicate (the outcome is implied, see §12 S6) | Not stated |
| §7 | Every booking created | Put driver notes, handling requirements and any customer PO number in the booking's `notes` field | **Proceed**, with complete notes | n/a |

**The SOP has three distinct outcomes, and they must stay separate:**
1. **Proceed / book**: only when every rule passes.
2. **Ask the customer (via a dispatcher)**: §3, for missing or unclear information.
3. **Escalate to Pieter (`u_204`)**: §1 (account not active), §4 (overweight), §5 (dangerous goods).

The SOP itself does not say "auto-book clean bookings". §5 says "must not be booked *automatically*", which suggests some automatic booking is expected elsewhere. Hannah's decision on this (D1) is still open.

## 9. Booking eligibility and escalation rules
*Status: Draft (pending review). Added in Stage 02.*

### 9.1 Account eligibility (SOP §1)

| Account status | Book? | Outcome | Evidence |
|---|---|---|---|
| `active` | Yes, if all other rules pass | Proceed | §1 "Only book for accounts with status `active`" |
| `credit_hold` | No | Escalate to Pieter (`u_204`) | §1 |
| `inactive` | No | Escalate to Pieter (`u_204`) | §1 |
| Any other status, or **no matching account** | **SOP is silent** | Unclear (see S1, S2) | n/a |

### 9.2 Escalation triggers (always to Pieter Vermeer, `u_204`)

| Trigger | Threshold / wording | Evidence |
|---|---|---|
| Account not active | Status `credit_hold` or `inactive` | §1 |
| Overweight | Gross weight **heavier than 24,000 kg**. Exactly 24,000 kg is allowed ("up to"). | §4 |
| Dangerous goods | Shipment "mentioning dangerous goods, ADR, a UN hazard code or lithium batteries" | §5 |

**Compared with the kickoff (Stage 01, F5):** the SOP is consistent with it, and also adds `inactive` accounts, gives a number for "one standard truck" (24,000 kg gross) and names specific hazard triggers.

## 10. Required booking information and validation
*Status: Draft (pending review). Added in Stage 02.*
̌
### 10.1 Required fields (SOP §2)

| Field | Explicit constraint in the SOP | Evidence |
|---|---|---|
| Customer account | Must match an account (and be `active`, per §1) | §1, §2 |
| Pickup address | None stated | §2 |
| Pickup date | Format `YYYY-MM-DD` | §2 |
| Delivery address | None stated | §2 |
| Delivery date | Format `YYYY-MM-DD`, **on or after the pickup date** | §2 |
| Cargo description | None stated | §2 |
| Pallet count | None stated (no maximum given) | §2 |
| Gross weight | In **kilograms**. ≤ 24,000 kg for a single standard truck. | §2, §4 |

### 10.2 Missing / unclear / contradictory information (SOP §3)

| Situation | What the SOP says | Outcome |
|---|---|---|
| A required field is **missing** | "do not guess and do not book" | Flag so a dispatcher asks the customer specific questions |
| A required field is **unclear** | Same as above | Same as above |
| Information is **contradictory** (e.g. two different dates) | **Not named explicitly.** Reading it as "unclear" is our interpretation. | Draft interpretation: treat as unclear, so flag and ask the customer |
| Delivery date **before** the pickup date | It breaks §2, but the SOP does not say which outcome applies | Draft interpretation: treat as unclear (§3) |
| Weight given in other units (tonnes, lbs) | §2 requires kg. Converting is not covered. | Open question (S4) |

**Interpretation flagged:** §3 says *flag* for a dispatcher, not *escalate to Pieter*. So missing information goes to the general dispatch desk, not to the senior dispatcher. Draft, pending review.

## 11. Duplicate prevention and booking notes
*Status: Draft (pending review). Added in Stage 02.*

### 11.1 Duplicate prevention (SOP §6)
- **Confirmed:** "Before creating a booking, check existing bookings so we do not book the same truck twice."
- **Not defined:** which fields make two bookings "the same truck" (customer? route? dates? PO number?). See S6.
- **Not defined:** what to do when a duplicate is found (stop silently, flag, or tell the customer). See S6.
- **Related (Stage 01, F6/F7):** RouteGrid has no idempotency key, and a 503 may hide a saved booking. The SOP check covers bookings that were already there. It does not cover duplicates created by our own retries. Handling that belongs to the API stage.

### 11.2 Booking notes (SOP §7)
Must go into the booking's `notes` field when present:
- Driver notes
- Handling requirements
- Customer PO number ("any", so it is optional, but must be included when given)

**Not defined:** the format or order of the notes, any length limit, or what counts as a "handling requirement". The README glossary gives tail lift and tarpaulin trailer as examples. Treating those as handling requirements is our interpretation.

## 12. SOP ambiguities and open questions
*Status: Draft (pending review). Added in Stage 02.*

| # | Ambiguity / gap | SOP reference | Who should answer |
|---|---|---|---|
| S1 | **No matching account** (an unknown sender or new customer): ask the customer, escalate to Pieter, or something else? §1 covers only `credit_hold` and `inactive`. | §1 | Hannah / Pieter |
| S2 | **How to match** an email to an account: by sender email, domain or company name? What if the match is uncertain? | §1 | Hannah / Tom |
| S3 | **Several triggers in one email** (e.g. dangerous goods *and* missing info): which outcome wins? Escalate to Pieter, or ask the customer first? The SOP sets no order. | §1, §3, §4, §5 | Hannah / Pieter |
| S4 | **Weight in other units** (tonnes, lbs) or **net instead of gross**: convert, or treat as "unclear"? | §2, §4 | Pieter |
| S5 | **"Mentioning" dangerous goods**: does a *negative* mention ("no dangerous goods", "non-ADR") trigger escalation? Does a mention only in an attachment count? Does "batteries" without "lithium" count? | §5 | Pieter |
| S6 | **Duplicate definition and outcome**: which fields define "the same truck", and does a suspected duplicate go to Pieter, to a dispatcher, or get stopped? | §6 | Hannah / Pieter |
| S7 | **Dates in the past**, or pickup dates too soon to dispatch (e.g. same day): allowed? There is no lead-time rule. | §2 | Hannah |
| S8 | **Contradictory details** in one email (or a correction in a later email): is that "unclear" under §3? Which email wins? | §3 | Hannah |
| S9 | **One email with several shipments**: one booking each, and does each pass or fail on its own? | n/a | Hannah |
| S10 | **Pallet limits**: does a standard truck have a pallet maximum? The SOP defines it only by weight. | §4 | Pieter |
| S11 | **Service area**: the SOP has no country or route restriction (see conflict C1). | n/a | Hannah |
| S12 | **Escalation mechanics**: does "escalate to `u_204`" mean assigning the job in RouteGrid, or something else? (May be answered by the API doc.) | §1, §4, §5 | Tom |
| S13 | **A large load that could be split** across trucks: is splitting allowed, and who decides? (Escalate to Pieter per §4; any decision is his.) | §4 | Pieter |

### Possible conflicts with Stage 01 (not resolved)

| # | Conflict / tension | Detail |
|---|---|---|
| C1 | **Countries** | The brief lists NL, DE, BE, FR, SE (A1). The SOP has no country rule, so it doesn't say whether a request outside those countries is in scope. |
| C2 | **Who handles exceptions** | The kickoff (F5) routes only hazardous, overweight and credit-hold cases to Pieter. The SOP adds `inactive` → Pieter, and routes missing or unclear info to *a dispatcher* rather than Pieter. They don't contradict each other, but they are two separate queues. |
| C3 | **The meaning of "hazardous"** | The kickoff says "anything hazardous". The SOP is narrower and more literal: dangerous goods, ADR, a UN code or lithium batteries. Other hazards (e.g. fragile or high-value goods) are not covered. |
| C4 | **Auto-booking (D1)** | §5's word "automatically" implies some automatic booking. The kickoff says this is undecided. The SOP doesn't settle D1. |
| C5 | **Duplicates** | The kickoff's duplicate risk includes RouteGrid retries (F6/F7). SOP §6 covers only existing bookings. Both need handling. |
