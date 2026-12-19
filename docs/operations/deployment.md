# Deployment

> Release 1 runs locally on one machine. There is no cloud service and no external database (NFR-007).

## Requirements
- Node.js ≥ 22.5 (built-in `node:sqlite`); tested on Node 24.
- Read access to `data/` (inbox, `accounts.csv`, `existing-bookings.json`).
- Optional: an `ANTHROPIC_API_KEY` for live extraction.

## Install and start
```bash
cd bram_frieght_agent
npm install
cp .env.example .env      # fill in ANTHROPIC_API_KEY; .env is git-ignored
npm test && npm run typecheck
npm run dev               # API :3001, screen :5173
```
For a long-running pilot: `npm run start -w @bf/api` for the API, plus `npm run build -w @bf/web`, serving `apps/web/dist` behind the same origin as `/api`.

## Configuration
Every setting is an environment variable, documented in `bram_frieght_agent/.env.example`. Safety-relevant ones:

| Variable | Default | Note |
|---|---|---|
| `ROUTEGRID_MODE` | `fake` | `http` needs `ROUTEGRID_BASE_URL` and `ROUTEGRID_TOKEN`. Always ignored in tests and evaluations. |
| `APPROVAL_MODE` | `approval` | Interim (OD-01). `straight_through` books clean requests without a click. |
| `READER_MODE` | `live` if a key is set | `recorded` replays `evals/fixtures` |

## Release checklist (going to the RouteGrid sandbox)
1. OD-01, OD-02, OD-07 and OD-09 are decided and the configuration is set to match.
2. `npm test` and `npm run typecheck` pass.
3. Run `npm run record` against the inbox and review the fixture diff.
4. Run one batch with `ROUTEGRID_MODE=http` against the **sandbox**, approving a single request.
5. Back up `.data/bramwell.sqlite`; the ledger in it is the duplicate guard.

## Rollback
Stop the process. Bookings already in RouteGrid stay there; the ledger and events record exactly which ones. Never delete `.data/` while any request is uncertain.
