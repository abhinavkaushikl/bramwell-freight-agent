import { useCallback, useEffect, useState } from "react";
import type { ConsolidatedField } from "@bf/shared";
import { REVIEW_REASON_LABELS } from "@bf/shared";
import { api, type RequestDetail as Detail } from "../api.ts";
import { useSession } from "../hooks/useSession.tsx";
import { useData } from "../hooks/useData.tsx";
import { ActionBar } from "./ActionBar.tsx";
import { Icon } from "./Icon.tsx";
import { motion } from "motion/react";
import { Badge, ErrorState, SkeletonList, StateBadge, Timeline, type Tone } from "./ui.tsx";
import { Disclosure } from "./Disclosure.tsx";
import { Workflow } from "./Workflow.tsx";
import { item, page } from "../motion.ts";

const REQUIRED = ["pickup_address", "pickup_date", "delivery_address", "delivery_date", "cargo_description", "pallets", "gross_weight"];
const CHECK_TONE: Record<string, Tone> = { pass: "ok", fail: "bad", needs_clarification: "warn", warning: "warn" };
const CHECK_LABEL: Record<string, string> = { pass: "Pass", fail: "Fail", needs_clarification: "Unclear", warning: "Note" };

function FieldRow({ f }: { f: ConsolidatedField }) {
  const src = f.candidates[0]?.source;
  const cls = f.status === "conflict" ? "f-conflict" : f.needsCheck ? "f-check" : f.status === "missing" ? "f-missing" : "";
  return (
    <tr className={cls}>
      <td className="muted">{f.name.replace(/_/g, " ")}</td>
      <td>
        {f.status === "conflict" ? f.candidates.map((c, i) => <div key={i}>⚠ {c.value} <span className="field-src">{c.source.kind === "attachment" ? c.source.file : "email"}</span></div>)
          : f.status === "missing" ? <em>missing</em> : <span title={f.candidates.map((c) => `“${c.evidenceText}”`).join("  ")}>{f.value}</span>}
        {f.checkReasons.map((c, i) => <div key={i} className="xs" style={{ color: "var(--warn)" }}>{c}</div>)}
      </td>
      <td>
        {src && <span className="field-src">{src.kind === "attachment" ? `📎 ${src.file} · p${src.page ?? 1}` : src.kind === "dispatcher" ? "✎ corrected" : src.fromEarlierMessage ? "✉ earlier message" : "✉ email"}</span>}
        {f.status === "agree" && <span className="field-src" style={{ marginLeft: 4 }}>email + attachment agree</span>}
        {f.confirmedBy && <span className="field-src" style={{ marginLeft: 4 }}>✓ {f.confirmedBy}</span>}
      </td>
    </tr>
  );
}

