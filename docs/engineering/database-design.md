# Database design

> Local SQLite through Node's built-in `node:sqlite`, with no server and no native build. File: `bram_frieght_agent/.data/bramwell.sqlite` (git-ignored; override with `DB_PATH`). Tests use `:memory:`. Code: `apps/api/src/repositories/db.ts`.

## Tables
| Table | Key | Columns | Purpose |
|---|---|---|---|
| `batches` | `id` | `created_at`, `data` (JSON: reader, batch date, snapshot note) | One row per morning run |
| `emails` | (`batch_id`, `id`) | `checksum` **UNIQUE**, `data` (EmailRecord) | Intake record; the checksum makes re-runs skip emails already processed |
| `requests` | `id` = `<batchId>:<emailId>#<n>` | `batch_id`, `email_id`, `state`, `data` (RequestWork JSON), `updated_at` | Current state of each booking request, with its extraction, corrections and confirmations |
| `events` | autoincrement | `ts`, `trace_id`, `batch_id`, `email_id`, `request_id`, `type`, `actor`, `summary`, `data` | **Append-only** audit trail and trace. Never updated or deleted. |
| `ledger` | autoincrement | `request_id`, `fingerprint`, `state`, `booking_id`, `pre_snapshot`, `body`, timestamps | Write-ahead record of every RouteGrid submission |
| `fake_routegrid` | `id = 1` | `data` | State of the local RouteGrid simulator, so it survives a restart |

## Key constraint: no double booking
```sql
CREATE UNIQUE INDEX ledger_one_active ON ledger(fingerprint)
  WHERE state IN ('submitting','confirmed','uncertain');
```
- The fingerprint is account | pickup date | normalised pickup address | normalised delivery address | delivery date | pallets | gross kg.
- The ledger row is written **before** the POST. If an active row already exists, the insert fails and nothing is sent.
- Ledger states: `submitting` → `confirmed` | `rejected` | `uncertain` → (`confirmed` | `abandoned` after a person approves a resubmit).
- On startup, any row still in `submitting` means the process stopped mid-POST. It is set to `uncertain` and reconciled with GET calls, never re-posted.

```mermaid
erDiagram
  batches ||--o{ emails : contains
  emails ||--o{ requests : "splits into"
  requests ||--o{ events : "audited by"
  requests ||--o{ ledger : "submitted via"
```

## Data handling
- `accounts.csv` and `existing-bookings.json` are read at runtime from `data/` and are **not** copied into the database.
- Email bodies are stored, so the dispatcher can see the original. The database file is local and git-ignored.
- Reset: delete `.data/`.
