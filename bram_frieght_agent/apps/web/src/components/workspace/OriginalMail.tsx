import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { EmailRecord } from "@bf/shared";
import { Icon } from "../Icon.tsx";
import { EmptyState } from "../ui.tsx";
import { fmtDateTime, sender } from "./format.ts";

export interface Evidence { field: string; text: string; sourceKind: "email" | "attachment" | "dispatcher"; file?: string | null; page?: number | null }

/** Finds the evidence quote in the body, tolerant only of whitespace and letter case. Returns null rather than guessing. */
export function locate(body: string, text: string): [number, number] | null {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const re = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s>]+"), "i");
  const m = re.exec(body);
  return m ? [m.index, m.index + m[0].length] : null;
}

const THREAD = /^(?:>\s*)?-{3,}\s*(?:Original|Forwarded) Message\s*-{3,}|^On .{4,120} wrote:\s*$/im;

export function OriginalMail({ email, threadNote, evidence, onClear }: { email: EmailRecord | null; threadNote: string | null; evidence: Evidence | null; onClear: () => void }) {
  const [showThread, setShowThread] = useState(false);
  const markRef = useRef<HTMLElement>(null);
  const attRef = useRef<HTMLDivElement>(null);
  const split = useMemo(() => {
    if (!email) return null;
    const m = THREAD.exec(email.body);
    return m && m.index > 0 ? { top: email.body.slice(0, m.index), rest: email.body.slice(m.index) } : { top: email.body, rest: "" };
  }, [email]);
  const hit = useMemo(() => (email && evidence?.sourceKind === "email" ? locate(email.body, evidence.text) : null), [email, evidence]);

  useEffect(() => {
    if (!split || !hit) return;
    if (hit[0] >= split.top.length) setShowThread(true);
  }, [hit, split]);
  useEffect(() => {
    const t = setTimeout(() => {
      if (hit) markRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      else if (evidence?.sourceKind === "attachment") attRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => clearTimeout(t);
  }, [hit, evidence, showThread]);

  if (!email || !split) return <EmptyState icon="mail" title="Original email not available" />;
  const who = sender(email.from);

  const render = (text: string, offset: number) => {
    if (!hit || hit[1] <= offset || hit[0] >= offset + text.length) return text;
    const a = Math.max(0, hit[0] - offset), b = Math.min(text.length, hit[1] - offset);
    return <>{text.slice(0, a)}<mark ref={markRef} className="evidence">{text.slice(a, b)}</mark>{text.slice(b)}</>;
  };

  return (
    <div className="mail">
      <div className="mail-head">
        <div className="mail-avatar" aria-hidden>{who.initial}</div>
        <div className="mail-who">
          <div className="mail-from">{who.name ?? who.email}{who.name && <span className="muted"> &lt;{who.email}&gt;</span>}</div>
          <div className="xs muted">To {email.to ?? <span className="faint" title="This email was stored before the recipient was recorded.">recipient not recorded</span>}</div>
        </div>
        <time className="xs muted" dateTime={email.date}>{fmtDateTime(email.date)}</time>
      </div>
      <h3 className="mail-subject">{email.subject}</h3>

      <AnimatePresence>
        {evidence && (
          <motion.div className={`evidence-bar${hit || evidence.sourceKind === "attachment" ? "" : " miss"}`} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
            <Icon name={hit ? "search" : evidence.sourceKind === "attachment" ? "clip" : "info"} size={14} />
            <span className="small">
              {hit ? <>Showing where <strong>{evidence.field}</strong> was read: “{evidence.text}”</>
                : evidence.sourceKind === "attachment" ? <><strong>{evidence.field}</strong> was read from the attachment {evidence.file}{evidence.page ? `, page ${evidence.page}` : ""}: “{evidence.text}”</>
                : evidence.sourceKind === "dispatcher" ? <><strong>{evidence.field}</strong> was entered by a dispatcher, not read from the email.</>
                : <>The quoted evidence for <strong>{evidence.field}</strong> (“{evidence.text}”) could not be located in this body as written.</>}
            </span>
            <button className="icon-btn sm" aria-label="Clear highlight" onClick={onClear}><Icon name="x" size={13} /></button>
          </motion.div>
        )}
      </AnimatePresence>

      {threadNote && <div className="notice small" style={{ margin: "0 0 12px" }}><Icon name="info" size={14} /> {threadNote}</div>}
      <div className="mail-body">{render(split.top, 0)}</div>
      {split.rest && (
        <>
          <button className="thread-toggle" aria-expanded={showThread} onClick={() => setShowThread(!showThread)}>
            <span className="dots" aria-hidden>•••</span>{showThread ? "Hide earlier messages" : "Show earlier messages in this thread"}
          </button>
          <AnimatePresence initial={false}>
            {showThread && (
              <motion.div className="mail-body quoted" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
                {render(split.rest, split.top.length)}
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}

      {email.attachments.length > 0 && (
        <div className="mail-atts" ref={attRef}>
          <div className="xs faint upper">{email.attachments.length} attachment{email.attachments.length > 1 ? "s" : ""}</div>
          {email.attachments.map((a) => {
            const url = `/api/attachments/${encodeURIComponent(a.name)}`;
            const focus = evidence?.sourceKind === "attachment" && evidence.file === a.name;
            return (
              <div key={a.name} className={`att-card${focus ? " focus" : ""}`}>
                <div className="att-row">
                  <span className="att-icon" aria-hidden><Icon name="clip" size={15} /></span>
                  <span className="small strong">{a.name}</span>
                  <span className="xs faint">{a.missing ? "file missing" : !a.supported ? "unsupported type" : a.mediaType}</span>
                  <span className="spacer" />
                  {!a.missing && a.supported && <a className="btn sm ghost" href={url} target="_blank" rel="noreferrer">Open</a>}
                </div>
                {!a.missing && a.supported && a.mediaType?.startsWith("image/") && <img src={url} alt={`Attachment ${a.name}`} loading="lazy" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
