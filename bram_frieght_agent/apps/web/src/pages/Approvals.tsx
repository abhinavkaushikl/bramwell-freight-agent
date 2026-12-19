import { useEffect, useMemo, useState } from "react";
import type { BookingRequest } from "@bf/shared";
import { api } from "../api.ts";
import { useData } from "../hooks/useData.tsx";
import { useSession } from "../hooks/useSession.tsx";
import { go } from "../hooks/useRoute.ts";
import { ActionBar } from "../components/ActionBar.tsx";
import { Badge, Card, EmptyState, Segmented, StateBadge, Timeline } from "../components/ui.tsx";

const QUEUES = {
  approve: { label: "Ready to approve", match: (r: BookingRequest) => r.state === "AWAITING_APPROVAL" },
  pieter: { label: "Escalated to Pieter", match: (r: BookingRequest) => r.state === "ESCALATED" },
  uncertain: { label: "Outcome unknown", match: (r: BookingRequest) => r.state === "UNCERTAIN_NEEDS_DECISION" || r.state === "OUTCOME_UNCERTAIN" },
};
type Q = keyof typeof QUEUES;

function ApprovalCard({ r }: { r: BookingRequest }) {
  const { role } = useSession();
  const { refresh } = useData();
  const [allowed, setAllowed] = useState<Parameters<typeof ActionBar>[0]["allowed"]>([]);
  useEffect(() => { api.detail(r.id).then((d) => setAllowed(d.allowedActions[role])).catch(() => setAllowed([])); }, [r.id, r.state, role]);
  const v = (n: string) => r.fields.find((f) => f.name === n)?.value ?? "—";
  const blockers = r.checks.filter((c) => c.status !== "pass");
  return (
    <Card>
      <div className="row wrap">
        <strong className="mono">{r.emailId}{r.totalInEmail > 1 ? ` · ${r.index}/${r.totalInEmail}` : ""}</strong>
        <span className="muted small">{r.account?.companyName}</span><span className="spacer" /><StateBadge state={r.state} />
      </div>
      <div className="small" style={{ margin: "10px 0" }}>
        {v("pickup_address")} <span className="faint">({v("pickup_date")})</span> → {v("delivery_address")} <span className="faint">({v("delivery_date")})</span>
        <div className="muted">{v("pallets")} pallets · {v("gross_weight")} kg gross · {v("cargo_description")}</div>
      </div>
      {blockers.length > 0 && (
        <ul className="xs" style={{ margin: "0 0 10px", paddingLeft: 0, listStyle: "none" }}>
          {blockers.map((c) => <li key={c.id} style={{ marginBottom: 4 }}><Badge tone={c.status === "fail" ? "bad" : "warn"}>{c.id}</Badge> <span className="muted">{c.reason}</span></li>)}
        </ul>
      )}
      <div className="row wrap">
        <ActionBar request={r} allowed={allowed} onDone={refresh} compact />
        <span className="spacer" /><button className="btn sm ghost" onClick={() => go("studio", r.id)}>Open details</button>
      </div>
    </Card>
  );
}

export default function Approvals() {
  const { requests, events } = useData();
  const { role } = useSession();
  const [q, setQ] = useState<Q>(role === "pieter" ? "pieter" : "approve");
  const items = useMemo(() => requests.filter(QUEUES[q].match), [requests, q]);
  const history = useMemo(() => [...events].filter((e) => e.type.startsWith("human.")).reverse().slice(0, 30), [events]);
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>Approval Workspace</h1><p>Decide what goes to RouteGrid. The server enforces who may do what – escalations can only be released by Pieter, and then still need approval.</p></div>
      </div>
      <div className="grid two">
        <div className="stack">
          <Segmented label="Approval queue" value={q} onChange={setQ} options={(Object.keys(QUEUES) as Q[]).map((k) => ({ id: k, label: `${QUEUES[k].label} ${requests.filter(QUEUES[k].match).length}` }))} />
          <div className="stack stagger">
            {items.length === 0 ? <Card><EmptyState icon="check" title="Queue is clear" /></Card> : items.map((r) => <ApprovalCard key={r.id} r={r} />)}
          </div>
        </div>
        <Card title="Decision history"><Timeline events={history} showRequest /></Card>
      </div>
    </div>
  );
}
