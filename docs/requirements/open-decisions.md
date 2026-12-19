# Open decisions

> Stakeholder decisions not yet made (OD-xx). Interim defaults used by the implementation are listed in `../traceability/decision-log.md`.
>
> Source of truth: `../../bramwell-product-requirements.md` – this file collects the relevant sections so each topic can be read on its own. If they differ, the source document wins.

### 13. Open decisions for stakeholders

| ID | Decision | Why it matters | Owner | Discovery ref |
|---|---|---|---|---|
| **OD-01** | **Straight-through booking of clean bookings, or dispatcher approval first?** | The central trade-off between speed and risk. It shapes FR-062/067 and the sequence (V-4). | **Hannah** | D1, A3, C4 |
| **OD-03** | **How do we check whether a booking was saved after a `503`?** | Without this, uncertain outcomes can only be resolved by hand | **Tom** | D2 |
| OD-04 | Does `429` guarantee nothing was saved? | Decides whether retrying is safe | Tom | — |
| OD-02 | How do escalations reach Pieter: on the screen, email, or assignment in RouteGrid (`u_204`)? | Escalation must actually reach him | Hannah (+ Tom for RouteGrid) | D3, S12 |
| OD-05 | Handling of unknown or ambiguous senders and accounts | No SOP rule covers it | Hannah / Pieter | S1, S2 |
| OD-06 | Order of checks when several triggers apply (e.g. escalate vs ask the customer first) | Affects who acts first | Hannah / Pieter | S3 |
| OD-07 | Is a weight given as "X kg" (without "gross") accepted as gross? | Most real emails don't say "gross" | **Pieter** | SD1, Q-D1 |
| OD-08 | Can units be converted (tonnes to kg)? Net vs gross? | §2 requires kg | Pieter | S4, Q-D2 |
| OD-09 | Do negative mentions ("non-hazardous", "non-ADR") or "batteries" without "lithium" trigger §5? Do attachments count? | Avoid missing or over-escalating hazards | Pieter | S5 |
| OD-10 | The duplicate definition, how to handle possible duplicates, and who replies to the customer about one | SOP §6 doesn't define it | Hannah / Pieter | S6, Q-D10 |
| OD-11 | Dates in the past, same-day and weekend (e.g. Sat 2026-12-19 in email 03) | No lead-time rule | Hannah / Pieter | S7, Q-D6 |
| OD-12 | PO carry-over in threads. Is a slip's "dispatch reference" a PO? | SOP §7 notes completeness | Hannah | Q-D5, Q-D8 |
| OD-13 | Routing of non-booking emails. Is email 05 legitimate? | Out of booking scope, possibly suspicious | Hannah / finance | Q-D3, Q-D4 |
| OD-14 | Does a credit hold on a holding company apply to its subsidiaries (Veldman 3020 → 3021)? | Credit risk | Owner to confirm (Hannah / finance) | Q-D7 |
| OD-15 | Must a dispatcher always check values taken from attachments? | Image extraction risk | Hannah | Q-D9 |
| OD-16 | Service area: which countries? (DK and FI appear in the data) | Scope of valid bookings | Hannah | C1, C6, Q-D12 |
| OD-17 | Are senders at a customer domain who aren't the account contact trusted for bookings? | Account matching | Hannah | Q-D14 |
| OD-18 | Who replies to customers (questions, confirmations, references)? | No automatic replies in v1 (NG-3) | Hannah | Q3, Q4 |
| OD-19 | Targets for the success measures SM-1 to SM-7 | No baselines in the sources | Hannah | — |
| OD-20 | Is there a pallet limit per standard truck? | §4 defines a truck only by weight | Pieter | S10 |
| OD-21 | Is a pickup time window required? (missing in emails 02 and 04) | Affects the required fields | Tom (via the API doc) / Hannah | Q-D11 |
| OD-22 | What can dispatchers correct or override, and who can approve? | Defines FR-061 to FR-065 | Hannah | Q7 |
| OD-23 | How long the audit record is kept | NFR-010 | Owner to confirm | — |
| OD-24 | Are overweight loads split, and who decides? | §4 escalation follow-up | Pieter | S13 |
| OD-25 | When exactly is the morning sync window? | Planning submissions | Tom | Q5 |
