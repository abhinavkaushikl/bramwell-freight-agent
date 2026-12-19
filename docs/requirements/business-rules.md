# Business rules

> SOP rules as validated business rules (BR-xxx) and the decision tree.
>
> Source of truth: `../../bramwell-product-requirements.md` – this file collects the relevant sections so each topic can be read on its own. If they differ, the source document wins.

### 8. Business rules and validation

| ID | Rule | Outcome | Label | Source |
|---|---|---|---|---|
| BR-001 | Only `active` accounts may be booked | Proceed | [C] | SOP §1 |
| BR-002 | `credit_hold` or `inactive` account | Don't book. Escalate to Pieter (`u_204`). | [C] | SOP §1 |
| BR-003 | Required fields: account, pickup address and date, delivery address and date, cargo description, pallet count, gross weight (kg) | Must all be present | [C] | SOP §2 |
| BR-004 | Dates are `YYYY-MM-DD`. Delivery date ≥ pickup date. | Otherwise BR-005 applies | [C] | SOP §2 |
| BR-005 | Any required detail missing or unclear | Don't guess, don't book. Flag for a dispatcher to ask the customer specific questions. | [C] | SOP §3 |
| BR-006 | Gross weight > 24,000 kg (≤ 24,000 kg is allowed) | Don't book. Escalate to Pieter. | [C] | SOP §4 |
| BR-007 | Mentions dangerous goods, ADR, a UN hazard code or lithium batteries | Never book automatically. Escalate to Pieter. | [C] | SOP §5 |
| BR-008 | Check existing bookings before creating one | Don't book the same truck twice | [C] | SOP §6 |
| BR-009 | Notes include driver notes, handling requirements and any customer PO | Required on every booking | [C] | SOP §7 |
| BR-010 | Hazardous, overweight and credit-hold cases are never booked automatically | Go to Pieter | [C] | kickoff (Hannah) |
| BR-011 | `POST /bookings` has no idempotency key, so never resend a booking without proof it wasn't saved | No duplicate trucks | [C] | kickoff (Tom 1) |
| BR-012 | After `503`, check whether the booking exists before any resubmission | Outcome uncertain until checked | [C] (need) | kickoff (Tom 2) |
| BR-013 | Account matching never relies on the company name alone | Ambiguous match means don't book | [D] | discovery §13.2 |
| BR-014 | In a thread, the latest instruction wins | Book one request only | [D] | email-03 |
| BR-015 | One email can contain several separate bookings | Each is checked on its own | [D] | email-02 |
| BR-016 | Non-booking emails create no booking | Route to a person | [D] | email-05 |

**Order of checks when several apply:** the SOP doesn't set one (OD-06). Requirement FR-032 makes sure all the reasons are shown, whatever order is chosen.

#### V-2. Agent decision tree (documented SOP rules)
```mermaid
flowchart TD
    S[Booking request] --> A{"Account matched with evidence?"}
    A -->|No or ambiguous| AU["Account unclear: hold for dispatcher<br/>(OD-05)"]
    A -->|Yes| B{"Status active? §1"}
    B -->|credit_hold or inactive| ESC[STOP and ESCALATE to Pieter u_204]
    B -->|active| C{"Dangerous goods, ADR,<br/>UN code or lithium? §5"}
    C -->|Yes| ESC
    C -->|No| D{"Gross weight over 24,000 kg? §4"}
    D -->|Yes| ESC
    D -->|No| E{"All required fields present and clear,<br/>delivery on or after pickup? §2 §3"}
    E -->|No| ASK[REQUEST MISSING INFO<br/>dispatcher asks customer]
    E -->|Yes| F{"Same as an existing booking? §6"}
    F -->|Exact| STOP[STOP: already booked]
    F -->|Possible| INV[STOP: dispatcher investigates]
    F -->|No| GO["PROCEED: booking with notes §7<br/>(approval mode OD-01)"]
```
*All the reasons are collected even when an earlier check fails (FR-032). The order shown is a draft (OD-06).*
