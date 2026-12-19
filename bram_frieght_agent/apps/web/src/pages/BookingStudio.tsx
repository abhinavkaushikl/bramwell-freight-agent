import { useMemo, useState } from "react";
import type { BookingRequest } from "@bf/shared";
import { TERMINAL_STATES } from "@bf/shared";
import { useData } from "../hooks/useData.tsx";
import { go } from "../hooks/useRoute.ts";
import { RequestDetail } from "../components/RequestDetail.tsx";
import { Icon } from "../components/Icon.tsx";
import { EmptyState, Segmented, SkeletonList, StateBadge } from "../components/ui.tsx";

type Filter = "needs" | "pieter" | "uncertain" | "done" | "all";
const FILTERS: Record<Filter, (r: BookingRequest) => boolean> = {
  needs: (r) => ["AWAITING_APPROVAL", "DISPATCHER_REVIEW", "NEEDS_INFORMATION", "REJECTED", "NOT_A_BOOKING"].includes(r.state),
  pieter: (r) => r.state === "ESCALATED",
  uncertain: (r) => r.state === "OUTCOME_UNCERTAIN" || r.state === "UNCERTAIN_NEEDS_DECISION",
  done: (r) => TERMINAL_STATES.includes(r.state),
  all: () => true,
};

export default function BookingStudio({ selected }: { selected: string | null }) {
  const { requests, loading } = useData();
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const list = useMemo(() => requests.filter(FILTERS[filter]).filter((r) =>
    !q || `${r.emailId} ${r.account?.companyName ?? ""} ${r.state}`.toLowerCase().includes(q.toLowerCase())), [requests, filter, q]);
  const count = (f: Filter) => requests.filter(FILTERS[f]).length;

  return (
    <div className="page">
      <div className="page-head"><div><h1>AI Booking Studio</h1><p>Every email the Shipment Reader read, what it extracted, and what the rules decided.</p></div></div>
      <div className="studio">
        <section className="card" aria-label="Requests">
          <div style={{ padding: 12, borderBottom: "1px solid var(--line)", position: "sticky", top: 0, background: "var(--surface)", zIndex: 1 }} className="stack">
            <Segmented label="Filter requests" value={filter} onChange={setFilter} options={[
              { id: "all", label: `All ${count("all")}` }, { id: "needs", label: `Needs you ${count("needs")}` }, { id: "pieter", label: `Pieter ${count("pieter")}` },
              { id: "uncertain", label: `Unknown ${count("uncertain")}` }, { id: "done", label: `Done ${count("done")}` },
            ]} />
            <div className="row"><Icon name="search" size={16} /><input className="input" style={{ flex: 1 }} placeholder="Search email, account, state" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search requests" /></div>
          </div>
          {loading ? <SkeletonList /> : list.length === 0 ? <EmptyState title="Nothing here" /> : (
            <ul className="list" role="listbox" aria-label="Booking requests">
              {list.map((r) => (
                <li key={r.id} role="option" aria-selected={selected === r.id} tabIndex={0} className="list-item"
                  onClick={() => go("studio", r.id)} onKeyDown={(e) => e.key === "Enter" && go("studio", r.id)}>
                  <div className="row"><strong className="small mono">{r.emailId}{r.totalInEmail > 1 ? ` · ${r.index}/${r.totalInEmail}` : ""}</strong><span className="spacer" /><StateBadge state={r.state} /></div>
                  <div className="small" style={{ marginTop: 2 }}>{r.account?.companyName ?? <span className="faint">{r.isBooking ? "Account unclear" : r.nonBookingType}</span>}</div>
                  <div className="xs muted" style={{ marginTop: 2, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{r.nextStep}</div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card detail" aria-label="Request detail">
          {selected ? <RequestDetail id={selected} /> : <EmptyState icon="sparkle" title="Select a request">See the extraction, its sources, every SOP check and the next step.</EmptyState>}
        </section>
      </div>
    </div>
  );
}
