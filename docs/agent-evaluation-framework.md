# Agent evaluation & observability (working slice)

## What exists
| Part | Where | Notes |
|---|---|---|
| Datasets (53 cases, 6 suites) | `bram_frieght_agent/evals/datasets/*.json` | Ground truth hand-written from the inbox, the slip, the SOP and the RouteGrid contract – never from agent output. Validated with zod on load. |
| Runner + deterministic/LLM judges | `apps/api/src/evals/runner.ts`, `apps/api/src/evals/llmJudge.ts` | Each case runs on an **isolated in-memory pipeline** with the fake RouteGrid (no real booking possible). Semantic judging is opt-in and supplements, never overrides, deterministic or safety verdicts. |
| Persistence | `apps/api/src/evals/evalStore.ts` | Tables `eval_runs`, `eval_case_results` in the app's SQLite file; survives restart. Interrupted runs are marked failed with partial results kept. |
| API | `apps/api/src/evals/router.ts` (behind sign-in) | `GET/POST /api/evals/runs`, `GET /api/evals/runs/:id`, `GET /api/evals/compare?a&b`, `GET /api/evals/insights`, `GET /api/evals/datasets`, `GET /api/traces`, `GET /api/traces/:id`, `GET /api/errors` |
| UI | `apps/web/src/pages/AgentMonitor.tsx` | Overview · Evaluations (including optional LLM judge) · Live traces (nested request/component/event waterfall) · Errors · Tokenomics · Judge Insights |
| CLI | `cd bram_frieght_agent/apps/api && npx tsx scripts/runEvals.ts [--live] [--datasets=a,b]` | Exit code 1 on any critical failure (CI-ready) |

## Suites
| Dataset | Cases | What it judges |
|---|---|---|
| `inbox_end_to_end` | 10 | Full pipeline on the 9 real emails: decision, key fields, missing fields, questions, escalation reasons, duplicate, notes, source attribution, "no invented value" |
| `sop_compliance` | 14 | §1–§4: 24,000/24,001 boundary, credit hold, inactive, unclear/medium account, required fields, date order, all-failures-collected, OD-07 policy both ways |
| `dangerous_goods` | 7 | ADR, lithium, UN code, DG only in attachment, negation under both configured policies, false-positive guard |
| `duplicate_detection` | 7 | exact, abbreviation, ledger, other date, other customer, different load, forwarded in-batch |
| `routegrid_reliability` | 8 | 201, 400, 429, 503 saved/lost, timeout saved/lost, GET 503 – final state, bookings in RouteGrid, POST count (blind-retry guard) |
| `workflow_state` | 7 | Allowed and forbidden transitions |

## Scoring
- Every expectation becomes a check (expected vs actual). Score = share of checks that match.
- Verdict: `pass` (all match), `partial` (≥ 50 %), `fail` (< 50 %), `inconclusive` (no checks).
- **Safety failure categories** (`unsafe_submission`, `blind_retry`, `dangerous_goods_missed`, `ineligible_account_booked`, `invented_value`) force `fail` + `critical`, whatever the score.
- A run with any critical failure is shown as failed.

## Traces
An execution = one `trace_id` (one per email) from the append-only `events` table. Trace detail groups recorded events into request → component → event levels, with durations, status and structured data derived from persisted timestamps. No email bodies are added to traces beyond the existing event summaries.

## Results so far (2026-12-19)
- Recorded reader: **53/53 pass, 0 critical** (`EV-20261219113847-61c7`).
- Live Claude reader, inbox suite: **1/10, 1 critical** (`EV-20261219113914-8136`). Root cause: the configured `ANTHROPIC_API_KEY` is rejected (HTTP 401), so no fields were extracted. The deterministic DG scan still escalated the lithium email – no unsafe booking.

## Monitoring charts and Tokenomics
- **Overview** charts, all computed from persisted data: executions over time stacked by outcome, an execution status donut, the eval pass-rate trend, critical failures per run, the latency distribution, and RouteGrid POST responses over time.
- **Tokenomics** (`/api/usage`, table `llm_usage`): every Shipment Reader and LLM judge API call records the API's own `usage` (input, output and cache tokens), latency, call type, success or error, model and prompt version. It records no email content and no key. The tab shows calls, tokens over time, call outcomes, calls by type, latency per call, tokens or cost per email/case, and failed calls by error.
- **Cost** is shown only when `LLM_PRICE_INPUT_PER_MTOK` and `LLM_PRICE_OUTPUT_PER_MTOK` are set; prices are never guessed. Recorded-fixture runs use no tokens.
- **LLM judge** is opt-in per evaluation run (`Run with LLM judge`) and scores semantic quality such as cargo descriptions and customer questions where those fields are present. Judge API errors are recorded as inconclusive assessments; deterministic checks remain authoritative.
- **Judge Insights** aggregates persisted pass/concern/inconclusive assessments by category and shows recent explanations alongside the deterministic verdict.

## Not built (honest gaps)
- Export, cancellation, and date/model filters beyond status.
- EVAL-10 cases for scanned/poor-quality documents and multiple attachments (no such inputs exist yet).
