# Non-functional requirements

> Quality attributes (NFR-xxx), risks, dependencies and constraints.
>
> Source of truth: `../../bramwell-product-requirements.md` – this file collects the relevant sections so each topic can be read on its own. If they differ, the source document wins.

### 11. Non-functional requirements

| ID | Requirement | Label | Source |
|---|---|---|---|
| NFR-001 | **Truthful status:** the product never shows a booking as confirmed unless RouteGrid confirmed it, and never shows an uncertain outcome as success or failure | [C] | kickoff (Hannah) |
| NFR-002 | **Transparency:** every outcome can be explained by the checks shown. There is no hidden decision. | [C] | kickoff (Hannah) |
| NFR-003 | **Duplicate safety:** at most one RouteGrid submission per booking request, unless it's been checked that no booking exists | [C] | kickoff (Tom) |
| NFR-004 | **Safe by default:** when anything is uncertain (extraction, account, rule), stop and involve a person rather than book | [C] | SOP §3 ("do not guess") |
| NFR-005 | **Usable by non-developers:** plain-language reasons, with raw error codes never the only explanation | [C] | kickoff; README |
| NFR-006 | **Resilience:** RouteGrid `503`s and `429`s in the morning window are handled without losing work or creating duplicates | [C] | kickoff (Tom) |
| NFR-007 | Runs locally, with no external database or cloud setup | [C] | ASSIGNMENT.md |
| NFR-008 | LLM API keys are kept in `.env` and never committed | [C] | ASSIGNMENT.md; README |
| NFR-009 | Follows the documented RouteGrid contract, so the real sandbox can be plugged in later | [C] | kickoff (Tom) |
| NFR-010 | The audit record is kept and can be reviewed after the morning run. The retention period is OD-23. | [P] | — |
| NFR-011 | The morning inbox is processed quickly enough to fit the 07:00–09:30 window (no target set, OD-19) | [P] | kickoff (window) |
| NFR-012 | LLM output is treated as untrusted. Rule checks and dispatcher review stand between extraction and booking. | [P] | A5 |

### 12. Risks, dependencies and constraints

#### 12.1 Risks
| ID | Risk | Impact | Mitigation (requirement) |
|---|---|---|---|
| R-01 | A duplicate truck after an uncertain `503` and a blind retry | Wasted truck, cost | FR-073, BR-011/012 |
| R-02 | A false "booked" status | Customer let down, trust lost | FR-071, NFR-001 |
| R-03 | Wrong account from similar names (Kestrel and Veldman pairs) | Booking for a blocked account, or a valid one wrongly blocked | FR-011, BR-013 |
| R-04 | LLM misreads a value (date, weight, address) | Wrong truck | FR-060/061, NFR-012, OD-01 |
| R-05 | Using an out-of-date version from a thread (email 03: Lyon vs Lille) | Wrong destination | FR-005 |
| R-06 | Hazard or weight wording missed (e.g. weight in tonnes, attachments) | Dangerous goods booked automatically | FR-031, FR-034, FR-007 |
| R-07 | Merging or deduplicating legitimate multi-truck requests (email 02) | A truck missing | FR-006, FR-044 |
| R-08 | Booking from non-booking emails (email 05) | A phantom truck | FR-004 |
| R-09 | Strict "gross weight" wording blocks most real emails (SD1) | Low automation, frustration | OD-07 |
| R-10 | Urgency pressure bypassing a credit hold (email 07) | Credit risk | FR-033 |

#### 12.2 Dependencies
| ID | Dependency | Owner |
|---|---|---|
| DEP-01 | **Review of `docs/routegrid-api.md`** (request fields, success response, error responses, limits). Not yet done. | Us, then confirm with Tom |
| DEP-02 | **A way to check, after an uncertain `503`, whether a booking exists** (e.g. a lookup endpoint) | Tom |
| DEP-03 | RouteGrid sandbox access (not available in v1) | Tom |
| DEP-04 | An LLM provider and API key | Us (ASSIGNMENT.md) |
| DEP-05 | Stakeholder answers on the open decisions (§13) | Hannah, Pieter, Tom |

#### 12.3 Constraints [C]
- There is no idempotency key on `POST /bookings`. *(kickoff)*
- `503`s and `429`s happen during the morning sync window. *(kickoff)*
- v1 works only from the exported files: accounts, existing bookings and the API doc. *(kickoff)*
- It runs locally, with no external database or cloud. *(ASSIGNMENT.md)*
