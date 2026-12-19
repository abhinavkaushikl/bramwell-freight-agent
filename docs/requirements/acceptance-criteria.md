# Acceptance criteria

> Testable criteria AC-001–AC-022. Implementation status per criterion: `../traceability/test-coverage-matrix.md`.
>
> Source of truth: `../../bramwell-product-requirements.md` – this file collects the relevant sections so each topic can be read on its own. If they differ, the source document wins.

### 14. Acceptance criteria

Scenario ACs use the Monday inbox. "No submission" means the RouteGrid client receives no create-booking request for that item.

| ID | Given / When / Then | Verifies |
|---|---|---|
| AC-001 | Email 01 → outcome **Ready**. All §2 fields extracted (pickup 2026-12-16, delivery 2026-12-17, 12 pallets, 8,400 kg). Notes include "tail lift required at delivery". | FR-020, FR-050 |
| AC-002 | Email 02 → **two separate** requests (Frankfurt: 14 pallets, 9,800 kg; Brussels: 10 pallets, 7,000 kg). Neither is marked a duplicate of the other. | FR-006, FR-044 |
| AC-003 | Email 03 → **one** request: pickup 2026-12-18 at Antwerp, delivery 2026-12-19 at Lille. Lyon and the earlier dates aren't used. Notes include the gate-PIN instruction. PO-88412 is shown as carried over from an earlier message, for confirmation. | FR-005, FR-050, FR-052 |
| AC-004 | Email 04 → **Needs customer info**. The missing items listed are the delivery address and delivery date, with drafted questions. No submission. | FR-022, FR-023 |
| AC-005 | Email 05 → **Not a booking**. No submission. The invoice's past transports aren't turned into requests. | FR-004 |
| AC-006 | Email 06 → **Escalated to Pieter (`u_204`)**, showing **both** reasons: lithium-ion / UN 3481, and 25,400 kg > 24,000 kg. No submission. | FR-030, FR-031, FR-032 |
| AC-007 | Email 07 → **Escalated to Pieter**: account RG-ACC-3052 is on credit hold. The urgency is shown. No submission. | FR-015, FR-033 |
| AC-008 | Email 08 → **Already booked as RG-BK-2026-0411**, with the matched fields shown. No submission. | FR-041, FR-042 |
| AC-009 | Email 09 → **Ready**, with cargo "corrugated cardboard cartons", 11 pallets and 4,620 kg gross, all marked as from slip-4821. Notes include "Keep dry: tarpaulin trailer required". Not escalated for dangerous goods. | FR-003, FR-050, FR-051 |
| AC-010 | Account matching: emails 03 and 05 are never matched to RG-ACC-3020 (Holding, credit_hold). Emails 01, 02 and 08 match RG-ACC-3011, not 3012. Each match shows its evidence. | FR-011, FR-012 |
| AC-011 | Weight boundary (test case): 24,000 kg gross passes §4, and 24,001 kg is escalated | FR-030 |
| AC-012 | Date rule (test case): a delivery date before the pickup date is not booked and is flagged as unclear | FR-021, FR-024 |
| AC-013 | Account status (test case): a request from an `inactive` account (e.g. RG-ACC-3012) is escalated to Pieter and not submitted | FR-015 |
| AC-014 | Unknown sender (test case): an email from an address and domain not in `accounts.csv` gets **Account unclear** and isn't submitted, even if it names a known company | FR-011, FR-013 |
| AC-015 | `503` (simulated): the status is **Outcome uncertain**, never Confirmed or Failed. No automatic resubmission. Resubmission is allowed only after it's been checked that no booking exists. | FR-073, NFR-001, NFR-003 |
| AC-016 | `429` (simulated): the status is **Pending**, not Failed or Confirmed. Exactly one booking exists once it succeeds. | FR-072, FR-075 |
| AC-017 | Validation error (simulated): the status is **Failed** with a plain-language reason. No booking ID is shown as confirmed. | FR-074, FR-071 |
| AC-018 | **Confirmed** is shown only together with the RouteGrid booking ID returned by the client | FR-071, NFR-001 |
| AC-019 | Re-run: processing the same inbox twice creates no extra RouteGrid bookings | FR-045, NFR-003 |
| AC-020 | Escalated items (AC-006, AC-007, AC-013) are never submitted in **either** OD-01 mode | FR-066, BR-010 |
| AC-021 | Every email shows its checks (pass, fail, needs clarification, with reasons), its outcome and a next step | FR-060, FR-080, FR-081 |
| AC-022 | If a dispatcher corrects a value, every check runs again, and the action is recorded with the person and time | FR-061, FR-082 |

Overall expected result for the Monday inbox:
- **5 bookings ready** (01, 02 × 2, 03, 09)
- **1 needs customer info** (04)
- **2 escalated** (06, 07)
- **1 already booked** (08)
- **1 not a booking** (05)
