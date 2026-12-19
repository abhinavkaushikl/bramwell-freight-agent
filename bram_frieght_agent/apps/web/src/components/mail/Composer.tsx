import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { ComposeMode, MailDraft, MailMeta, MailSendResult, MailSuggestion } from "@bf/shared";
import { mailApi } from "../../api.ts";
import { Icon } from "../Icon.tsx";
import { useToast } from "../Toast.tsx";
import { Button, Dialog } from "../ui.tsx";
import { MODE_LABEL, parseAddresses, validAddress } from "./mailFormat.ts";

export interface ComposeSeed {
  key: string; // remounts the composer for a new seed
  mode: ComposeMode;
  conversationId: string | null;
  inReplyTo: string | null;
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  draft?: MailDraft;
}
const MODE_ICON: Record<ComposeMode, string> = { reply: "reply", replyAll: "replyAll", forward: "forward", new: "compose" };
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Writes a draft (saved automatically) and adds it to the outbox. Nothing is delivered: the outbox is the only
 * transport, and the person is told so before and after. AI text and templates only ever fill the editor.
 */
export function Composer({ seed, meta, suggestions, onClose, onChanged, onSent, onDiscarded }: {
  seed: ComposeSeed; meta: MailMeta | null; suggestions: MailSuggestion[];
  onClose: () => void; onChanged: () => void; onSent: (r: MailSendResult) => void; onDiscarded?: () => void;
}) {
  const { push } = useToast();
  const [to, setTo] = useState(seed.to.join(", "));
  const [cc, setCc] = useState(seed.cc.join(", "));
  const [showCc, setShowCc] = useState(seed.cc.length > 0);
  const [subject, setSubject] = useState(seed.subject);
  const [body, setBody] = useState(seed.body);
  const [aiAssisted, setAiAssisted] = useState(seed.draft?.aiAssisted ?? false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">(seed.draft ? "saved" : "idle");
  const [error, setError] = useState<string | null>(null);
  const [confirmSend, setConfirmSend] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [busy, setBusy] = useState(false);
  const [instruction, setInstruction] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [aiWarnings, setAiWarnings] = useState<string[]>([]);
  const [undo, setUndo] = useState<string | null>(null);
  const [pending, setPending] = useState<MailSuggestion | null>(null);
  const idRef = useRef<string | null>(seed.draft?.id ?? null);
  const chain = useRef<Promise<string | null>>(Promise.resolve(seed.draft?.id ?? null));
  const touched = useRef(false);
  const dirty = useRef(false); // edits not yet sent to the server
  const discarded = useRef(false); // once discarded, no queued or unmount save may recreate the draft
  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const toList = parseAddresses(to), ccList = showCc ? parseAddresses(cc) : [];
  const badAddress = [...toList, ...ccList].find((a) => !validAddress(a)) ?? null;
  const latest = useRef({ to: toList, cc: ccList, subject, body, aiAssisted, badAddress });
  latest.current = { to: toList, cc: ccList, subject, body, aiAssisted, badAddress };

  /** Saves are queued so two edits never create two drafts. Returns the draft id (null if nothing could be saved). */
  const save = useCallback((): Promise<string | null> => {
    chain.current = chain.current.then(async () => {
      const v = latest.current;
      if (discarded.current) return idRef.current;
      if (v.badAddress) return idRef.current; // the server would refuse it; wait until the address is fixed
      dirty.current = false;
      setSaveState("saving");
      try {
        const fields = { to: v.to, cc: v.cc, subject: v.subject, body: v.body, aiAssisted: v.aiAssisted };
        if (!idRef.current) {
          const d = await mailApi.createDraft({ conversationId: seed.conversationId, mode: seed.mode, inReplyTo: seed.inReplyTo, ...fields });
          idRef.current = d.id;
          onChangedRef.current();
        } else await mailApi.updateDraft(idRef.current, fields);
        setSaveState("saved");
        setError(null);
      } catch (e) {
        dirty.current = true;
        setSaveState("error");
        setError(msg(e));
      }
      return idRef.current;
    });
    return chain.current;
  }, [seed.conversationId, seed.mode, seed.inReplyTo]);

  useEffect(() => {
    if (!touched.current) return;
    const t = setTimeout(() => void save(), 900);
    return () => clearTimeout(t);
  }, [to, cc, showCc, subject, body, aiAssisted, save]);
  useEffect(() => { if (seed.mode !== "new") bodyRef.current?.focus(); }, [seed.mode]);
  // Leaving the screen mid-sentence must not lose the last edits: flush them when the editor goes away.
  useEffect(() => () => { if (dirty.current) void save(); }, [save]);
  const edit = <T,>(set: (v: T) => void) => (v: T) => { touched.current = true; dirty.current = true; set(v); };

  const close = async () => {
    if (touched.current) await save();
    if (idRef.current && !latest.current.body.trim() && latest.current.to.length === 0) {
      await mailApi.discardDraft(idRef.current).catch(() => undefined); // an empty draft is not worth keeping
      onChanged();
    }
    onClose();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (toList.length === 0) return setError("Add at least one recipient.");
    if (badAddress) return setError(`“${badAddress}” is not an email address.`);
    if (!body.trim()) return setError("Write a message first.");
    setError(null);
    setConfirmSend(true);
  };
  const send = async () => {
    setBusy(true);
    try {
      touched.current = true;
      const id = await save();
      if (!id) throw new Error("The draft could not be saved.");
      const r = await mailApi.send(id);
      setConfirmSend(false);
      push("ok", "Added to the outbox. It has not been delivered: email sending is not connected.");
      onSent(r);
    } catch (e) {
      setError(msg(e));
      push("bad", msg(e));
    } finally { setBusy(false); }
  };
  const discard = async () => {
    setBusy(true);
    discarded.current = true;
    dirty.current = false;
    try {
      await chain.current; // let an in-flight save finish so its draft is the one deleted
      if (idRef.current) await mailApi.discardDraft(idRef.current);
      push("info", "Draft discarded.");
      onClose();
      if (onDiscarded) onDiscarded(); else onChanged();
    } catch (e) { discarded.current = false; push("bad", msg(e)); } finally { setBusy(false); setConfirmDiscard(false); }
  };
  const replaceBody = (text: string) => { setUndo(body); touched.current = true; dirty.current = true; setBody(text); setPending(null); bodyRef.current?.focus(); };
  const useSuggestion = (s: MailSuggestion) => (body.trim() ? setPending(s) : replaceBody(s.body));
  const runAi = async (improve: boolean) => {
    setAiBusy(true);
    setAiWarnings([]);
    try {
      const r = await mailApi.aiDraft({ conversationId: seed.mode === "new" ? null : seed.conversationId, instruction, currentText: improve ? body : "" });
      replaceBody(r.text);
      setAiAssisted(true);
      setAiWarnings(r.warnings);
      push(r.warnings.length ? "warn" : "info", r.warnings.length ? "AI draft ready – check the warnings before you use it." : "AI draft ready. Review it before adding it to the outbox.");
    } catch (e) { push("bad", msg(e)); } finally { setAiBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${subject ? `Subject: ${subject}\n\n` : ""}${body}`); push("ok", "Message copied. Paste it into your mail client to send it."); }
    catch { push("bad", "Copying was blocked by the browser. Select the text and copy it instead."); }
  };

  const ai = meta?.aiDrafting;
  const showAi = seed.mode !== "forward";
  const showSuggestions = suggestions.length > 0 && (seed.mode === "reply" || seed.mode === "replyAll");
  const saveText = saveState === "saving" ? "Saving…" : saveState === "saved" ? "Draft saved" : saveState === "error" ? "Not saved" : "";

  return (
    <>
    <form className="composer" onSubmit={submit} aria-label={MODE_LABEL[seed.mode]}>
      <header className="composer-h">
        <Icon name={MODE_ICON[seed.mode]} size={16} />
        <b>{MODE_LABEL[seed.mode]}</b>
        {aiAssisted && <span className="chip ai">AI-assisted</span>}
        <span className="spacer" />
        <span className={`xs ${saveState === "error" ? "is-bad" : "faint"}`} aria-live="polite">{saveText}</span>
        <button type="button" className="icon-btn sm" onClick={() => void close()} aria-label="Close the editor (the draft is kept)" title="Close (the draft is kept)"><Icon name="x" size={15} /></button>
      </header>

      <div className="cfield">
        <label htmlFor={`${seed.key}-to`}>To</label>
        <input id={`${seed.key}-to`} value={to} onChange={(e) => edit(setTo)(e.target.value)} placeholder="name@company.com" autoComplete="off" spellCheck={false}
          aria-invalid={!!badAddress && toList.includes(badAddress)} />
        {!showCc && <button type="button" className="linkish" onClick={() => setShowCc(true)}>Cc</button>}
      </div>
      {showCc && (
        <div className="cfield">
          <label htmlFor={`${seed.key}-cc`}>Cc</label>
          <input id={`${seed.key}-cc`} value={cc} onChange={(e) => edit(setCc)(e.target.value)} placeholder="Optional" autoComplete="off" spellCheck={false} />
        </div>
      )}
      <div className="cfield">
        <label htmlFor={`${seed.key}-subject`}>Subject</label>
        <input id={`${seed.key}-subject`} value={subject} onChange={(e) => edit(setSubject)(e.target.value)} />
      </div>

      {(showSuggestions || showAi) && (
        <div className="cassist">
          {showSuggestions && (
            <div className="csuggest" role="group" aria-label="Suggested replies">
              <span className="cassist-l"><Icon name="list" size={14} />Suggested</span>
              {suggestions.map((s) => (
                <button key={s.id} type="button" className="cchip" onClick={() => useSuggestion(s)} title={`${s.basis}. Fills the editor; nothing is sent.`}>{s.label}</button>
              ))}
            </div>
          )}
          {pending && (
            <div className="cconfirm" role="alert">
              <span>Replace your text with “{pending.label}”?</span>
              <Button type="button" size="sm" onClick={() => replaceBody(pending.body)}>Replace</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setPending(null)}>Keep mine</Button>
            </div>
          )}
          {showAi && (
            <div className={`cai ${ai?.available ? "" : "off"}`}>
              <span className="cassist-l"><Icon name="sparkle" size={14} />AI</span>
              <input value={instruction} onChange={(e) => setInstruction(e.target.value)} disabled={!ai?.available || aiBusy}
                placeholder={ai?.available ? "What should it say? e.g. ask for the delivery address" : "AI drafting is off"} aria-label="Instruction for the AI draft"
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (ai?.available) void runAi(false); } }} />
              <Button type="button" size="sm" onClick={() => void runAi(false)} disabled={!ai?.available} loading={aiBusy}>Draft with AI</Button>
              {body.trim() && <Button type="button" size="sm" variant="ghost" onClick={() => void runAi(true)} disabled={!ai?.available || aiBusy}>Improve my text</Button>}
              {ai && !ai.available && <p className="cai-why">{ai.reason}</p>}
            </div>
          )}
        </div>
      )}
      {aiWarnings.length > 0 && (
        <ul className="cwarn" role="alert" aria-label="Checks on the AI draft">
          {aiWarnings.map((w) => <li key={w}><Icon name="alert" size={14} />{w}</li>)}
        </ul>
      )}

      <textarea ref={bodyRef} className="cbody" value={body} onChange={(e) => edit(setBody)(e.target.value)} aria-label="Message"
        rows={Math.min(22, Math.max(8, body.split("\n").length + 1))} placeholder="Write your message" />
      {undo !== null && <div className="cundo"><button type="button" className="linkish" onClick={() => { const prev = undo; setUndo(null); touched.current = true; dirty.current = true; setBody(prev); }}><Icon name="undo" size={13} />Undo the replacement</button></div>}
      {error && <p className="cerr" role="alert"><Icon name="alert" size={14} />{error}</p>}

      <footer className="composer-f">
        <p className="cnote"><Icon name="info" size={14} />Email delivery isn't connected: messages stay in the outbox and do not reach the customer.</p>
        <span className="spacer" />
        <Button type="button" variant="ghost" size="sm" onClick={() => (idRef.current || body.trim() ? setConfirmDiscard(true) : onClose())}>Discard</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => void copy()} disabled={!body.trim()}><Icon name="copy" size={14} />Copy</Button>
        <Button variant="primary" size="sm" type="submit" loading={busy}><Icon name="send" size={14} />Add to outbox</Button>
      </footer>
    </form>

      <Dialog open={confirmSend} title="Add this message to the outbox?" onClose={() => setConfirmSend(false)}
        footer={<><Button type="button" variant="ghost" onClick={() => setConfirmSend(false)}>Cancel</Button><Button type="button" variant="primary" onClick={() => void send()} loading={busy}>Add to outbox</Button></>}>
        <p className="muted">Email delivery is not connected in this pilot, so this message will <b>not</b> reach {toList.join(", ")}. It is kept in the outbox and recorded in the audit log. Copy the text into your mail client to send it.</p>
        {aiAssisted && <p className="muted">Parts of this message were written by AI. Check every date, reference and promise before you send it.</p>}
      </Dialog>
      <Dialog open={confirmDiscard} title="Discard this draft?" onClose={() => setConfirmDiscard(false)}
        footer={<><Button type="button" variant="ghost" onClick={() => setConfirmDiscard(false)}>Keep it</Button><Button type="button" variant="danger" onClick={() => void discard()} loading={busy}>Discard</Button></>}>
        <p className="muted">The draft is deleted. This can't be undone.</p>
      </Dialog>
    </>
  );
}
