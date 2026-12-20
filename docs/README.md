# Documentation index

Every document in this repository, grouped by what you want to do. Start with the [project README](../README.md) for the overview, diagrams and screenshots.

## Which source wins?

When documents disagree, this order applies. Conflicts are recorded in [`traceability/decision-log.md`](traceability/decision-log.md).

1. [`dispatch-sop.md`](dispatch-sop.md) for business rules
2. [`routegrid-api.md`](routegrid-api.md) for the RouteGrid contract
3. [`kickoff-notes.md`](kickoff-notes.md) for stakeholder intent
4. `../data/accounts.csv` and `../data/existing-bookings.json`, a **snapshot export of 2026-12-14**
5. Everything else: the PRD and the derived documents below interpret the sources above

**Running code and tests beat any document** for what is actually built. Current status: [`../FEATURE.md`](../FEATURE.md).

## Start here

| Document | For |
|---|---|
| [`../README.md`](../README.md) | Problem, product, architecture diagrams, features, screenshots, quick start |
| [`../RUN.md`](../RUN.md) | Install, run, test, evals, failure-path demos, configuration, troubleshooting |
| [`../FEATURE.md`](../FEATURE.md) | Every feature with its verified status |
| [`../bram_frieght_agent/README.md`](../bram_frieght_agent/README.md) | Code layout and safety properties |
| [`operations/runbook.md`](operations/runbook.md) | What a dispatcher does in each situation |

## Client sources (authoritative, do not edit)

| Document | What it is |
|---|---|
| [`kickoff-notes.md`](kickoff-notes.md) | Kickoff meeting with Hannah Lind (Head of Dispatch) and Tom Novak (IT), 11 Dec 2026 |
| [`dispatch-sop.md`](dispatch-sop.md) | Dispatch SOP rev. 4: account status, required fields, weight limit, dangerous goods, duplicates, notes |
| [`routegrid-api.md`](routegrid-api.md) | RouteGrid TMS REST API v1: endpoints, limits and errors (no idempotency key; `429` and `503`) |
| [`../ASSIGNMENT.md`](../ASSIGNMENT.md) | The original assignment brief |

## Product and business

| Document | What it is |
|---|---|
| [`../business-and-product-understanding.md`](../business-and-product-understanding.md) | Business context, problem statement, current workflow, stakeholders, open questions |
| [`../bramwell-product-requirements.md`](../bramwell-product-requirements.md) | PRD: personas, scope, requirements, non-goals |
| [`../bramwell-success-metrics.md`](../bramwell-success-metrics.md) | Success metrics and how they are measured |

## Requirements

| Document | What it is |
|---|---|
| [`requirements/business-requirements.md`](requirements/business-requirements.md) | Business requirements |
| [`requirements/functional-requirements.md`](requirements/functional-requirements.md) | Functional requirements |
| [`requirements/non-functional-requirements.md`](requirements/non-functional-requirements.md) | Non-functional requirements |
| [`requirements/business-rules.md`](requirements/business-rules.md) | SOP rules as implementable rules |
| [`requirements/acceptance-criteria.md`](requirements/acceptance-criteria.md) | Acceptance criteria |
| [`requirements/open-decisions.md`](requirements/open-decisions.md) | Open stakeholder decisions and the interim defaults used until they are made |

## Architecture

| Document | What it is |
|---|---|
| [`../Agent_architecture.md`](../Agent_architecture.md) | Approved architecture and build plan: personas, agent count, orchestration, evals, observability |
| [`architecture/system-architecture.md`](architecture/system-architecture.md) | System architecture |
| [`architecture/agent-workflow.md`](architecture/agent-workflow.md) | Agent workflow |
| [`architecture/component-design.md`](architecture/component-design.md) | Component design |
| [`architecture/data-flow.md`](architecture/data-flow.md) | Data flow |
| [`architecture/sequence-diagrams.md`](architecture/sequence-diagrams.md) | Sequence diagrams |
| [`architecture/architecture-decisions.md`](architecture/architecture-decisions.md) | Architecture decision records |
| [`../bram_frieght_agent/docs/architecture/target-directory-structure.md`](../bram_frieght_agent/docs/architecture/target-directory-structure.md) | Map from the design to the code |

## Engineering

| Document | What it is |
|---|---|
| [`engineering/api-design.md`](engineering/api-design.md) | API design |
| [`engineering/database-design.md`](engineering/database-design.md) | Database design |
| [`engineering/error-handling.md`](engineering/error-handling.md) | Error handling |
| [`engineering/testing-strategy.md`](engineering/testing-strategy.md) | Testing strategy |
| [`engineering/implementation-plan.md`](engineering/implementation-plan.md) | Implementation plan |
| [`../bram_frieght_agent/docs/engineering/implementation-roadmap.md`](../bram_frieght_agent/docs/engineering/implementation-roadmap.md) | Implementation roadmap. **Partly outdated:** §7 lists the metrics dashboard, activity page and authentication as deferred, but they now exist. |
| [`../bram_frieght_agent/docs/engineering/repository-assessment.md`](../bram_frieght_agent/docs/engineering/repository-assessment.md) | Repository assessment |

## Evaluation, operations and traceability

| Document | What it is |
|---|---|
| [`agent-evaluation-framework.md`](agent-evaluation-framework.md) | Agent evaluation and observability: datasets, runner, judging, gaps |
| [`operations/runbook.md`](operations/runbook.md) | Dispatcher runbook, situation by situation |
| [`operations/monitoring.md`](operations/monitoring.md) | Monitoring |
| [`operations/logging.md`](operations/logging.md) | Logging |
| [`operations/deployment.md`](operations/deployment.md) | Deployment |
| [`traceability/requirements-traceability.md`](traceability/requirements-traceability.md) | Requirement → design → code → test |
| [`traceability/test-coverage-matrix.md`](traceability/test-coverage-matrix.md) | Test coverage matrix |
| [`traceability/decision-log.md`](traceability/decision-log.md) | Decision log, including recorded source conflicts |

## Assets

| Folder | What it holds |
|---|---|
| [`assets/banner-dark.svg`](assets/banner-dark.svg) · [`assets/banner-light.svg`](assets/banner-light.svg) | Animated README banner (a truck carries a booking through the pipeline). Pure SVG + CSS; honours reduced motion. Regenerate with `python3 docs/assets/make_banner.py docs/assets` |
| [`assets/screenshots/`](assets/screenshots/) | Real screenshots of the running app (2026-12-20, 1440 × 900, recorded reader, local RouteGrid, scratch database; email addresses blurred) |

## Working documents

| Document | What it is |
|---|---|
| [`../bramwell-agent-architecture-planning-prompt.md`](../bramwell-agent-architecture-planning-prompt.md) | The prompt used to produce `Agent_architecture.md` |
| [`../CLAUDE.md`](../CLAUDE.md) · [`../AGENTS.md`](../AGENTS.md) | Project context and rules for coding agents |
