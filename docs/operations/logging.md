# Logging

> Two channels: the **audit event log** (in the database, the system of record) and **process logs** (stdout, minimal).

## Audit event log (`events` table, append-only)
Every step writes one event with `ts`, `trace_id` (one per email), `batch_id`, `email_id`, `request_id`, `type`, `actor` and a plain-language `summary`. Structured detail goes in `data`.

| Type | Written by | Example summary |
|---|---|---|
| `batch.register`, `batch.done` | orchestrator | "Processed 9 email(s), skipped 0, 10 request(s)" |
| `intake`, `intake.skip` | orchestrator | "Already processed in B-… (same content) – not processed again" |
| `reader.email`, `reader.attachment`, `reader.error` | orchestrator | "Read slip-4821.png with vision: warehouse loading slip / scale ticket" |
| `attachment.flag` | orchestrator | "Attachment … is missing – flagged for a person" |
| `checks` | orchestrator | "Account high; SOP-1 pass, SOP-2 pass, …; duplicate none" |
| `state` | orchestrator, worker | "PROCESSING → ESCALATED: Pieter Vermeer (u_204) decides…" |
| `routegrid.find`, `routegrid.create`, `reconcile.check` | submission worker | "POST /bookings → 503", "Check #1: 1 new matching booking(s)" |
| `human.<action>` | review API | "Corrected delivery_date: "—" → "2026-12-18"", with the actor's name and role |

The UI shows these per request as the **Timeline**. `GET /api/events` returns the last 500.

## Process logs (stdout)
- Startup line: port, reader mode and RouteGrid mode.
- API errors: the **message only**.

## Never logged
- `ANTHROPIC_API_KEY`, `ROUTEGRID_TOKEN` or any other secret.
- `accounts.csv` rows. Account evidence in events covers only the matched account and why it matched.
- Full email bodies in process logs. They are stored once in `emails`, not repeated in events.
- Raw LLM prompts or responses on stdout. Recorded fixtures stay local in `evals/fixtures/`.

## Retention
Not decided (OD-23). The local database keeps everything until `.data/` is deleted.
