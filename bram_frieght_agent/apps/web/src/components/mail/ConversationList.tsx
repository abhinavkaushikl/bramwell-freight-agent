import { useRef, type KeyboardEvent } from "react";
import type { MailConversationSummary, MailFilter, MailFolder, MailSort } from "@bf/shared";
import { STATE_LABELS } from "@bf/shared";
import { Icon } from "../Icon.tsx";
import { EmptyState, ErrorState, Skeleton, STATE_TONE } from "../ui.tsx";
import { FOLDERS, fmtWhen } from "./mailFormat.ts";

const FILTERS: { id: MailFilter; label: string }[] = [
  { id: "all", label: "All" }, { id: "unread", label: "Unread" }, { id: "booking", label: "Linked to a booking" }, { id: "attachments", label: "Attachments" },
];

export function ConversationList({
  folder, items, loading, error, selected, onSelect, query, onQuery, filter, onFilter, sort, onSort, onFlag, onRetry,
}: {
  folder: MailFolder; items: MailConversationSummary[] | null; loading: boolean; error: string | null; selected: string | null;
  onSelect: (id: string) => void; query: string; onQuery: (q: string) => void; filter: MailFilter; onFilter: (f: MailFilter) => void;
  sort: MailSort; onSort: (s: MailSort) => void; onFlag: (c: MailConversationSummary, f: { read?: boolean; starred?: boolean; archived?: boolean }) => void; onRetry: () => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const meta = FOLDERS.find((f) => f.id === folder)!;
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!items?.length || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
    e.preventDefault();
    const at = items.findIndex((c) => c.id === selected);
    const next = items[Math.min(items.length - 1, Math.max(0, at + (e.key === "ArrowDown" ? 1 : -1)))]!;
    onSelect(next.id);
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next.id)}"] .mrow-main`)?.focus());
  };
  return (
    <section className="mlist" aria-label={`${meta.label} conversations`}>
      <div className="mlist-tools">
        <label className="search inline">
          <Icon name="search" size={15} />
          <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Search mail, customers, references" aria-label="Search conversations" />
          {query && <button type="button" className="icon-btn sm" onClick={() => onQuery("")} aria-label="Clear search"><Icon name="x" size={13} /></button>}
        </label>
        <label className="sort" title="Sort conversations">
          <Icon name="sort" size={14} />
          <select value={sort} onChange={(e) => onSort(e.target.value as MailSort)} aria-label="Sort conversations">
            <option value="newest">Newest</option><option value="oldest">Oldest</option><option value="company">Customer</option>
          </select>
        </label>
      </div>
      <div className="mfilters" role="group" aria-label="Filter conversations">
        {FILTERS.map((f) => <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => onFilter(f.id)}>{f.label}</button>)}
      </div>
      <div className="mlist-count xs faint" aria-live="polite">{items ? `${items.length} conversation${items.length === 1 ? "" : "s"}` : " "}</div>
      <div className={`mlist-items ${loading && items ? "is-stale" : ""}`} ref={listRef} onKeyDown={onKey} role="list">
        {error && !items ? <div className="mpad"><ErrorState message={error} /><button type="button" className="linkish" onClick={onRetry}>Try again</button></div>
          : !items ? [0, 1, 2, 3, 4].map((k) => <div key={k} className="mrow skeleton-row"><Skeleton h={12} w="45%" /><Skeleton h={12} w="80%" /><Skeleton h={10} w="95%" /></div>)
          : items.length === 0 ? <EmptyState icon={meta.icon} title={query || filter !== "all" ? "Nothing matches" : `${meta.label} is empty`}>{query || filter !== "all" ? "Try another search or filter." : meta.empty}</EmptyState>
          : items.map((c) => (
            <div key={c.id} data-id={c.id} role="listitem" className={`mrow ${c.id === selected ? "on" : ""} ${c.unread ? "unread" : ""}`}>
              <button type="button" className="mrow-main" onClick={() => onSelect(c.id)} aria-current={c.id === selected ? "true" : undefined}
                aria-label={`${c.unread ? "Unread. " : ""}${c.company}: ${c.subject}`}>
                <span className="mrow-top">
                  {c.unread && <i className="mrow-dot" aria-hidden="true" />}
                  <span className="mrow-company">{c.company}</span>
                  <span className="mrow-time">{fmtWhen(c.lastAt)}</span>
                </span>
                <span className="mrow-subject">{c.subject}</span>
                <span className="mrow-preview">{c.preview || "No text"}</span>
                <span className="mrow-tags">
                  {c.status && <span className="req-state" style={{ ["--tone" as string]: `var(--${STATE_TONE[c.status] === "muted" ? "text-3" : STATE_TONE[c.status]})` }}><i />{STATE_LABELS[c.status]}</span>}
                  {c.bookings.filter((b) => b.routegridBookingId).map((b) => <span key={b.requestId} className="chip mono">{b.routegridBookingId}</span>)}
                  {c.hasAttachments && <span className="chip" title="Has attachments"><Icon name="clip" size={11} label="Attachments" /></span>}
                  {c.hasDraft && <span className="chip draft">Draft</span>}
                  {c.replied && <span className="chip">In outbox</span>}
                  {c.messageCount > 1 && <span className="chip" title={`${c.messageCount} messages`}>{c.messageCount}</span>}
                </span>
              </button>
              <span className="mrow-acts">
                <button type="button" className={`icon-btn sm ${c.starred ? "is-on" : ""}`} aria-pressed={c.starred} onClick={() => onFlag(c, { starred: !c.starred })} aria-label={c.starred ? "Unstar" : "Star"} title={c.starred ? "Unstar" : "Star"}>
                  <Icon name="star" size={14} />
                </button>
                <button type="button" className="icon-btn sm" onClick={() => onFlag(c, { read: c.unread })} aria-label={c.unread ? "Mark as read" : "Mark as unread"} title={c.unread ? "Mark as read" : "Mark as unread"}>
                  <Icon name={c.unread ? "check" : "unread"} size={14} />
                </button>
                <button type="button" className="icon-btn sm" onClick={() => onFlag(c, { archived: !c.archived })} aria-label={c.archived ? "Move to inbox" : "Archive"} title={c.archived ? "Move to inbox" : "Archive"}>
                  <Icon name={c.archived ? "inbox" : "archive"} size={14} />
                </button>
              </span>
            </div>
          ))}
      </div>
    </section>
  );
}
