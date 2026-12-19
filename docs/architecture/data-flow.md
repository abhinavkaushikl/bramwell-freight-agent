# Data flow

> How email, attachments and reference data move through the system.
>
> Source of truth: `../../Agent_architecture.md` – this file collects the relevant sections so each topic can be read on its own. If they differ, the source document wins.

### 4. Data and email scenario understanding

#### 4.1 Accounts (schema only)
| Field | Intended meaning | How R1 uses it |
|---|---|---|
| `account_id` | RouteGrid account identifier | Goes into the POST `account_id`. The key for `GET /bookings`. |
| `company_name` | Legal or customer entity name | Evidence only, compared with the signature entity. **Never enough on its own** (BR-013). |
| `city` | Account location | Supporting evidence against the pickup or signature location |
| `country` | Account country | Supporting evidence. **Not** used to judge service area (OD-16). |
| `status` | Eligibility: `active` / `credit_hold` / `inactive` (S7 §1) | The SOP §1 gate |
| `contact_email` | Registered address | **The main matching signal.** An exact match is strong. A domain-only match is weaker. |

**Design consequences [Design]:**
- There is **one** contact email per account, so a valid sender who isn't that contact (e.g. a different mailbox at the same company) can only match on the domain. That's Medium confidence, needing a dispatcher's confirmation (OD-17).
- Related entities can share a domain or brand (PRD R-03). So a domain match that fits more than one account is **ambiguous**, and the request isn't booked.
- Actual match results for real customers need **checking against the real records** and are outside this document. The expected results for the Monday inbox are already in PRD AC-001 to AC-010.
- **Freshness:** `accounts.csv` is an export. A status can change after the export (e.g. a new credit hold), so R1 must show the export date on screen. A live lookup is AD-14 (Tom).

#### 4.2 Existing bookings (structure inspected, values omitted)
```
booking_id, account_id, company_name, status,
pickup   { address, date, time_window },
delivery { address, date },
cargo    { description, pallets, weight_kg },
notes
```
- **Fields for duplicate checks:** `account_id`, `pickup.date`, `pickup.address`, `delivery.address`, `delivery.date`, `cargo.pallets`, `cargo.weight_kg` (strong). `cargo.description` and `pickup.time_window` are supporting. `notes` is weak.
- **Missing for reliable duplicate checks:**
  - no customer PO or reference field
  - no time a booking was created or who created it
  - no link back to the email it came from
  - the addresses are free text (e.g. abbreviations such as "Str." vs "Strasse")
- **How to compare [Design]:**
  - normalise addresses (case, spaces, common abbreviations, country codes that are optional)
  - compare dates exactly, and pallets and weight exactly
  - then classify (§9.6)
- **Limitation:** it's a **snapshot** of 2 confirmed records taken Monday morning. Bookings made after the export, including our own, aren't in it. So R1 also checks **its own submission ledger**. With live RouteGrid, `GET /bookings` replaces the snapshot.

#### 4.3 The nine emails: scenario matrix
*Expected outcomes match PRD AC-001 to AC-009. Account matches marked "data-level" depend on real records (see §4.1).*

