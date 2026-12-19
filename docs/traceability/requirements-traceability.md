# Requirements traceability

> Requirement → design → code → test. Requirements: `../requirements/`. Design: `../architecture/`. Code paths are relative to `bram_frieght_agent/apps/api/src/` unless noted. Status: ✅ implemented · 🟡 partly · ⏸ deferred.

## Functional requirements
| Req | Summary | Code | Test | Status |
|---|---|---|---|---|
| FR-001 | Every inbox email gets a visible outcome | `orchestrator/orchestrator.ts` `runBatch` | e2e | ✅ |
| FR-002 | LLM extraction | `ai/shipment-reader/reader.ts` | e2e (recorded) | 🟡 live path not run |
| FR-003 | Attachments read and attributed | `reader.readAttachment`, `services/reconciler.ts` (source file/page) | e2e email 09 | ✅ |
| FR-004 | Non-booking classification | reader + `evaluate` → NOT_A_BOOKING | e2e email 05 | ✅ |
| FR-005 | Latest thread instruction; carried-over values flagged | prompt `email-v1`, `from_earlier_message` → `carried_over_value` | e2e email 03 | ✅ |
| FR-006 | Multi-truck email → separate requests | `readEmail` splits `requests[]` | e2e email 02 | ✅ |
| FR-007 | Normalised dates/kg next to the original wording | `services/normalize.ts`, `rawText` in candidates | normalize tests | ✅ |
| FR-010–013 | Account matching with confidence and evidence; never by name alone | `services/accountMatcher.ts` | e2e, rules | ✅ |
| FR-014/015 | Only active accounts; others → Pieter | `rulesEngine.ts` SOP-1 | rules, e2e email 07 | ✅ |
| FR-020–024 | Required fields, date order, no guessing, questions | `rulesEngine.ts` SOP-2, `notesBuilder.draftQuestions` | rules, e2e email 04 | ✅ |
| FR-030 | > 24,000 kg → Pieter | `rulesEngine.ts` SOP-4 | rules boundary | ✅ |
| FR-031/034 | DG/ADR/UN/lithium → Pieter, body + attachments | `scanDangerousGoods` + LLM hazard mentions | rules, e2e email 06 | ✅ |
| FR-032 | All failing reasons recorded | `evaluateRules` collects all | rules, e2e | ✅ |
| FR-033 | Urgency never overrides | urgency shown only | e2e email 07 | ✅ |
| FR-040–044 | Duplicate check: exact / possible / not-a-duplicate | `services/duplicateService.ts` | duplicate tests, e2e email 08 | ✅ |
| FR-045 | Never submit the same request twice | email checksum + ledger unique index | e2e re-run | ✅ |
| FR-050–052 | Notes with driver notes, handling, PO; provenance shown | `notesBuilder.buildNotes`, field source badges | e2e | ✅ |
| FR-060 | Full detail view | `apps/web/src/App.tsx` `Detail` | manual | ✅ |
| FR-061 | Correct, then re-check | action `correct` | e2e | ✅ |
| FR-062–065 | Approve / reject / request info / escalate | `Orchestrator.act` | e2e, stateMachine | ✅ |
| FR-066 | Escalations never auto-submitted | state machine (no ESCALATED → READY), `pieterRelease` → approval | stateMachine, e2e | ✅ |
| FR-067 | Both submission modes possible | `APPROVAL_MODE` | — | 🟡 straight-through untested |
| FR-070/076 | Contract client, swappable | `integrations/routegrid/routeGrid.ts` interface; fake + HTTP | routegrid | ✅ |
| FR-071 | Confirmed only with an ID | worker 201 handling | routegrid | ✅ |
| FR-072 | 429 handling | worker: Retry-After + GET check | routegrid | ✅ |
| FR-073 | 503/timeout → uncertain, no blind resubmit | worker `reconcile` | routegrid | ✅ |
| FR-074 | 400 → failed with reason | worker | routegrid | ✅ |
| FR-075 | Rate limited | `RateLimiter` (18/min) | — | 🟡 no dedicated test |
| FR-080–082 | Audit trail, next step and owner, actions with person and time | `events` table, `nextStep`/`owner`, `human.*` events | e2e | ✅ |

## Non-functional requirements
| Req | How it is met | Status |
|---|---|---|
| NFR-001 Truthful status | Only 201+ID or reconciliation sets CONFIRMED; uncertain states are separate | ✅ |
| NFR-002 Transparency | Checks, evidence, sources and timeline on screen | ✅ |
| NFR-003 Duplicate safety | Ledger + pre-snapshot + reconciliation | ✅ |
| NFR-004 Safe by default | Outcome priority; conflicts and unclear values stop the flow | ✅ |
| NFR-005 Plain language | `STATE_LABELS`, `REVIEW_REASON_LABELS`, plain `nextStep` | ✅ |
| NFR-006 Resilience | Worker + crash recovery | ✅ |
| NFR-007 Runs locally | Node + `node:sqlite` | ✅ |
| NFR-008 Keys in `.env` | `.gitignore`, `.env.example` | ✅ |
| NFR-009 Contract-faithful | `httpRouteGrid.ts` | 🟡 not run against a sandbox |
| NFR-010 Audit kept | append-only `events` | 🟡 retention open (OD-23) |
| NFR-011 Fits the morning window | concurrency 3 for reads; sequential decisions | 🟡 not measured |
| NFR-012 LLM output untrusted | zod + grounding + deterministic rules + human approval | ✅ |

## Business rules
BR-001–BR-016 map onto the FRs above. SOP-1 to SOP-7 check IDs appear in the UI checklist; see `../requirements/business-rules.md`.