export function RequestDetail({ id }: { id: string }) {
  const { role } = useSession();
  const { refresh } = useData();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setD(await api.detail(id)); setErr(null); } catch (e) { setErr((e as Error).message); }
  }, [id]);
  useEffect(() => { setD(null); void load(); }, [load]);
  // poll while RouteGrid work is in flight
  useEffect(() => {
    if (!d || !["SUBMITTING", "OUTCOME_UNCERTAIN", "READY_TO_SUBMIT"].includes(d.request.state)) return;
    const t = setInterval(load, 1500);
    return () => clearInterval(t);
  }, [d, load]);

  if (err && !d) return <ErrorState message={err} />;
  if (!d) return <SkeletonList rows={6} />;
  const r = d.request;
  const fields = r.fields.filter((f) => f.status !== "missing" || REQUIRED.includes(f.name));

  const v = (n: string) => r.fields.find((f) => f.name === n)?.value ?? null;
  const notPass = r.checks.filter((c) => c.status !== "pass");
  const flagged = r.fields.filter((f) => f.needsCheck || f.status === "conflict").length;

  return (
    <motion.div className="stack" key={id} variants={page} initial="initial" animate="enter" style={{ gap: 28 }}>
      <motion.div variants={item} className="row wrap" style={{ alignItems: "flex-start" }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <div className="xs faint mono">{r.emailId}{r.totalInEmail > 1 ? ` · shipment ${r.index} of ${r.totalInEmail}` : ""}</div>
          <h2 style={{ marginTop: 6, fontSize: 24 }}>{d.email?.subject ?? r.emailId}</h2>
          <div className="small muted" style={{ marginTop: 2 }}>{r.account?.companyName ?? (r.isBooking ? "Account not matched" : r.nonBookingType)}</div>
        </div>
        <StateBadge state={r.state} large />
      </motion.div>

      <motion.div variants={item}><Workflow r={r} events={d.events} /></motion.div>

      <motion.div variants={item} className="stack" style={{ gap: 14 }}>
        <div className="next"><strong>Next · </strong>{r.nextStep}</div>
        <ActionBar request={r} allowed={d.allowedActions[role]} onDone={async () => { await load(); await refresh(); }} />
      </motion.div>

      {r.isBooking && (
        <motion.div variants={item} className="facts">
          <div className="fact"><div className="k">Pickup</div><div className="v">{v("pickup_address") ?? "—"}</div><div className="xs faint">{v("pickup_date") ?? "date missing"}{v("pickup_time_window") ? ` · ${v("pickup_time_window")}` : ""}</div></div>
          <div className="fact"><div className="k">Delivery</div><div className="v">{v("delivery_address") ?? "—"}</div><div className="xs faint">{v("delivery_date") ?? "date missing"}</div></div>
          <div className="fact"><div className="k">Load</div><div className="v">{v("pallets") ?? "—"} pallets · {v("gross_weight") ?? "—"} kg</div><div className="xs faint">{v("cargo_description") ?? ""}</div></div>
          <div className="fact"><div className="k">RouteGrid</div><div className="v mono">{r.routegrid.bookingId ?? "Not booked"}</div><div className="xs faint">{r.routegrid.confirmedBy ? `confirmed by ${r.routegrid.confirmedBy}` : r.routegrid.lastHttpStatus ? `last HTTP ${r.routegrid.lastHttpStatus}` : "nothing sent"}</div></div>
        </motion.div>
      )}

      <motion.div variants={item}>
        {r.reviewReasons.length > 0 && (
          <Disclosure title="Why a person is needed" defaultOpen badge={<Badge tone="warn">{r.reviewReasons.length}</Badge>}>
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{r.reviewReasons.map((x) => <li key={x}>{REVIEW_REASON_LABELS[x]}</li>)}</ul>
          </Disclosure>
        )}
        {r.questions.length > 0 && (
          <Disclosure title="Questions for the customer" defaultOpen summary={`${r.questions.length} drafted`}>
            <ol className="small" style={{ margin: "0 0 10px", paddingLeft: 18 }}>{r.questions.map((q, i) => <li key={i}>{q}</li>)}</ol>
            <button className="btn sm" onClick={() => navigator.clipboard?.writeText(r.questions.join("\n"))}>Copy questions</button>
          </Disclosure>
        )}
        {r.isBooking && (
          <Disclosure title="Extracted details" summary={flagged ? `${flagged} to check` : "with sources"} defaultOpen={flagged > 0}>
            <table className="table"><tbody>{fields.map((f) => <FieldRow key={f.name} f={f} />)}</tbody></table>
            <div className="xs faint" style={{ marginTop: 8 }}>Hover a value to see the exact text it was read from.</div>
          </Disclosure>
        )}
        {r.isBooking && (
          <Disclosure title="SOP checks" summary={notPass.length ? `${notPass.length} not passing` : `all ${r.checks.length} pass`} defaultOpen={notPass.some((c) => c.status === "fail")}>
            <table className="table"><tbody>
              {r.checks.map((c) => (
                <tr key={c.id}><td style={{ width: 86 }}><Badge tone={CHECK_TONE[c.status]}>{CHECK_LABEL[c.status]}</Badge></td><td className="mono xs faint" style={{ width: 96 }}>{c.id}</td><td><div>{c.label}</div><div className="xs muted">{c.reason}</div></td></tr>
              ))}
            </tbody></table>
          </Disclosure>
        )}
        {r.account && (
          <Disclosure title="Account" summary={`${r.account.confidence} confidence${r.account.status ? ` · ${r.account.status}` : ""}`}>
            <div className="row wrap">{r.account.companyName ?? "Not matched"} {r.account.accountId && <code>{r.account.accountId}</code>}</div>
            <ul className="small muted" style={{ margin: "8px 0 0", paddingLeft: 18 }}>{r.account.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul>
          </Disclosure>
        )}
        {r.duplicate && r.duplicate.classification !== "none" && (
          <Disclosure title="Duplicate check" summary={r.duplicate.classification} defaultOpen>
            {r.duplicate.candidates.map((c) => <div key={c.ref} className="small"><code>{c.ref}</code> <span className="faint">({c.source})</span> – same {c.matchedFields.join(", ")}</div>)}
          </Disclosure>
        )}
        {r.isBooking && (
          <Disclosure title="RouteGrid details" summary={r.notesPreview ? "notes ready" : "no notes"}>
            <div className="small">Notes to send: <em className="muted">{r.notesPreview || "—"}</em></div>
            <div className="small faint" style={{ marginTop: 6 }}>HTTP {r.routegrid.lastHttpStatus ?? "—"} · attempts {r.routegrid.attempts}{r.routegrid.message ? ` · ${r.routegrid.message}` : ""}</div>
            {(r.hazardMentions.length > 0 || r.urgencyMentions.length > 0) && <div className="small" style={{ marginTop: 6 }}>{r.hazardMentions.length > 0 && <>Hazard: {r.hazardMentions.join("; ")}. </>}{r.urgencyMentions.length > 0 && <>Urgency (changes no rule): {r.urgencyMentions.join("; ")}.</>}</div>}
          </Disclosure>
        )}
        <Disclosure title="Original email" summary={d.email ? `${d.email.from}${d.email.attachments.length ? ` · ${d.email.attachments.length} attachment` : ""}` : ""}>
          {d.threadNote && <div className="notice" style={{ marginBottom: 8 }}>Thread: {d.threadNote}</div>}
          <pre className="email">{d.email?.body}</pre>
          {d.email?.attachments.map((a) => (
            <div key={a.name} className="att" style={{ marginTop: 10 }}>
              <div className="small row"><Icon name="doc" size={14} />{a.name} {a.missing ? "(missing)" : !a.supported ? "(unsupported type)" : ""}</div>
              {a.supported && !a.missing && a.mediaType?.startsWith("image/") && <img src={`/api/attachments/${encodeURIComponent(a.name)}`} alt={`Attachment ${a.name}`} loading="lazy" />}
              {a.mediaType === "application/pdf" && <a href={`/api/attachments/${encodeURIComponent(a.name)}`} target="_blank" rel="noreferrer">Open PDF</a>}
            </div>
          ))}
        </Disclosure>
        <Disclosure title="Audit trail" summary={`${d.events.length} events · ${d.reader}`}>
          <Timeline events={d.events} />
        </Disclosure>
      </motion.div>
    </motion.div>
  );
}
