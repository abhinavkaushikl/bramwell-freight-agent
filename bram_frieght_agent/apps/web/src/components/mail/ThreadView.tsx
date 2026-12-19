import { useEffect, useMemo, useRef, useState } from "react";
import type { ComposeMode, MailConversationDetail, MailDraft, MailMessage, MailMeta, MailSendResult } from "@bf/shared";
import { STATE_LABELS } from "@bf/shared";
import { Icon } from "../Icon.tsx";
import { Button, EmptyState, ErrorState, Skeleton, STATE_TONE } from "../ui.tsx";
import { Composer, type ComposeSeed } from "./Composer.tsx";
import { MODE_LABEL, emailOf, fmtFull, fmtWhen, forwardBlock, fwSubject, initial, nameOf, reSubject } from "./mailFormat.ts";

const tone = (s: keyof typeof STATE_TONE) => `var(--${STATE_TONE[s] === "muted" ? "text-3" : STATE_TONE[s]})`;
const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];

/** The message a reply answers: the newest one from the customer, else the newest real message. */
function targetOf(d: MailConversationDetail): MailMessage | null {
  const real = d.messages.filter((m) => m.kind !== "draft");
  return [...real].reverse().find((m) => m.direction === "in") ?? real.at(-1) ?? null;
}

export function seedFor(mode: ComposeMode, d: MailConversationDetail, target: MailMessage | null = targetOf(d)): ComposeSeed {
  const key = `${mode}-${Date.now()}`;
  const existing = d.messages.find((m) => m.kind === "draft" && m.mode === mode);
  if (existing) return seedFromDraft(existing, d.summary.id);
  const desk = d.deskAddress ?? "";
  const t = target;
  if (!t) return { key, mode, conversationId: d.summary.id, inReplyTo: null, to: [], cc: [], subject: d.summary.subject, body: "" };
  const replyTo = t.direction === "in" ? [emailOf(t.from)] : t.to;
  if (mode === "forward") return { key, mode, conversationId: d.summary.id, inReplyTo: t.emailId, to: [], cc: [], subject: fwSubject(t.subject), body: forwardBlock(t) };
  const cc = mode === "replyAll" ? uniq([...t.to, ...t.cc].map(emailOf)).filter((a) => a !== desk && !replyTo.includes(a)) : [];
  return { key, mode, conversationId: d.summary.id, inReplyTo: t.emailId, to: replyTo, cc, subject: reSubject(t.subject), body: "" };
}

export function seedFromDraft(m: MailMessage, conversationId: string): ComposeSeed {
  const draft: MailDraft = {
    id: m.id, conversationId, status: "draft", mode: m.mode ?? "reply", inReplyTo: m.emailId, from: m.from, to: m.to, cc: m.cc, subject: m.subject, body: m.body,
    aiAssisted: m.aiAssisted, author: m.author ?? "", createdAt: m.date ?? "", updatedAt: m.date ?? "", sentAt: null,
  };
  return { key: `draft-${m.id}`, mode: draft.mode, conversationId, inReplyTo: draft.inReplyTo, to: draft.to, cc: draft.cc, subject: draft.subject, body: draft.body, draft };
}

