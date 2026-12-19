# Repository assessment

> Split from the original combined roadmap. Full project docs: `../../../docs/`.

## Findings
- No application code existed, and there were no engineering standards documents (`docs/engineering/*`, `CONTRIBUTING.md`). The standards used here are those in the implementation brief: strict TypeScript, no secrets in code, `.env.example`, tests next to each behaviour.
- Node 24 was available, so the build uses npm workspaces and the built-in `node:sqlite` (no native build and no database server).

## Environment variables
See `../../.env.example` (every variable is documented there).

## Commands
`npm install`, `npm test`, `npm run typecheck`, `npm run dev`, `npm run batch`, `npm run record`.

## Open architecture decisions
See `../../../docs/traceability/decision-log.md`.
