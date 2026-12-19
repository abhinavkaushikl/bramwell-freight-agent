import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { STATE_LABELS, type BookingRequest } from "@bf/shared";
import { useData } from "../hooks/useData.tsx";
import { useAuth } from "../hooks/useAuth.tsx";
import { useSession } from "../hooks/useSession.tsx";
import { useSearch } from "../hooks/useSearch.ts";
import { usePersistentState } from "../hooks/usePersistentState.ts";
import { go } from "../hooks/useRoute.ts";
import { isException, isWaiting } from "../lib.ts";
import { item, page } from "../motion.ts";
import { Icon } from "../components/Icon.tsx";
import { Button, EmptyState, Skeleton, STATE_TONE } from "../components/ui.tsx";
import { BookingPanel } from "../components/workspace/BookingPanel.tsx";
import { attentionFlags, fieldValue, loadLabel, routeLabel, shortRef } from "../components/workspace/format.ts";

type Filter = "all" | "waiting" | "confirmed" | "exceptions";
type Sort = "priority" | "recent" | "customer";
const CLOSED = ["CONFIRMED", "ALREADY_BOOKED", "CLOSED", "NOT_A_BOOKING"];
const rank = (r: BookingRequest) => (isException(r) ? 0 : isWaiting(r) && r.state !== "NOT_A_BOOKING" ? 1 : CLOSED.includes(r.state) ? 3 : 2);

function greeting(name: string | null) {
  const h = new Date().getHours();
  return `${h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"}${name ? `, ${name}` : ""}`;
}