| Email | Customer (placeholder) / account evidence | Extracted fields (key) | Missing / ambiguous | SOP checks | Duplicate risk | Recommended outcome | Reason · confidence |
|---|---|---|---|---|---|---|---|
| 01 | A. The sender is expected to equal the account contact, and the signature entity matches (data-level, AC-001). | Pickup 2026-12-16 08:00–12:00, Rotterdam NL → delivery 2026-12-17, Grosswallstadt DE. Mineral water, 12 pallets, **8,400 kg gross**. Driver note: tail lift at delivery. | None | All pass | None (differs from EB-2 in dates and route) | **Continue → awaiting approval** | Complete and clean · High |
| 02 | A (same evidence as 01) | **Two requests.** Both pick up 2026-12-17 in Rotterdam. (a) → Frankfurt DE 2026-12-18, 14 pallets, 9,800 kg. (b) → Brussels BE 2026-12-18, 10 pallets, 7,000 kg. | No time window (OD-21). Weight not labelled "gross" (OD-07). | Pass, subject to OD-07 | The two are *separate trucks* and not duplicates of each other (FR-044) | **Continue as 2 requests → awaiting approval** | Explicit two trucks · High on extraction. Policy question on "gross". |
| 03 | B. The sender is expected to equal the account contact. A **related entity with a different status** exists (PRD R-03, OD-14), so the evidence must be shown (data-level, AC-010). | A thread with **3 versions**. Final: pickup 2026-12-18 07:00–11:00, Antwerp BE → delivery **2026-12-19 (Saturday)**, Lille FR. Resin pellets, 16 pallets, 12,400 kg. Driver note: the gate PIN will be texted. PO only in the *oldest* quoted message. | PO carry-over (OD-12). Saturday delivery (OD-11). | Pass, if the final version is used | Inside the thread: 3 versions, book **one** | **Dispatcher review** (confirm PO, Saturday) | The thread must not leak old dates or Lyon · Medium |
| 04 | C. The sender is expected to equal the account contact (data-level, AC-004). | Pickup 2026-12-16, Malmö SE. 6 pallets of flat-pack kitchens, "2,100 kg total". | **Delivery address and date missing.** "Total" isn't "gross". | §2/§3 fail | None (differs from EB-1) | **Ask for information** | Questions: delivery street and postcode, delivery date and window, confirm gross weight, site requirements · High |
| 05 | B's accounts receivable mailbox. **Not** the account contact, domain only. | Payment reminder for an invoice. Mentions *past* transports. | — | n/a | n/a | **Not a booking → route to a person / finance** | No booking intent. A customer asking Bramwell to pay looks odd (OD-13) · High |
| 06 | D. The sender is expected to equal the account contact (data-level). | Pickup 2026-12-17 from 06:00, Dortmund DE → delivery 2026-12-18, Stuttgart DE. **Lithium-ion, UN 3481**, 24 pallets, **25.4 t gross** = 25,400 kg. The bay closes 15:00. | Weight in tonnes (OD-08) | **§5 fail, §4 fail** | n/a | **Escalate to Pieter** (both reasons) | Two hard triggers · High |
| 07 | E. The sender is expected to equal the account contact. The account status is **ineligible** per PRD AC-007 (data-level). | Pickup 2026-12-15 ("tomorrow") 07:00–10:00, Bremen DE → delivery 2026-12-16, Hanover DE. Tiles, 18 pallets, 16,200 kg. "URGENT". | — | **§1 fail** | n/a | **Escalate to Pieter** (show the urgency) | Urgency doesn't override §1 · High |
| 08 | A | Pickup "15 Dec 2026" 08:00–12:00, Rotterdam → delivery "16 Dec 2026", Düsseldorf ("Gewerbestr." abbreviation). Sparkling water, 15 pallets, 10,500 kg. "Re-sending". | Non-ISO dates (normalise). No country codes. | Pass | **Exact match with EB-2** (after normalising the address) | **Already booked → show the existing ID** | Every field matches · High |
| 09 | F. The sender is expected to equal the account contact. The **slip names the same shipper** (data-level). | Pickup 2026-12-17 08:00–12:00, Cologne DE → delivery 2026-12-18, Strasbourg FR. **The body has no cargo, pallets or weight.** From the slip: cardboard cartons, 11 EUR pallets, **gross 4,620 kg** (tare 275 / net 4,345), "Keep dry: tarpaulin trailer required", dispatch reference. | Values only from the image (OD-15). Is the dispatch reference a PO? (OD-12) | Pass (no §5 keywords, "non-hazardous") | None | **Dispatcher review** (check the attachment values) | Vision-sourced fields · Medium–High |

**Email-specific facts vs general rules:** the table above is the evidence. The general rules taken from it are already PRD requirements: thread handling FR-005, multi-request FR-006, non-booking FR-004, attachments FR-003, urgency FR-033, duplicates FR-041/042. Nine emails aren't enough to estimate model accuracy (§12).

