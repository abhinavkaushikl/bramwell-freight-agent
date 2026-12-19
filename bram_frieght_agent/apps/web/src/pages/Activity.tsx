import { useMemo, useState } from "react";
import type { EventRecord } from "@bf/shared";
import { useData } from "../hooks/useData.tsx";
import { go } from "../hooks/useRoute.ts";
import { Badge, Card, EmptyState, Segmented, eventTone, fmtTime } from "../components/ui.tsx";

type Kind = "all" | "ai" | "human" | "routegrid" | "state" | "errors";
const MATCH: Record<Kind, (e: EventRecord) => boolean> = {
  all: () => true,
  ai: (e) => e.type.startsWith("reader") || e.type === "checks",
  human: (e) => e.type.startsWith("human."),
  routegrid: (e) => e.type.startsWith("routegrid") || e.type.startsWith("reconcile"),
  state: (e) => e.type === "state",
  errors: (e) => e.type.endsWith("error") || /→ (4|5)\d\d|no response|unavailable|uncertain/i.test(e.summary),
};

export default function Activity() {
  const { events, refresh } = useData();
  const [kind, setKind] = useState<Kind>("all");
  const [q, setQ] = useState("");
  const rows = useMemo(() => [...events].reverse().filter(MATCH[kind]).filter((e) => !q || `${e.summary} ${e.emailId} ${e.traceId} ${e.requestId} ${e.actor}`.toLowerCase().includes(q.toLowerCase())), [events, kind, q]);
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Activity & Audit</h1><p>Append-only log of every AI read, rule decision, human action and RouteGrid call (latest 500).</p></div>
        <span className="spacer" /><button className="btn" onClick={() => void refresh()}>Refresh</button>
      </div>
      <Card>
        <div className="row wrap" style={{ marginBottom: 12 }}>
          <Segmented label="Event type" value={kind} onChange={setKind} options={[
            { id: "all", label: "All" }, { id: "ai", label: "AI" }, { id: "human", label: "Human" }, { id: "routegrid", label: "RouteGrid" }, { id: "state", label: "State" }, { id: "errors", label: "Failures & retries" },
          ]} />
          <span className="spacer" />
          <input className="input" placeholder="Search text, email, trace or request ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search events" style={{ minWidth: 260 }} />
        </div>
        {rows.length === 0 ? <EmptyState icon="activity" title="No matching events" /> : (
          <div style={{ overflow: "auto", maxHeight: "65vh" }}>
            <table className="table">
              <thead><tr><th>Time</th><th>Type</th><th>Actor</th><th>Event</th><th>Email</th><th>Trace / request</th></tr></thead>
              <tbody>
                {rows.map((e) => (
                  <tr key={e.id} className={e.requestId ? "click" : ""} onClick={() => e.requestId && go("studio", e.requestId)}>
                    <td className="mono xs">{fmtTime(e.ts)}</td>
                    <td><Badge tone={eventTone(e)}>{e.type}</Badge></td>
                    <td className="small">{e.actor}</td>
                    <td className="small">{e.summary}</td>
                    <td className="mono xs">{e.emailId ?? "—"}</td>
                    <td className="mono xs faint" title={`trace ${e.traceId}${e.requestId ? `\nrequest ${e.requestId}` : ""}`}>{e.traceId.slice(0, 8)}{e.requestId ? ` · ${e.requestId.split(":")[1]}` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