export default function CommandCentre({ selected }: { selected: string | null }) {
  const { requests, loading, runBatch, batchRunning, config } = useData();
  const { user } = useSession();
  const auth = useAuth();
  const [q, setQ] = useSearch();
  const [filter, setFilter] = usePersistentState<Filter>("bf.ws.filter", "all");
  const [sort, setSort] = usePersistentState<Sort>("bf.ws.sort", "priority");
  const [mobileDetail, setMobileDetail] = useState(false);

  const k = useMemo(() => ({
    total: requests.length,
    waiting: requests.filter(isWaiting).length,
    confirmed: requests.filter((r) => r.state === "CONFIRMED").length,
    exceptions: requests.filter(isException).length,
  }), [requests]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const match = (r: BookingRequest) => !needle || [r.id, r.emailId, r.account?.companyName, r.account?.accountId, r.routegrid.bookingId, routeLabel(r), fieldValue(r, "po_number"), fieldValue(r, "cargo_description"), fieldValue(r, "pickup_address"), fieldValue(r, "delivery_address"), STATE_LABELS[r.state]]
      .some((x) => x?.toLowerCase().includes(needle));
    const pass = (r: BookingRequest) => filter === "all" || (filter === "waiting" ? isWaiting(r) : filter === "confirmed" ? r.state === "CONFIRMED" : isException(r));
    const out = requests.filter((r) => pass(r) && match(r));
    out.sort((a, b) => sort === "customer" ? (a.account?.companyName ?? "~").localeCompare(b.account?.companyName ?? "~")
      : sort === "recent" ? b.updatedAt.localeCompare(a.updatedAt) : rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt));
    return out;
  }, [requests, q, filter, sort]);

  const activeId = selected && requests.some((r) => r.id === selected) ? selected : list[0]?.id ?? null;
  const open = (id: string) => { go("command", id); setMobileDetail(true); };
  const STATS: { id: Filter; label: string; value: number; tone: string }[] = [
    { id: "all", label: "Total requests", value: k.total, tone: "neutral" },
    { id: "waiting", label: "Waiting for you", value: k.waiting, tone: "warn" },
    { id: "confirmed", label: "Confirmed", value: k.confirmed, tone: "ok" },
    { id: "exceptions", label: "Exceptions", value: k.exceptions, tone: "bad" },
  ];

  return (
    <motion.div className="page cc" variants={page} initial="initial" animate="enter">
      <motion.header variants={item} className="cc-head">
        <div>
          <div className="cc-greet">{greeting(auth.user ?? user)} · {new Date().toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" })}</div>
          <h1>Command Centre</h1>
          <p>AI-powered booking operations for global freight.</p>
        </div>
        <Button variant="primary" loading={batchRunning} onClick={runBatch}><Icon name="play" size={13} />{batchRunning ? (config?.readerMode === "live" ? "Claude is reading the inbox…" : "Reading the inbox…") : "Run morning batch"}</Button>
      </motion.header>

      <motion.div variants={item} className="stats" role="group" aria-label="Filter by status">
        {STATS.map((s) => (
          <button key={s.id} className={`stat ${s.tone}`} aria-pressed={filter === s.id} onClick={() => setFilter(s.id)}>
            <span className="stat-v">{loading ? "–" : s.value}</span><span className="stat-l"><i aria-hidden />{s.label}</span>
            {filter === s.id && <motion.span layoutId="stat-sel" className="stat-sel" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
          </button>
        ))}
      </motion.div>

      <motion.div variants={item} className={`ws${mobileDetail ? " show-detail" : ""}`}>
        <aside className="ws-list" aria-label="Booking requests">
          <div className="ws-tools">
            <label className="search inline"><Icon name="search" size={14} /><span className="sr-only">Filter the list</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search requests" />
              {q && <button className="icon-btn sm" aria-label="Clear search" onClick={() => setQ("")}><Icon name="x" size={12} /></button>}
            </label>
            <label className="sort"><Icon name="sort" size={14} /><span className="sr-only">Sort by</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">
                <option value="priority">Priority</option><option value="recent">Recently updated</option><option value="customer">Customer</option>
              </select>
            </label>
          </div>
          <div className="ws-count xs faint">{list.length} {list.length === 1 ? "request" : "requests"}{filter !== "all" ? ` · ${STATS.find((s) => s.id === filter)!.label.toLowerCase()}` : ""}{q ? ` · “${q}”` : ""}</div>
          <div className="ws-items" role="listbox" aria-label="Requests" aria-activedescendant={activeId ? `req-${activeId}` : undefined}>
            {loading ? [0, 1, 2, 3, 4].map((i) => <div key={i} className="req skeleton-req"><Skeleton h={10} w={90} /><Skeleton h={14} w="70%" /><Skeleton h={10} w="85%" /></div>)
              : requests.length === 0 ? <EmptyState icon="inbox" title="Inbox not read yet">Run the morning batch: the AI reads every email and prepares bookings for your approval.</EmptyState>
              : list.length === 0 ? <EmptyState icon="search" title="Nothing matches">{q ? <button className="btn sm" onClick={() => setQ("")}>Clear search</button> : <button className="btn sm" onClick={() => setFilter("all")}>Show all</button>}</EmptyState>
              : (
                <AnimatePresence initial={false}>
                  {list.map((r) => {
                    const flags = attentionFlags(r).filter((f) => f.tone !== "info").slice(0, 2);
                    return (
                      <motion.button layout="position" key={r.id} id={`req-${r.id}`} role="option" aria-selected={r.id === activeId} className={`req${r.id === activeId ? " on" : ""}`} onClick={() => open(r.id)}
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <span className="req-top"><span className="mono xs faint">{shortRef(r)}</span><span className={`req-state tone-${STATE_TONE[r.state]}`}><i />{STATE_LABELS[r.state]}</span></span>
                        <span className="req-name">{r.account?.companyName ?? (r.isBooking ? "Customer not matched" : "Not a booking")}</span>
                        <span className="req-sub">{r.isBooking ? <>{loadLabel(r) ?? "Load details missing"}<br /><Icon name="route" size={12} /> {routeLabel(r)}</> : r.nonBookingType ?? "Informational email"}</span>
                        {flags.length > 0 && <span className="req-flags">{flags.map((f) => <span key={f.key} className={`flag sm ${f.tone}`}>{f.label}</span>)}</span>}
                      </motion.button>
                    );
                  })}
                </AnimatePresence>
              )}
          </div>
        </aside>
        <section className="ws-detail" aria-label="Booking details">
          {activeId ? <BookingPanel id={activeId} onBack={() => setMobileDetail(false)} /> : <div className="panel panel-pad"><EmptyState icon="list" title={loading ? "Loading…" : "Select a request"}>Pick a booking request on the left to see its email, the AI analysis and what to do next.</EmptyState></div>}
        </section>
      </motion.div>
    </motion.div>
  );
}
