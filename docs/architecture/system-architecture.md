# System architecture

> Release 1 architecture: one LLM agent inside a deterministic workflow.
>
> Source of truth: `../../Agent_architecture.md` – this file collects the relevant sections so each topic can be read on its own. If they differ, the source document wins.

### 1. Executive summary

**The problem:** each morning (07:00–09:30) Bramwell's dispatchers re-type booking emails into RouteGrid. This causes missed driver notes and duplicate trucks. Dispatchers will only trust automation they can see into. *(kickoff-notes)*

**The proposed Release 1 (R1):**
- **One LLM agent:** the **Shipment Reader**, which uses a Claude model with vision. It reads each email body and **each attachment** (PNG, JPG, WebP, PDF) and returns structured shipment fields. Every value records where it came from: the email body, or a named attachment and page.
- **A deterministic orchestrator.** This is ordinary code, not an LLM. It owns the workflow state, the order of steps, permissions and approval gates.
- **Deterministic services** for:
  - email/attachment reconciliation
  - account matching
  - the SOP rules
  - duplicate checks
  - drafting customer questions
  - RouteGrid submission
- **A RouteGrid adapter** that never resends a booking blindly. After a `503`, the booking goes to *Outcome uncertain*. The adapter then checks `GET /bookings`, comparing against a snapshot taken before submission, and only then decides. *(routegrid-api.md; kickoff)*
- **A dispatcher screen** showing, for each request:
  - the original email and its attachments
  - every extracted field, with a badge showing its source
  - any disagreement between the email and an attachment
  - the account-match evidence
  - the SOP checklist
  - duplicate candidates
  - the RouteGrid status, with evidence
  - an activity timeline
  - Pieter gets his own escalation queue.
- **Tracing and evaluations:** every step writes to an append-only event log, which serves as both the audit trail and the trace. An offline evaluation suite (the 9 emails plus constructed edge cases) is the release gate.

**Why one agent:** only two tasks need language or vision understanding: reading free-text emails, and reading document images. Everything else is a fixed rule that code applies more reliably, more testably and more cheaply.

**The main open decision (OD-01, Hannah):** should clean bookings be submitted automatically, or after a dispatcher approves them? The architecture supports both through one policy switch. We **recommend** approval-first for the pilot, but it isn't decided. *(PRD §13)*

---

### 6. Recommended Release 1 architecture

#### 6.1 Shape (see diagram D-2)
- **Intake:** a file-based batch loader that reads the `.txt` emails and resolves their `Attachment:` headers.
- **Orchestrator:** a deterministic workflow engine with a state machine for each request. It owns every transition.
- **Shipment Reader (LLM agent):** Claude text and vision, called only by the orchestrator, and returning structured output only. It has **no tools and no side effects**.
- **Deterministic services:**
  - Attachment Pre-processor
  - Reconciler
  - Account Matcher
  - Rules Engine (SOP plus DG scanner)
  - Duplicate Service
  - Notes Builder
  - Question Drafter
  - RouteGrid Adapter
  - Submission Ledger
- **Storage:** an embedded local database (no external DB, per S4). It holds the batches, requests, field values with their sources, decisions and the append-only event log.
- **Review API and dispatcher dashboard:** human actions go through the API, which checks the role and the current state.
- **Evaluation runner:** runs the gold set against the same pipeline, using a fake RouteGrid.

#### 6.2 Why this shape
- **Safety:** only code can change state or call RouteGrid. The LLM can only *propose* data, and that data is checked (§8.4).
- **Testability:** rules, matching, duplicates and reconciliation are pure functions with unit tests. The LLM step is tested by evaluations.
- **Simplicity:** there is one agent and one orchestrator, and no LLM making decisions about routing.

#### 6.3 Technology options (not decisions)
| Area | Option A (suggested) | Option B | Trade-off |
|---|---|---|---|
| Language / UI | TypeScript, Node.js, React (recommended in S4) | Python backend plus React | A matches the brief and gives one language end to end |
| Storage | **SQLite** (embedded file) | JSON files on disk | SQLite gives transactions and **unique constraints** for the ledger. That's important for "never submit twice". JSON is simpler but has no atomic guarantees. |
| LLM access | Anthropic TypeScript SDK, Messages API | Any provider SDK | Vision and PDF support are confirmed in the Claude docs (S23) |
| Model | Configurable. Candidates: `claude-sonnet-5-5` (balance), `claude-opus-5-5` (highest accuracy), `claude-haiku-5-5` (cost) | — | **Choose by offline evaluation** (§12), not by assumption |
| Structured output | Tool definition / JSON schema in the Messages API, plus schema validation in code | Free-text JSON | A schema means outputs can be checked mechanically |

#### 6.4 Email and attachment extraction with Claude vision (see diagram D-10)

**Capabilities confirmed in the Claude docs (S23):**
- Images are sent as `image` content blocks: base64, URL or Files API `file_id`.
- Supported image formats: **JPEG, PNG, GIF, WebP**. Up to 8000×8000 px, and 10 MB (base64) per image on the Claude API.
- Claude 4.7 and later models process up to a 2,576 px long edge (high-resolution tier). Larger images are downscaled.
- PDFs are sent as `document` content blocks. Each page is converted to an image *and* its text is extracted. Up to 600 pages (100 when the context window is under 1M tokens). No encrypted or password-protected PDFs.
- The docs warn of possible mistakes on **low-quality, rotated or very small images**, and advise human review for high-stakes use.

