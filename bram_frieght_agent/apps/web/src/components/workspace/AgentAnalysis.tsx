import { Fragment } from "react";
import type { ConsolidatedField, FieldCandidate } from "@bf/shared";
import { REVIEW_REASON_LABELS } from "@bf/shared";
import type { RequestDetail } from "../../api.ts";
import { Icon } from "../Icon.tsx";
import { Badge, type Tone } from "../ui.tsx";
import { REQUIRED, fieldLabel } from "./format.ts";
import type { Evidence } from "./OriginalMail.tsx";

const CHECK_TONE: Record<string, Tone> = { pass: "ok", fail: "bad", needs_clarification: "warn", warning: "warn" };
const CHECK_WORD: Record<string, string> = { pass: "Pass", fail: "Fail", needs_clarification: "Unclear", warning: "Note" };
const STATUS: Record<string, { label: string; tone: Tone }> = {
  agree: { label: "Email + attachment agree", tone: "ok" }, single_source: { label: "Read", tone: "muted" },
  conflict: { label: "Conflict", tone: "bad" }, missing: { label: "Missing", tone: "warn" },
};

function srcLabel(c: FieldCandidate) {
  const s = c.source;
  if (s.kind === "attachment") return `${s.file}${s.page ? ` · p${s.page}` : ""}`;
  if (s.kind === "dispatcher") return "Dispatcher";
  return s.fromEarlierMessage ? "Earlier message" : "Email body";
}

export function toEvidence(f: ConsolidatedField, c: FieldCandidate): Evidence | null {
  const text = c.evidenceText ?? c.rawText;
  if (!text && c.source.kind !== "dispatcher") return null;
  return { field: fieldLabel(f).toLowerCase(), text: text ?? "", sourceKind: c.source.kind === "email_body" ? "email" : c.source.kind, file: c.source.kind === "attachment" ? c.source.file : null, page: c.source.kind === "attachment" ? c.source.page : null };
}

