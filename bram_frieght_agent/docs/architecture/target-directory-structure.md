# Target directory structure

> Split from the original combined roadmap. Full project docs: `../../../docs/`.

## 2. Architecture → code mapping
| Architecture element (AA) | Code |
|---|---|
| Email intake, checksums, attachment sniffing (§6) | `apps/api/src/intake/emailIntake.ts` |
| Shipment Reader, the only LLM agent (§5, §7) | `apps/api/src/ai/shipment-reader/{prompts,reader}.ts`: forced tool call, zod-validated, image/document blocks for vision |
| Grounding guardrail (§12) | `apps/api/src/ai/guardrails/grounding.ts` |
| Field provenance and source reconciliation (§7.3) | `apps/api/src/services/reconciler.ts` |
| Account matching with confidence (§8.2) | `apps/api/src/services/accountMatcher.ts` |
| SOP rules engine, which collects all failures (§8.3) | `apps/api/src/services/rulesEngine.ts` |
| Duplicate detection (§8.4) | `apps/api/src/services/duplicateService.ts` |
| Notes and customer questions (§8.5) | `apps/api/src/services/notesBuilder.ts` |
| State machine and role matrix (§10) | `apps/api/src/orchestrator/stateMachine.ts` |
| Orchestrator: batch phases A/B/C and review actions (§8) | `apps/api/src/orchestrator/orchestrator.ts` |
| RouteGrid adapters (§9) | `integrations/routegrid/{routeGrid,fakeRouteGrid,httpRouteGrid}.ts` |
| Safe submission: rate limit, ledger, reconcile, crash recovery (§9.2–9.4) | `integrations/routegrid/submissionWorker.ts` |
| Store: requests, append-only events, ledger (§11, §13) | `apps/api/src/repositories/db.ts` |
| Review API (§14) | `apps/api/src/api/server.ts` |
| Dispatcher screen, views V1–V5 (§14) | `apps/web/src/App.tsx` |
| Evaluation fixtures (§15) | `evals/fixtures/*.json`, `apps/api/test/*` |

## Layout
See the Layout section in `../../README.md`.