#### 4.4 Image evidence: `slip-4821.png` (inspected with vision)
| Aspect | Finding |
|---|---|
| Document type | "Warehouse loading slip / scale ticket" from the shipper's dock |
| Fields shown | Slip number. Weighing timestamp (2026-12-14 08:42). Shipper name and address. Dispatch reference. Destination (city and country only, no street). Cargo description with "(stretch-wrapped, non-hazardous)". Units: 11 EUR pallets. Gross weight 4,620 kg. A scale summary repeating the pallets and gross, plus **tare 275 kg / net 4,345 kg**. A boxed "Handling note for carrier: Keep dry, tarpaulin trailer required". A "Checked by" name and dock (personal data, not copied). Scale ID. |
| Requirement it illustrates | FR-003 (attachment extraction), FR-050/051 (handling note in notes, with source), SOP §2 (*gross* weight, not net) |
| New information vs the text sources | **Yes.** Cargo, pallets, weight and the handling note exist *only* here. |
| Cross-checks with email 09 | Shipper and address match the email's sender company and pickup address. Destination city and country match the email's delivery. No conflicts. |
| Ambiguities | Is the "dispatch reference" a customer PO (OD-12)? Is "non-hazardous" a negative DG mention (OD-09)? Three weights appear, and only **gross** may be used. No pickup or delivery date is on the slip, and none may be inferred from it. |
| Conflict with written docs | None |

**Project images vs runtime attachments:** `slip-4821.png` is *project evidence* and also the *runtime attachment* of email 09. In production, customers will send other slips, tickets, packing lists and PDFs. These go through the runtime pipeline (§6.4), never through manual reading.

---

#### D-3. Multi-email batch orchestration
```mermaid
flowchart LR
    R0[Register batch, store originals + checksums] --> A1
    subgraph PA["Phase A: read, concurrent"]
        A1[Email 1 read] 
        A2[Email 2 read]
        A3[Email n read + attachments]
    end
    PA --> B0{Barrier: all read}
    B0 --> PB["Phase B: decide, sequential<br/>match, rules, duplicates incl. in-batch, route"]
    PB --> H{Human states?}
    H -->|yes| WAIT[Wait for dispatcher / Pieter]
    WAIT -->|action| PB
    H -->|ready| PC["Phase C: single submission worker<br/>rate-limited, ledger-first"]
    PC --> OUT[Final states + batch summary]
```

#### D-10. Email + image/PDF extraction with Claude vision, then reconciliation
```mermaid
flowchart TD
    EM[Email file] --> P1[Parse headers, body, Attachment references]
    P1 --> BODY[Body text]
    P1 --> ATT[Attachments]
    ATT --> TY{"File type by content"}
    TY -->|"PNG / JPEG / WebP"| IMG["Image block, resized if over limits"]
    TY -->|PDF| PDF["Document block, pages referenced by number"]
    TY -->|"Other / encrypted / missing"| FLAG[Flag for human, no extraction]
    BODY --> C1["Claude text call<br/>classify, split, fields + evidence"]
    IMG --> C2["Claude vision call<br/>doc type, transcript, fields + page"]
    PDF --> C2
    C1 --> V[Schema + grounding checks]
    C2 --> V
    V --> RCN{"Compare each field<br/>email vs each attachment"}
    RCN -->|agree| OK[Field with both sources]
    RCN -->|one source| SG[Field with that source, vision = Check badge]
    RCN -->|disagree| CON[CONFLICT: keep all values, choose none]
    RCN -->|absent| MS[Missing]
    OK --> SV[Consolidated shipment view]
    SG --> SV
    CON --> SV
    MS --> SV
    SV --> RULES[Account match, SOP rules, duplicates]
```

#### D-12. Dashboard navigation and information flow
```mermaid
flowchart LR
    V1[V1 Morning overview] --> V2[V2 Queue]
    V2 --> V3[V3 Request detail]
    V3 -->|Approve| Q[Submission queue]
    V3 -->|"Correct / resolve"| RE[Re-check] --> V3
    V3 -->|Request info| CQ[Copy questions to customer]
    V3 -->|Escalate| V4[V4 Pieter queue]
    V4 -->|"Release / decline"| V3
    Q --> RS{RouteGrid result}
    RS -->|Confirmed| V2
    RS -->|Rejected| V3
    RS -->|Uncertain| V5[V5 Uncertain outcomes]
    V5 -->|"Confirmed by check / manual ID"| V2
    V5 -->|Approve resubmit| Q
    V3 --> V6[V6 Activity / audit]
    V1 --> V7[V7 Metrics - Hannah]
```

---
