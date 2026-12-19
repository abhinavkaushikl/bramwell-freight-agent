# Test coverage matrix

> Each acceptance criterion (`../requirements/acceptance-criteria.md`) mapped to the test that proves it. Tests live in `bram_frieght_agent/apps/api/test/`. Status: ✅ automated · 🟡 partly automated or covered by a manual check · ❌ not covered.

| AC | Criterion (short) | Test | Status | Note |
|---|---|---|---|---|
| AC-001 | Email 01 → Ready, all fields, tail-lift note | `e2e` "reaches the expected outcome", "explains each outcome" | ✅ | Ready = `AWAITING_APPROVAL` (approval-first) |
| AC-002 | Email 02 → two separate requests, not duplicates | `e2e` | ✅ | |
| AC-003 | Email 03 → latest thread version (Antwerp → Lille, 18/19 Dec) | `e2e` (delivery date 2026-12-19) | ✅ | Goes to review because the PO came from an earlier message (FR-052) |
| AC-004 | Email 04 → Needs info, delivery address and date missing, questions | `e2e` | ✅ | |
| AC-005 | Email 05 → Not a booking | `e2e` | ✅ | |
| AC-006 | Email 06 → Pieter, **both** reasons | `e2e` (`SOP-4`, `SOP-5`) | ✅ | |
| AC-007 | Email 07 → Pieter, credit hold, urgency shown | `e2e` | ✅ | Urgency is in `nextStep` and the Mentions card |
| AC-008 | Email 08 → Already booked with the existing ID | `e2e` (`duplicate.classification = exact`) | ✅ | |
| AC-009 | Email 09 → values from the slip, gross 4,620, "keep dry" in notes | `e2e` (source `slip-4821.png` p.1, gross ≠ net) | ✅ | **Deviation:** lands in review first (OD-15 interim: attachment values need a check); Ready after **confirmFields** (`e2e`) |
| AC-010 | Account matching per sender, never by name alone | `accountMatcher` logic; e2e states | 🟡 | IDs deliberately not asserted (data rule) |
| AC-011 | 24,000 passes / 24,001 escalates | `rules` "SOP §4 weight boundary" | ✅ | |
| AC-012 | Delivery before pickup → unclear | `rules` "SOP §2 required fields and dates" | ✅ | |
| AC-013 | Inactive account → Pieter | `rules` "SOP §1 account status" | ✅ | Synthetic account |
| AC-014 | Unknown sender → account unclear, not submitted | `rules` "unclear account" | 🟡 | Rule-level only; no unknown-sender fixture email |
| AC-015 | 503 → Outcome uncertain, no automatic resubmit | `routegrid` "503 and NOT saved", "503 but saved" | ✅ | |
| AC-016 | 429 → held, exactly one booking | `routegrid` "429 → waits, checks, then exactly one booking" | ✅ | Shown as "Sending…" (SUBMITTING) while waiting |
| AC-017 | 400 → Failed with reason, no ID | `routegrid` "400 → Rejected" | ✅ | |
| AC-018 | Confirmed only with a RouteGrid booking ID | `routegrid` 201 + `e2e` approve (`RG-BK-2026-NNNN`) | ✅ | |
| AC-019 | Re-run creates no extra bookings | `e2e` "re-running the inbox books nothing again" (normal + forced) | ✅ | |
| AC-020 | Escalations never submitted in either mode | `e2e` escalation test; `stateMachine` "forbids unsafe jumps" | 🟡 | Straight-through mode not run end to end |
| AC-021 | Every email shows checks, outcome, next step | `e2e` (checks, nextStep); manual UI check | 🟡 | No UI test |
| AC-022 | Correction re-runs checks and is audited with person and time | `e2e` "correcting the missing details of email 04" | ✅ | |

**Summary:** 17 ✅, 5 🟡, 0 ❌.

## Safety invariants (beyond the ACs)
| Invariant | Test |
|---|---|
| ≤ 1 booking per request under any RouteGrid failure | every case in `routegrid.test.ts` |
| Crash mid-submit is never re-posted | `routegrid` "crash mid-submission" |
| Only Pieter can release an escalation | `stateMachine`, `e2e` |
| Ungrounded LLM values are dropped | `normalize-duplicates` "grounding rejects values not in the source" |