export function AgentAnalysis({ d, onEvidence }: { d: RequestDetail; onEvidence: (e: Evidence) => void }) {
  const r = d.request;
  const fields = r.fields.filter((f) => f.status !== "missing" || REQUIRED.includes(f.name));
  const missing = r.fields.filter((f) => f.status === "missing" && REQUIRED.includes(f.name));
  const readerEvents = d.events.filter((e) => e.type.startsWith("reader."));
  const readerErr = readerEvents.find((e) => e.type === "reader.error");
  const failing = r.checks.filter((c) => c.status !== "pass");

  return (
    <div className="analysis">
      <section className="an-block">
        <header className="an-head">
          <div><h4>Extraction</h4><p>What the customer wrote, and what the Shipment Reader made of it. Select a row to see it in the original mail.</p></div>
          <div className="an-legend"><span><i className="lg cust" />Customer wrote</span><span><i className="lg ai" />AI extracted</span></div>
        </header>
        {!r.isBooking ? <div className="small muted">The agent classified this email as not a booking ({r.nonBookingType ?? "informational"}). No shipment fields were extracted.</div> : (
          <div className="ex-table" role="table" aria-label="Extracted fields">
            <div className="ex-row ex-h" role="row"><span role="columnheader">Field</span><span role="columnheader">Customer wrote</span><span role="columnheader">AI extracted</span><span role="columnheader">Source</span><span role="columnheader">Status</span></div>
            {fields.map((f) => {
              const cands = f.status === "missing" ? [] : f.candidates;
              const st = STATUS[f.status]!;
              const ev = cands[0] ? toEvidence(f, cands[0]) : null;
              const Row = ev ? "button" : "div";
              return (
                <Row key={f.name} className={`ex-row${ev ? " link" : ""}${f.status === "conflict" ? " conflict" : f.needsCheck ? " check" : f.status === "missing" ? " missing" : ""}`} role="row" {...(ev ? { onClick: () => onEvidence(ev), title: "Show in original mail" } : {})}>
                  <span className="ex-name" role="cell">{fieldLabel(f)}</span>
                  <span className="ex-quote" role="cell">{cands.length ? cands.map((c, i) => <q key={i}>{c.rawText ?? c.evidenceText ?? "—"}</q>) : <em className="faint">not in the email</em>}</span>
                  <span className="ex-val" role="cell">
                    {f.status === "conflict" ? cands.map((c, i) => <span key={i} className="mono">{c.value ?? "—"}</span>) : f.value ? <span className="mono">{f.value}</span> : <em className="faint">—</em>}
                    {f.checkReasons.map((x, i) => <span key={i} className="xs warn-text">{x}</span>)}
                  </span>
                  <span className="ex-src" role="cell">{cands.map((c, i) => <span key={i} className="chip">{c.source.kind === "attachment" ? <Icon name="clip" size={11} /> : <Icon name="mail" size={11} />}{srcLabel(c)}{c.grounded ? "" : " · unverified"}</span>)}</span>
                  <span role="cell"><Badge tone={f.needsCheck && f.status !== "conflict" ? "warn" : st.tone}>{f.needsCheck && f.status === "single_source" ? "Check" : st.label}</Badge>{f.confirmedBy && <span className="xs faint"> ✓ {f.confirmedBy}</span>}</span>
                  {ev && <span className="ex-go" aria-hidden><Icon name="arrow" size={13} /></span>}
                </Row>
              );
            })}
          </div>
        )}
        <div className="xs faint" style={{ marginTop: 10 }}>The Shipment Reader does not produce per-field confidence scores. Every value must quote its source; values it could not ground are marked unverified.</div>
      </section>

      <div className="an-grid">
        <section className="an-block">
          <header className="an-head"><div><h4>Business rules</h4><p>Checked by code against the Dispatch SOP, never by the AI.</p></div>
            <Badge tone={failing.some((c) => c.status === "fail") ? "bad" : failing.length ? "warn" : "ok"}>{failing.length ? `${failing.length} not passing` : `All ${r.checks.length} pass`}</Badge></header>
          {r.checks.length === 0 ? <div className="small muted">No rule checks ran for this email.</div> : (
            <ul className="rules">
              {r.checks.map((c) => (
                <li key={c.id} className={c.status}>
                  <span className={`rule-dot ${CHECK_TONE[c.status]}`} aria-hidden />
                  <div><div className="small"><span className="mono xs faint">{c.id}</span> {c.label}</div><div className="xs muted">{c.reason}</div></div>
                  <Badge tone={CHECK_TONE[c.status]}>{CHECK_WORD[c.status]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="an-block">
          <header className="an-head"><div><h4>Agent execution</h4><p>Recorded by the reader for this email.</p></div><Badge tone={readerErr ? "bad" : readerEvents.length ? "ok" : "muted"}>{readerErr ? "Error" : readerEvents.length ? "Completed" : "No reader run"}</Badge></header>
          <dl className="kv">
            <dt>Reader</dt><dd>{d.reader}</dd>
            <dt>Reader steps</dt><dd>{readerEvents.map((e) => e.type.replace("reader.", "")).join(", ") || "—"}</dd>
            {readerErr && <><dt>Error</dt><dd className="bad-text">{readerErr.summary}</dd></>}
            {d.attachments.map((a) => <Fragment key={a.name}><dt>Attachment</dt><dd>{a.name} · {a.documentType}{a.unreadable.length ? ` · unreadable: ${a.unreadable.join(", ")}`   : ""}</dd></Fragment>)}
            <dt>Account match</dt><dd>{r.account ? <>{r.account.companyName ?? "Not matched"} · <strong>{r.account.confidence}</strong> confidence{r.account.status ? ` · ${r.account.status}` : ""}</> : "—"}</dd>
            {r.account?.evidence.length ? <><dt>Why</dt><dd>{r.account.evidence.join("; ")}</dd></> : null}
            {r.duplicate && r.duplicate.classification !== "none" && <><dt>Duplicate</dt><dd>{r.duplicate.classification} · {r.duplicate.candidates.map((c) => c.ref).join(", ")}</dd></>}
            {r.hazardMentions.length > 0 && <><dt>Hazard wording</dt><dd className="bad-text">{r.hazardMentions.join("; ")}</dd></>}
            {r.urgencyMentions.length > 0 && <><dt>Urgency wording</dt><dd>{r.urgencyMentions.join("; ")} <span className="faint">(changes no rule)</span></dd></>}
          </dl>
        </section>
      </div>

      {(missing.length > 0 || r.reviewReasons.length > 0) && (
        <section className="an-block attention">
          <header className="an-head"><div><h4>Why a person is needed</h4></div></header>
          <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
            {r.reviewReasons.map((x) => <li key={x}>{REVIEW_REASON_LABELS[x]}</li>)}
            {missing.length > 0 && <li>Missing from the email: {missing.map((f) => fieldLabel(f).toLowerCase()).join(", ")}</li>}
          </ul>
        </section>
      )}
    </div>
  );
}
