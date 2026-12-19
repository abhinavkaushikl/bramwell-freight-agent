import { useCallback, useEffect, useRef, useState } from "react";
import type { MailConversationDetail, MailConversationSummary, MailFilter, MailFolder, MailListResponse, MailMeta, MailSendResult, MailSort } from "@bf/shared";
import { mailApi } from "../api.ts";
import { Icon } from "../components/Icon.tsx";
import { useToast } from "../components/Toast.tsx";
import { Button } from "../components/ui.tsx";
import { Composer, type ComposeSeed } from "../components/mail/Composer.tsx";
import { ConversationList } from "../components/mail/ConversationList.tsx";
import { ThreadView } from "../components/mail/ThreadView.tsx";
import { FOLDERS } from "../components/mail/mailFormat.ts";
import { go } from "../hooks/useRoute.ts";
import { usePersistentState } from "../hooks/usePersistentState.ts";

type Flags = { read?: boolean; starred?: boolean; archived?: boolean };
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

function useDebounced<T>(v: T, ms: number): T {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

/**
 * Communication Centre: the dispatch inbox as conversations (folders · list · thread), linked to booking requests.
 * Replies are drafted here and added to the outbox; email delivery is not connected, and the page says so.
 */
export default function CommunicationCentre({ selected }: { selected: string | null }) {
  const { push } = useToast();
  const [folder, setFolder] = usePersistentState<MailFolder>("bf.mail.folder", "inbox");
  const [sort, setSort] = usePersistentState<MailSort>("bf.mail.sort", "newest");
  const [filter, setFilter] = useState<MailFilter>("all");
  const [query, setQuery] = useState("");
  const q = useDebounced(query.trim(), 200);
  const [list, setList] = useState<MailListResponse | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [meta, setMeta] = useState<MailMeta | null>(null);
  const [detail, setDetail] = useState<MailConversationDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [compose, setCompose] = useState<ComposeSeed | null>(null);
  const [listTick, setListTick] = useState(0);
  const [detailTick, setDetailTick] = useState(0);
  const listSeq = useRef(0), detailSeq = useRef(0), autoRead = useRef<string | null>(null);
  const refreshList = useCallback(() => setListTick((t) => t + 1), []);
  const refreshAll = useCallback(() => { setListTick((t) => t + 1); setDetailTick((t) => t + 1); }, []);

  useEffect(() => { mailApi.meta().then(setMeta).catch(() => setMeta(null)); }, []);
  useEffect(() => {
    const on = () => { if (document.visibilityState === "visible") refreshList(); };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [refreshList]);

  useEffect(() => {
    const n = ++listSeq.current;
    setListLoading(true);
    mailApi.list({ folder, filter, sort, q })
      .then((r) => { if (n === listSeq.current) { setList(r); setListError(null); } })
      .catch((e) => { if (n === listSeq.current) setListError(msg(e)); })
      .finally(() => { if (n === listSeq.current) setListLoading(false); });
  }, [folder, filter, sort, q, listTick]);

  // The open conversation stays on screen while it reloads; another conversation starts empty.
  useEffect(() => {
    autoRead.current = autoRead.current === selected ? autoRead.current : null;
    if (!selected) { setDetail(null); setDetailError(null); setDetailLoading(false); return; }
    const n = ++detailSeq.current;
    setDetailLoading(true);
    setDetail((d) => (d?.summary.id === selected ? d : null));
    mailApi.conversation(selected)
      .then((d) => { if (n === detailSeq.current) { setDetail(d); setDetailError(null); } })
      .catch((e) => { if (n === detailSeq.current) { setDetail(null); setDetailError(msg(e)); } })
      .finally(() => { if (n === detailSeq.current) setDetailLoading(false); });
  }, [selected, detailTick]);

  // A reply composer belongs to its conversation; a new message stays open until it is closed or sent.
  useEffect(() => { setCompose((c) => (c && c.conversationId !== null && c.conversationId !== selected ? null : c)); }, [selected]);

  const applySummary = useCallback((s: MailConversationSummary) => {
    setDetail((d) => (d && d.summary.id === s.id ? { ...d, summary: s } : d));
    setList((l) => l && { ...l, items: l.items.map((x) => (x.id === s.id ? s : x)) });
  }, []);

  // Opening a conversation marks it read, once per opening; "Mark as unread" afterwards is respected.
  useEffect(() => {
    if (!detail || detail.summary.id !== selected || autoRead.current === detail.summary.id) return;
    autoRead.current = detail.summary.id;
    if (detail.summary.unread) mailApi.flag(detail.summary.id, { read: true }).then((s) => { applySummary(s); refreshList(); }).catch(() => undefined);
  }, [detail, selected, applySummary, refreshList]);

  const flag = async (id: string, f: Flags) => {
    try {
      applySummary(await mailApi.flag(id, f));
      refreshList();
      if (f.archived !== undefined) push("info", f.archived ? "Conversation archived." : "Conversation moved back to the inbox.");
    } catch (e) { push("bad", msg(e)); }
  };
  const open = (id: string) => {
    if (compose && compose.conversationId === null) setCompose(null); // the new message is saved to Drafts as it closes
    go("mail", id);
  };
  const startNew = () => setCompose({ key: `new-${Date.now()}`, mode: "new", conversationId: null, inReplyTo: null, to: [], cc: [], subject: "", body: "" });
  const onSent = (r: MailSendResult) => {
    setCompose(null);
    refreshAll();
    if (r.message.conversationId !== selected) go("mail", r.message.conversationId);
  };
  const newOpen = compose !== null && compose.conversationId === null;
  const counts = list?.counts;

  return (
    <div className="page mail">
      <div className="page-head mail-head">
        <div>
          <h1>Communication Centre</h1>
          <p>Customer emails from the dispatch inbox, grouped into conversations and linked to their booking requests. Draft replies here; a dispatcher decides what is sent.</p>
        </div>
        <Button type="button" variant="ghost" onClick={refreshAll} aria-label="Refresh conversations"><Icon name="refresh" size={15} />Refresh</Button>
      </div>

      <div className="mail-note" role="note">
        <Icon name="info" size={15} />
        <span><b>Outbox only.</b> {meta?.deliveryNote ?? "Email delivery is not connected in this pilot. Messages added to the outbox are not sent to the customer."} Copy a message into your mail client to send it.</span>
      </div>

      <div className={`mail-grid ${selected || newOpen ? "has-detail" : ""}`}>
        <nav className="mfolders" aria-label="Mail folders">
          <Button type="button" variant="primary" className="mcompose-btn" onClick={startNew} aria-label="New message"><Icon name="compose" size={15} /><span>New message</span></Button>
          <ul>
            {FOLDERS.map((f) => (
              <li key={f.id}>
                <button type="button" className="mfolder" aria-current={folder === f.id ? "page" : undefined} onClick={() => setFolder(f.id)} title={f.label}>
                  <Icon name={f.icon} size={16} />
                  <span className="mfolder-l">{f.label}</span>
                  {counts && counts[f.id] > 0 && <span className="mfolder-n" aria-label={`${counts[f.id]} conversations`}>{counts[f.id]}</span>}
                </button>
              </li>
            ))}
          </ul>
          <div className="mfolders-foot">
            <span className="xs faint">Desk address</span>
            <span className="xs mono" title={meta?.deskAddress ? undefined : "Set MAIL_FROM_ADDRESS, or it is learnt from the To: header of inbound mail"}>{meta?.deskAddress ?? "Not set (MAIL_FROM_ADDRESS)"}</span>
            <span className={`mai-state ${meta?.aiDrafting.available ? "on" : ""}`} title={meta?.aiDrafting.reason ?? undefined}>
              <i aria-hidden="true" />AI drafting {meta?.aiDrafting.available ? "on" : "off"}
            </span>
          </div>
        </nav>

        <ConversationList folder={folder} items={list?.items ?? null} loading={listLoading} error={listError} selected={selected} onSelect={open}
          query={query} onQuery={setQuery} filter={filter} onFilter={setFilter} sort={sort} onSort={setSort}
          onFlag={(c, f) => void flag(c.id, f)} onRetry={refreshList} />

        <section className="mdetail" aria-label={newOpen ? "New message" : "Conversation"}>
          {newOpen ? (
            <div className="mthread">
              <header className="mthread-h">
                <button type="button" className="icon-btn mback" onClick={() => setCompose(null)} aria-label="Back to the conversation list"><Icon name="arrow" size={16} /></button>
                <div className="mthread-title">
                  <h2>New message</h2>
                  <p className="mthread-sub">Saved to Drafts as you write. Adding it to the outbox does not send it.</p>
                </div>
              </header>
              <div className="mthread-scroll">
                <Composer key={compose.key} seed={compose} meta={meta} suggestions={[]} onClose={() => setCompose(null)} onChanged={refreshList} onSent={onSent} />
              </div>
            </div>
          ) : (
            <ThreadView detail={detail} loading={detailLoading} error={detailError} meta={meta}
              compose={compose && detail && compose.conversationId === detail.summary.id ? compose : null}
              onCompose={setCompose} onFlag={(f) => detail && void flag(detail.summary.id, f)} onChanged={refreshAll} onSent={onSent}
              onBack={() => { go("mail"); refreshList(); }} onRetry={() => setDetailTick((t) => t + 1)} />
          )}
        </section>
      </div>
    </div>
  );
}
