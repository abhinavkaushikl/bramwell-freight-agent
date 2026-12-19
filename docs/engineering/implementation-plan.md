# Implementation plan

> The plan the working slice in `bram_frieght_agent/` was built to, and its status. Design: `../architecture/`. Requirements: `../requirements/`.

## 1. Approach
- **Scope:** a working vertical slice of the Release 1 architecture, with one LLM agent (the Shipment Reader) inside a deterministic workflow.
- **Stack:** TypeScript (strict) on Node 24, npm workspaces, Express 5, React 19 + Vite 8, `node:sqlite`, zod 4, vitest 5, `@anthropic-ai/sdk`.
- **Why TypeScript:** one language across the API, the shared types and the dispatcher screen. Shared zod schemas mean the LLM output, the API and the UI all agree on the same contract.

## 2. Phases and status
| Phase | Scope | Status | Evidence |
|---|---|---|---|
| 0 | Repository assessment, roadmap, target structure | Done | `bram_frieght_agent/docs/engineering/implementation-roadmap.md` |
| 1 | Domain contracts: states, fields with provenance, zod schemas | Done | `packages/shared/src/*` |
| 2 | Deterministic services: normalise, reconcile, account match, SOP rules, duplicates, notes and questions, state machine | Done | `apps/api/src/services/*`, `orchestrator/stateMachine.ts`; unit tests |
| 3 | Intake and Shipment Reader (Claude text + vision, forced tool call, grounding) | Done; live path not yet run with a key | `intake/`, `ai/shipment-reader/`, `ai/guardrails/` |
| 4 | RouteGrid: fake, HTTP adapter, rate limiter, ledger, submission worker, crash recovery | Done | `integrations/routegrid/*`; `test/routegrid.test.ts` |
| 5 | Store, event log, orchestrator, review API | Done | `repositories/db.ts`, `orchestrator/orchestrator.ts`, `api/server.ts`; `test/e2e.test.ts` |
| 6 | Dispatcher screen | Done | `apps/web/src/App.tsx` |
| 7 | Docs, run instructions, `.env.example` | Done | `README.md`, `../../RUN.md`, this folder |
| 8 | Live evaluation with recorded Claude output | **Open** | needs `ANTHROPIC_API_KEY`, then `npm run record` |

## 3. Code map
| Concern | File |
|---|---|
| Config and interim defaults | `apps/api/src/config.ts` |
| Email parsing, checksums, attachment type sniffing | `apps/api/src/intake/emailIntake.ts` |
| Prompts (versioned `email-v1`, `attachment-v1`) and tool schemas | `apps/api/src/ai/shipment-reader/prompts.ts` |
| Claude reader and recorded reader | `apps/api/src/ai/shipment-reader/reader.ts` |
| Grounding check | `apps/api/src/ai/guardrails/grounding.ts` |
| Field reconciliation (email vs attachment, corrections) | `apps/api/src/services/reconciler.ts` |
| Account matching | `apps/api/src/services/accountMatcher.ts` |
| SOP rules §1–§5 | `apps/api/src/services/rulesEngine.ts` |
| Duplicates §6 | `apps/api/src/services/duplicateService.ts` |
| Notes §7 and customer questions | `apps/api/src/services/notesBuilder.ts` |
| States, transitions, roles | `apps/api/src/orchestrator/stateMachine.ts` |
| Batch phases A/B/C and review actions | `apps/api/src/orchestrator/orchestrator.ts` |
| RouteGrid client interface, fake, HTTP | `apps/api/src/integrations/routegrid/{routeGrid,fakeRouteGrid,httpRouteGrid}.ts` |
| Safe submission | `apps/api/src/integrations/routegrid/submissionWorker.ts` |
| Persistence | `apps/api/src/repositories/db.ts` |
| HTTP API | `apps/api/src/api/server.ts` |
| Composition root | `apps/api/src/app.ts` |
| Dispatcher screen | `apps/web/src/App.tsx` |

## 4. Next steps
1. Add a key and run `npm run record`. Compare the live fixtures against the hand-authored ones, which gives the first measured extraction accuracy (KPI and GR measures in `../../bramwell-success-metrics.md`).
2. Add evaluation variants: an attachment that conflicts with the email (E-05), prompt injection in the email body (E-06), and a PDF slip.
3. Get the open decisions OD-01, OD-02, OD-07 and OD-09 made, and replace the interim defaults (`../traceability/decision-log.md`).
4. Add real authentication instead of the trusted user and role selector.
5. Run the HTTP adapter against the RouteGrid sandbox.
