# Implementation roadmap

> Split from the original combined roadmap. Full project docs: `../../../docs/`.

## 3. Request flow
```mermaid
flowchart LR
  A[Inbox email] --> B[Intake: parse, checksum, sniff attachments]
  B --> C[Shipment Reader – Claude text + vision]
  C -->|schema + grounding| D[Reconciler – provenance, conflicts]
  D --> E[Account matcher]
  E --> F[Rules engine – SOP §1–5]
  F --> G[Duplicate service – snapshot + ledger + batch]
  G --> H{Outcome priority}
  H -->|escalate| P[With Pieter]
  H -->|missing / unclear| Q[Needs customer info]
  H -->|review reasons| R[Dispatcher review]
  H -->|exact duplicate| X[Already booked]
  H -->|clean| S[Awaiting approval]
  S -->|approve| W[Submission worker]
  W --> RG[(RouteGrid)]
```

## 4. Safe submission
```mermaid
stateDiagram-v2
  READY_TO_SUBMIT --> SUBMITTING: GET snapshot, ledger write-ahead
  SUBMITTING --> CONFIRMED: 201
  SUBMITTING --> REJECTED: 400
  SUBMITTING --> SUBMITTING: 429, wait Retry-After, GET check
  SUBMITTING --> OUTCOME_UNCERTAIN: 503 / timeout / crash
  OUTCOME_UNCERTAIN --> CONFIRMED: check finds exactly one new match
  OUTCOME_UNCERTAIN --> UNCERTAIN_NEEDS_DECISION: not found or ambiguous
  UNCERTAIN_NEEDS_DECISION --> READY_TO_SUBMIT: person approves resubmit
  UNCERTAIN_NEEDS_DECISION --> CONFIRMED: person enters booking ID
```

## 5. Interim implementation defaults (not stakeholder decisions)
| Decision | Default | Setting |
|---|---|---|
| OD-01 approval-first vs straight-through | approval-first | `APPROVAL_MODE` |
| OD-02 may Pieter release an escalation | yes; dispatcher approval is still needed | `PIETER_CAN_RELEASE` |
| OD-07 weight not labelled "gross" | accept, with a visible warning | `GROSS_WEIGHT_POLICY` |
| OD-09 negated DG mentions | escalate (conservative) | `DG_NEGATIVE_MENTIONS` |
| AD-12 request reference in RouteGrid notes | off | `NOTES_REQUEST_REF` |
| AD-14 data snapshot | export of 2026-12-14, shown in the UI header | `BATCH_DATE` |
| OD-04 can a 429 have persisted a booking | assumed possible, so the worker checks before re-posting | n/a |

## 6. Status
| Phase | Status |
|---|---|
| Shared types, config, deterministic services | Done, unit tested |
| Shipment Reader: live Claude reader and recorded reader | Done. The live path is typechecked but **not run in this session** (no API key was available). Fixtures are hand-authored and marked as such |
| Fake RouteGrid, rate limiter, ledger, submission worker, crash recovery | Done, tested (201, 400, 429, 503-saved, 503-lost, timeout, GET outage, crash) |
| Orchestrator, store, event log, Express API | Done, end-to-end tested on all 9 emails, including a re-run that books nothing new |
| Dispatcher screen | Done: queue tabs, detail with evidence, actions from the backend |
| HTTP RouteGrid adapter | Written to the contract, never exercised against a real server |

## 7. Deferred and known gaps
- Live evaluation: run `npm run record` with a key, then diff against the hand-authored fixtures. That diff is the first real extraction-accuracy measurement.
- No evaluation variants for PDFs, a conflicting attachment (E-05) or prompt injection (E-06) beyond the unit-level guardrails.
- The metrics dashboard and a separate activity page; the timeline currently lives on each request.
- Real authentication; the UI user and role selector is trusted.
- Sending replies to customers. Questions are drafts only.
- The duplicate check in phase B uses the 2026-12-14 export plus the local ledger. Bookings made in RouteGrid after the export are only caught by the worker's pre-submit GET.
