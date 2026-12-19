# Decision log

> Decisions taken while building, and the **interim defaults** used where a stakeholder decision is still open. Interim defaults are configuration, not decisions. Open decisions: `../requirements/open-decisions.md`. Architecture decisions: `../architecture/architecture-decisions.md`.

## Interim implementation defaults (awaiting stakeholders)
| Open decision | Owner | Interim default | Setting | Why this default |
|---|---|---|---|---|
| OD-01 Approval-first vs straight-through | Hannah | Approval-first | `APPROVAL_MODE=approval` | Safest pilot: a person sees every booking before it is sent |
| OD-02 How Pieter acts on escalations | Hannah | Pieter can release on screen; it then needs dispatcher approval | `PIETER_CAN_RELEASE=true` | Keeps two people on every escalated booking |
| OD-04 Can a 429 have saved a booking? | Tom | Assume it might: check before re-posting | (code) | Costs one GET; prevents a duplicate truck |
| OD-07 Weight without the word "gross" | Pieter | Accept with a visible warning | `GROSS_WEIGHT_POLICY=lenient_with_warning` | Most emails don't say "gross"; strict mode is available |
| OD-09 Negated DG mentions ("non-hazardous") | Pieter | Escalate | `DG_NEGATIVE_MENTIONS=escalate` | Over-escalating is safer than missing hazardous cargo |
| OD-11 Weekend or past dates | Hannah / Pieter | Warning only (`DATE-NOTE`) | (code) | No SOP rule; shown to the dispatcher |
| OD-12 PO carried over from an earlier message | Hannah | Used, but flagged for confirmation | (code) | SOP §7 needs the PO; the thread risk needs a person |
| OD-15 Attachment values always checked? | Hannah | Yes, until confirmed | (code) | Vision extraction risk; one click to confirm |
| AD-12 Our request reference in RouteGrid notes | Tom | Off | `NOTES_REQUEST_REF=false` | Not in the SOP; would change customer-visible notes |
| AD-14 Reference data freshness | Tom | 2026-12-14 export plus a live pre-submit GET | `BATCH_DATE` | Shown in the UI header |

## Build decisions
| # | Date | Decision | Reason | Alternatives rejected |
|---|---|---|---|---|
| B-01 | 2026-12-19 | TypeScript monorepo (API + shared + web) | One contract shared by the LLM schema, API and UI | Python backend + separate frontend |
| B-02 | 2026-12-19 | One LLM agent; everything else deterministic | Auditable SOP decisions; architecture §7 | Multi-agent design |
| B-03 | 2026-12-19 | Forced tool call + zod + verbatim-evidence grounding | Structured, verifiable extraction | Free-text JSON parsing |
| B-04 | 2026-12-19 | `node:sqlite` with an append-only events table and a unique-index ledger | No server; database-enforced duplicate guard | Postgres; in-memory store |
| B-05 | 2026-12-19 | Write-ahead ledger + pre-snapshot + reconciliation; never a blind re-POST | RouteGrid has no idempotency key | Retry with back-off |
| B-06 | 2026-12-19 | Scriptable fake RouteGrid as the default; live adapter off in tests | Reproducible failure testing | Mock per test |
| B-07 | 2026-12-19 | Hand-authored fixtures until a key is available, marked in `meta.mode` | No key in the session; tests must run offline | Skipping e2e tests |
| B-08 | 2026-12-19 | Vite 8 for the web app, aligned with vitest 5's Vite | Two Vite versions broke the React plugin in dev | Pinning vitest to Vite 7 |
| B-09 | 2026-12-19 | Phase 0 docs first merged into one roadmap, later split into `bram_frieght_agent/docs/{engineering,architecture}/`; full docs tree added under `docs/` | Time; the user later asked for the full tree | — |
| B-10 | 2026-12-20 | Communication Centre mail is outbox-only (`MAIL_TRANSPORT=outbox`): replies are stored and audited, never delivered. **Interim default**, not a stakeholder decision | No email transport or credentials exist; SOP §3: a dispatcher sends, no auto-reply | SMTP or Microsoft Graph sending (needs Tom and Hannah) |
| B-11 | 2026-12-20 | AI reply drafting is built but off (`AI_DRAFTING=off`); suggested replies built from the booking checks are always on. **Interim default** | It is a second LLM use that sends customer email text to Anthropic, so it needs explicit approval | On by default |
| B-12 | 2026-12-20 | Operations Monitor computed on request from `events` and `llm_usage`; no target lines | No stored aggregates to keep in sync; targets are open (OD-19) | Pre-aggregated metrics tables |
| B-13 | 2026-12-20 | `llm_usage.origin` tags `pipeline`, `eval`, `record` and `portal` calls | Eval and recording calls were mixed into the operational charts | Separate usage tables |