function Message({ m, open, onToggle, onReply, onForward, onResume, editing }: {
  m: MailMessage; open: boolean; onToggle: () => void; onReply: () => void; onForward: () => void; onResume: () => void; editing: boolean;
}) {
  const addr = emailOf(m.from), name = nameOf(m.from);
  if (m.kind === "draft") {
    return (
      <article className="mmsg draft">
        <div className="mmsg-h static">
          <span className="mavatar out" aria-hidden="true"><Icon name="compose" size={14} /></span>
          <span className="mmsg-who"><b>Draft · {MODE_LABEL[m.mode ?? "reply"]}</b><span className="mmsg-snip">{m.body.replace(/\s+/g, " ").trim() || "Empty draft"}</span></span>
          <span className="mmsg-meta">{m.aiAssisted && <span className="chip ai">AI-assisted</span>}<span>Saved {fmtWhen(m.date)}</span></span>
        </div>
        {!editing && <div className="mmsg-acts"><Button type="button" size="sm" onClick={onResume}><Icon name="compose" size={13} />Continue editing</Button></div>}
      </article>
    );
  }
  return (
    <article className={`mmsg ${m.direction} ${m.kind} ${open ? "open" : ""}`}>
      <button type="button" className="mmsg-h" aria-expanded={open} onClick={onToggle}>
        <span className={`mavatar ${m.direction}`} aria-hidden="true">{initial(m.from)}</span>
        <span className="mmsg-who">
          <b>{name}</b>{name.toLowerCase() !== addr && <span className="faint xs"> {addr}</span>}
          {open
            ? (m.to.length > 0 || m.cc.length > 0) && <span className="mmsg-to">{m.to.length ? `To ${m.to.join(", ")}` : ""}{m.cc.length ? `${m.to.length ? " · " : ""}Cc ${m.cc.join(", ")}` : ""}</span>
            : <span className="mmsg-snip">{m.body.replace(/\s+/g, " ").trim() || "No text"}</span>}
        </span>
        <span className="mmsg-meta">
          {m.kind === "quoted" && <span className="chip" title="This message was not received on its own: it is quoted inside a later email.">Quoted earlier</span>}
          {m.kind === "outbox" && <span className="chip warn" title="Email delivery is not connected: this message has not been sent to the customer.">In outbox · not delivered</span>}
          {m.aiAssisted && <span className="chip ai">AI-assisted</span>}
          {m.attachments.length > 0 && <Icon name="clip" size={13} label={`${m.attachments.length} attachment${m.attachments.length > 1 ? "s" : ""}`} />}
          <time dateTime={m.date ?? undefined} title={fmtFull(m)}>{open ? fmtFull(m) : fmtWhen(m.date) || m.dateText}</time>
          <Icon name="chevron" size={14} />
        </span>
      </button>
      {open && (
        <div className="mmsg-b">
          <div className="mmsg-body">{m.body.trim() || <span className="faint">No text in this message.</span>}</div>
          {m.attachments.length > 0 && (
            <ul className="matts" aria-label="Attachments">
              {m.attachments.map((a) => (
                <li key={a.name}>
                  {a.available && a.url
                    ? <a className="matt" href={a.url} target="_blank" rel="noreferrer"><Icon name={a.mediaType?.startsWith("image/") ? "scan" : "doc"} size={15} /><span>{a.name}</span>{a.mediaType && <span className="faint xs">{a.mediaType.split("/")[1]?.toUpperCase()}</span>}</a>
                    : <span className="matt missing" title="The file named in the email was not found in the inbox."><Icon name="alert" size={15} /><span>{a.name}</span><span className="xs">missing</span></span>}
                </li>
              ))}
            </ul>
          )}
          {m.kind === "outbox" && m.author && <p className="xs faint mmsg-by">Added to the outbox by {m.author} · not delivered</p>}
          {m.kind !== "outbox" && (
            <div className="mmsg-acts">
              <Button type="button" size="sm" variant="ghost" onClick={onReply}><Icon name="reply" size={13} />Reply</Button>
              <Button type="button" size="sm" variant="ghost" onClick={onForward}><Icon name="forward" size={13} />Forward</Button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export function ThreadView({ detail, loading, error, meta, compose, onCompose, onFlag, onChanged, onSent, onBack, onRetry }: {
  detail: MailConversationDetail | null; loading: boolean; error: string | null; meta: MailMeta | null; compose: ComposeSeed | null;
  onCompose: (s: ComposeSeed | null) => void; onFlag: (f: { read?: boolean; starred?: boolean; archived?: boolean }) => void;
  onChanged: () => void; onSent: (r: MailSendResult) => void; onBack: () => void; onRetry: () => void;
}) {
  const real = useMemo(() => detail?.messages.filter((m) => m.kind !== "draft") ?? [], [detail]);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const composerRef = useRef<HTMLDivElement>(null);
  const convId = detail?.summary.id ?? null;
  const lastId = real.at(-1)?.id ?? null;
  useEffect(() => { setOpen(new Set(lastId ? [lastId] : [])); }, [convId, lastId]);
  useEffect(() => { if (compose) composerRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [compose?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error && !detail) return <div className="mdetail-pad"><ErrorState message={error} /><button type="button" className="linkish" onClick={onRetry}>Try again</button></div>;
  if (!detail) return loading
    ? <div className="mdetail-pad" aria-busy="true"><Skeleton h={22} w="60%" /><div style={{ height: 12 }} /><Skeleton h={14} w="40%" /><div style={{ height: 28 }} /><Skeleton h={120} /></div>
    : <EmptyState icon="mail" title="Select a conversation">Choose an email on the left to read the whole thread and reply.</EmptyState>;

  const s = detail.summary;
  const allOpen = real.length > 0 && real.every((m) => open.has(m.id));
  const start = (mode: ComposeMode, target?: MailMessage) => onCompose(seedFor(mode, detail, target));
  return (
    <div className={`mthread ${loading ? "is-stale" : ""}`}>
      <header className="mthread-h">
        <div className="mthread-top">
          <button type="button" className="icon-btn mback" onClick={onBack} aria-label="Back to the conversation list"><Icon name="arrow" size={16} /></button>
          <div className="mthread-title">
            <h2>{s.subject}</h2>
            <p className="mthread-sub">{s.company}{s.counterparty && s.counterparty !== s.company ? ` · ${s.counterparty}` : ""} · {s.messageCount} message{s.messageCount === 1 ? "" : "s"}</p>
          </div>
          <div className="mthread-icons">
            <button type="button" className={`icon-btn ${s.starred ? "is-on" : ""}`} aria-pressed={s.starred} onClick={() => onFlag({ starred: !s.starred })} aria-label={s.starred ? "Unstar" : "Star"} title={s.starred ? "Unstar" : "Star"}><Icon name="star" size={16} /></button>
            <button type="button" className="icon-btn" onClick={() => onFlag({ read: false })} aria-label="Mark as unread" title="Mark as unread" disabled={s.unread}><Icon name="unread" size={16} /></button>
            <button type="button" className="icon-btn" onClick={() => onFlag({ archived: !s.archived })} aria-label={s.archived ? "Move to inbox" : "Archive"} title={s.archived ? "Move to inbox" : "Archive"}><Icon name={s.archived ? "inbox" : "archive"} size={16} /></button>
          </div>
        </div>
        {s.bookings.length > 0 && (
            <div className="mbooks" aria-label="Linked booking requests">
              {s.bookings.map((b) => (
                <a key={b.requestId} className="mbook" href={`#/command/${encodeURIComponent(b.requestId)}`} style={{ ["--tone" as string]: tone(b.state) }}
                  title="Open this booking request in the Command Centre"
                  aria-label={`${b.total > 1 ? `Shipment ${b.index} of ${b.total}` : b.state === "NOT_A_BOOKING" ? "Request" : "Booking request"}: ${STATE_LABELS[b.state]}${b.routegridBookingId ? `, RouteGrid ${b.routegridBookingId}` : ""}. Open in the Command Centre`}>
                  <i aria-hidden="true" />{b.total > 1 ? `Shipment ${b.index} of ${b.total}` : b.state === "NOT_A_BOOKING" ? "Request" : "Booking request"} · {STATE_LABELS[b.state]}
                  {b.routegridBookingId && <span className="mono">{b.routegridBookingId}</span>}
                  <Icon name="arrow" size={12} />
                </a>
              ))}
            </div>
        )}
        {real.length > 0 && (
          <div className="mthread-acts" role="toolbar" aria-label="Reply">
            <Button type="button" size="sm" onClick={() => start("reply")}><Icon name="reply" size={14} />Reply</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => start("replyAll")}><Icon name="replyAll" size={14} />Reply all</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => start("forward")}><Icon name="forward" size={14} />Forward</Button>
          </div>
        )}
      </header>

      <div className="mthread-scroll">
        {real.length > 1 && (
          <div className="mthread-tools">
            <span className="xs faint">Conversation history, oldest first</span>
            <button type="button" className="linkish" onClick={() => setOpen(allOpen ? new Set(lastId ? [lastId] : []) : new Set(real.map((m) => m.id)))}>{allOpen ? "Collapse earlier messages" : "Expand all"}</button>
          </div>
        )}
        <div className="mmsgs">
          {detail.messages.filter((m) => !(m.kind === "draft" && compose && (compose.draft?.id === m.id || (m.mode ?? "reply") === compose.mode))).map((m) => (
            <Message key={m.id} m={m} open={open.has(m.id)} editing={false}
              onToggle={() => setOpen((o) => { const n = new Set(o); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })}
              onReply={() => start("reply", m)} onForward={() => start("forward", m)} onResume={() => onCompose(seedFromDraft(m, s.id))} />
          ))}
        </div>
        {compose && (
          <div ref={composerRef} className="mcompose-wrap">
            <Composer key={compose.key} seed={compose} meta={meta} suggestions={detail.suggestions} onClose={() => onCompose(null)} onChanged={onChanged} onSent={onSent}
              onDiscarded={() => { if (real.length === 0) onBack(); else onChanged(); }} />
          </div>
        )}
      </div>
    </div>
  );
}