**Steps:**

| Step | Who | What happens |
|---|---|---|
| 1. Detect | Pre-processor (code) | Identify the file type from its **content bytes**, not the file extension. Link it to its email through the `Attachment:` header or MIME part. A referenced file that's missing → flag `attachment_missing`. |
| 2. Prepare | Pre-processor | **PNG, JPEG, WebP:** pass through. Downscale if over the limits, keeping the original for display. **PDF:** pass as a `document` block. In the prompt, refer to pages by their logical page number. Pages over the limit are split into chunks. **Unsupported** (HEIC, TIFF, DOCX, XLSX, ZIP, encrypted PDF): no extraction. Flag `unsupported_attachment` for a human (AD-20). Converting these is a later option. |
| 3. Read the attachment | **Shipment Reader**, vision call (one call per attachment) | Input: the image or PDF, plus a fixed extraction prompt (versioned) and a JSON schema. Output: `document_type`, `transcript` (all readable text, verbatim), `fields[]`, `unreadable_regions[]`. |
| 4. Read the email body | **Shipment Reader**, text call (one call per email) | Classifies the email (booking / not a booking), splits it into requests, chooses the latest instruction in a thread, and extracts the fields. It marks fields the body says are "on the attachment" as `deferred_to_attachment`. |
| 5. Validate the output | Code | Check the schema. Check **grounding**: every body field's `evidence_text` must appear in the email text. Every attachment field's `evidence_text` must appear in that attachment's transcript (a weaker check, so vision fields always get the "check" badge). Ungrounded value → dropped and flagged. |
| 6. Reconcile | Reconciler (code) | For each field, compare the body value with each attachment value after normalising. Outcomes: `agree`, `single_source`, **`conflict`** (keep **all** values and their sources, choose none), `not_found`. |
| 7. Consolidate | Reconciler | Build the shipment view. Each field holds its value(s), sources and review status. A conflict sends the request to **Dispatcher review**. |
| 8. Validate | Rules / Matcher / Duplicates | As described in §9 and §11 |

**The output contract for each field [Design]:**
```
field_name        e.g. gross_weight_kg
value             normalised value, or null
raw_text          the wording exactly as in the source ("25.4 t gross", "4,620 kg")
source            { kind: email_body | attachment, file: "slip-4821.png", page: 1 | null, message_index: 0 }
evidence_text     a short verbatim quote used for the grounding check
read_status       clear | partially_legible | not_found | illegible   (categorical, self-reported)
review_status     auto_ok | needs_check | conflict | missing           (set by code, not the model)
```
- **No numeric confidence scores.** The model doesn't provide calibrated probabilities. `read_status` is the model's own categorical judgement, and code combines it with the grounding and reconciliation results. *(This follows the task's instruction not to invent scores.)*
- **Weight semantics:** the schema has separate `gross_weight_kg`, `net_weight_kg` and `tare_weight_kg` fields. Only gross may feed SOP §4. If only net is shown → gross is `missing`, which means ask the customer.
- **No inference:** the prompt and schema allow `null`. The evaluations penalise filled-in values that aren't in the source (§12). A slip never supplies dates unless it shows them.
- **Not booking proof:** document types such as "loading slip" or "scale ticket" are information only. Nothing about RouteGrid status is ever taken from an attachment.
- **Several attachments in a multi-request email:** if it isn't clear which attachment belongs to which request, nothing is assigned automatically. The dispatcher confirms the mapping (AD-16).

---

#### D-1. Business and system context
```mermaid
flowchart LR
    CU[Customers / shippers] -->|"booking emails + attachments"| IN[Dispatch inbox]
    IN --> BP[Bramwell AI booking product]
    REF["Accounts export, existing bookings,<br/>Dispatch SOP"] --> BP
    BP <-->|"read, approve, correct"| DI[Dispatchers]
    BP <-->|"escalations"| PV[Pieter, senior dispatcher]
    BP <-->|"find and create bookings"| RG[RouteGrid TMS]
    CL[Claude API, text and vision] <-->|"extraction only"| BP
    DI -->|"questions and replies"| CU
    HA[Hannah] -.->|"policy, KPIs"| BP
    TO[Tom / IT] -.->|"access, sandbox"| RG
```

#### D-2. High-level architecture (Release 1)
```mermaid
flowchart TB
    subgraph Intake
        FL[File intake: emails + attachments] --> PP[Attachment pre-processor]
    end
    subgraph Core["Orchestrator, deterministic, owns state"]
        OR[Workflow + state machine + gates]
    end
    subgraph AI["LLM agent"]
        SR["Shipment Reader<br/>Claude text + vision<br/>no tools"]
    end
    subgraph Services["Deterministic services"]
        RC[Reconciler + grounding]
        AM[Account Matcher]
        RE[Rules Engine + DG scanner]
        DS[Duplicate Service]
        NB[Notes Builder + Question Drafter]
    end
    subgraph Exec["Submission"]
        LG[Submission Ledger]
        RL[Rate limiter]
        RA["RouteGrid Adapter<br/>Fake in R1, HTTP later"]
    end
    DB[("Embedded DB + append-only event log")]
    UI[Review API + dispatcher dashboard]
    EV[Evaluation runner]
    PP --> OR
    OR <--> SR
    OR <--> RC
    OR <--> AM
    OR <--> RE
    OR <--> DS
    OR <--> NB
    OR --> LG --> RL --> RA
    OR <--> DB
    UI <--> OR
    EV --> OR
```
