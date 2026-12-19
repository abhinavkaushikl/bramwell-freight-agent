import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { STATE_LABELS } from "@bf/shared";
import { pop, spring } from "../motion.ts";
import { useData } from "../hooks/useData.tsx";
import { usePersistentState } from "../hooks/usePersistentState.ts";
import { useSession, type Role } from "../hooks/useSession.tsx";
import { useTheme } from "../hooks/useTheme.ts";
import { useAuth } from "../hooks/useAuth.tsx";
import { useSearch } from "../hooks/useSearch.ts";
import { go, type Page } from "../hooks/useRoute.ts";
import { isException } from "../lib.ts";
import { Icon } from "./Icon.tsx";
import { Button, Dialog, ErrorState } from "./ui.tsx";

const NAV: { id: Page; label: string; icon: string }[] = [
  { id: "command", label: "Command Centre", icon: "grid" },
  { id: "mail", label: "Communication Centre", icon: "mail" },
  { id: "studio", label: "AI Booking Studio", icon: "sparkle" },
  { id: "approvals", label: "Approvals", icon: "shield" },
  { id: "analytics", label: "Operations Monitor", icon: "chart" },
  { id: "activity", label: "Activity & Audit", icon: "activity" },
  { id: "monitor", label: "Agent Monitor", icon: "scan" },
];

/** Closes a popover on outside click or Escape. */
function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown); document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  return { open, setOpen, ref };
}

export function Shell({ page, children }: { page: Page; children: ReactNode }) {
  const [collapsed, setCollapsed] = usePersistentState("bf.sidebar", false);
  const [settings, setSettings] = useState(false);
  const { theme, toggle } = useTheme();
  const { requests, config, error } = useData();
  const auth = useAuth();
  const counts: Partial<Record<Page, { n: number; hot?: boolean }>> = {
    approvals: { n: requests.filter((r) => r.state === "AWAITING_APPROVAL" || r.state === "ESCALATED").length },
    studio: { n: requests.filter(isException).length, hot: true },
  };
  return (
    <div className={`shell shell-enter${collapsed ? " collapsed" : ""}`}>
      <a href="#main" className="sr-only">Skip to content</a>
      <nav className="sidebar" aria-label="Main">
        <div className="brand">
          <div className="brand-mark" aria-hidden>B</div>
          <div className="brand-text-wrap"><div className="brand-text">Bramwell Freight</div><div className="brand-sub">Booking operations</div></div>
        </div>
        <div className="nav-group-label nav-label">Workspace</div>
        {NAV.map((n) => {
          const c = counts[n.id];
          return (
            <button key={n.id} className="nav-item" aria-current={page === n.id ? "page" : undefined} onClick={() => go(n.id)} title={collapsed ? n.label : undefined}>
              {page === n.id && <motion.span layoutId="nav-pill" className="nav-pill" transition={spring} />}
              <Icon name={n.icon} /><span className="nav-label">{n.label}</span>
              {c && c.n > 0 && <span className={`nav-count${c.hot ? " hot" : ""}`}>{c.n}</span>}
            </button>
          );
        })}
        <div className="side-foot">
          <button className="nav-item" onClick={toggle} role="switch" aria-checked={theme === "dark"} title={collapsed ? "Dark mode" : undefined}>
            <Icon name="moon" /><span className="nav-label">Dark mode</span>
            <span className={`switch nav-label${theme === "dark" ? " on" : ""}`} aria-hidden><span /></span>
          </button>
          <button className="nav-item" onClick={() => setSettings(true)} title={collapsed ? "Settings" : undefined}>
            <Icon name="settings" /><span className="nav-label">Settings</span>
          </button>
          {auth.mode !== "off" && (
            <button className="nav-item" onClick={() => void auth.signOut()} title={collapsed ? "Sign out" : undefined}>
              <Icon name="logout" /><span className="nav-label">Sign out</span>
            </button>
          )}
          <button className="nav-item" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}>
            <Icon name="panel" /><span className="nav-label">Collapse</span>
          </button>
        </div>
      </nav>
      <div className="main">
        <header className="topbar">
          <AgentStatus />
          <GlobalSearch />
          <span className="spacer" />
          <Notifications />
          <Profile />
        </header>
        <main id="main" className="content" tabIndex={-1}>
          {error && <div style={{ marginBottom: 16 }}><ErrorState message={error} /></div>}
          {children}
        </main>
      </div>
      <Dialog open={settings} title="Settings" onClose={() => setSettings(false)} footer={<Button onClick={() => setSettings(false)}>Done</Button>}>
        <div className="settings">
          <div className="set-row"><div><div className="set-k">Appearance</div><div className="set-h">Light or dark theme, saved on this device.</div></div>
            <div className="seg" role="radiogroup" aria-label="Theme">
              {(["light", "dark"] as const).map((t) => <button key={t} role="radio" aria-checked={theme === t} className={theme === t ? "on" : ""} onClick={() => theme !== t && toggle()}>{t === "light" ? "Light" : "Dark"}</button>)}
            </div>
          </div>
          <div className="set-k" style={{ marginTop: 18 }}>Booking configuration</div>
          <div className="set-h" style={{ marginBottom: 8 }}>Set by the server environment. Read-only here; interim defaults are not stakeholder decisions.</div>
          {config ? (
            <dl className="kv">
              <dt>Shipment Reader</dt><dd>{config.reader}</dd>
              <dt>RouteGrid</dt><dd>{config.routegridMode === "fake" ? "Simulator" : "Live HTTP"}</dd>
              <dt>Approval mode</dt><dd>{config.approvalMode === "approval" ? "Approval-first (interim)" : config.approvalMode}</dd>
              <dt>Pieter may release</dt><dd>{String(config.pieterCanRelease)}</dd>
              <dt>Gross weight wording</dt><dd>{config.grossWeightPolicy}</dd>
              <dt>Negated DG mentions</dt><dd>{config.dgNegativeMentions}</dd>
              <dt>Data snapshot</dt><dd>{config.snapshotNote}</dd>
            </dl>
          ) : <div className="small muted">Configuration not loaded.</div>}
        </div>
      </Dialog>
    </div>
  );
}

function AgentStatus() {
  const { config, error, events } = useData();
  const lastRead = [...events].reverse().find((e) => e.type.startsWith("reader."));
  const ok = !!config && !error && lastRead?.type !== "reader.error";
  const label = !config ? "Connecting…" : error ? "API unreachable" : lastRead?.type === "reader.error" ? "Agent needs attention" : "AI agent online";
  return (
    <div className={`status-pill${ok ? " ok" : " warn"}`} title={config ? `${config.reader} · RouteGrid ${config.routegridMode === "fake" ? "simulator" : "live"}` : undefined}>
      <span className="pulse-dot" aria-hidden />
      <span>{label}</span>
      {config && <span className="status-sub nav-label-hide-sm">· {config.readerMode === "live" ? "Claude live" : "recorded"}</span>}
    </div>
  );
}

function GlobalSearch() {
  const [q, setQ] = useSearch();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); ref.current?.focus(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <label className="search">
      <Icon name="search" size={15} />
      <span className="sr-only">Search bookings, customers and references</span>
      <input ref={ref} value={q} placeholder="Search bookings, customers, references…" onChange={(e) => { setQ(e.target.value); if (!window.location.hash.startsWith("#/command")) go("command"); }} />
      {q ? <button className="icon-btn sm" aria-label="Clear search" onClick={() => setQ("")}><Icon name="x" size={13} /></button> : <kbd>⌘K</kbd>}
    </label>
  );
}

function Notifications() {
  const { requests } = useData();
  const { role } = useSession();
  const { open, setOpen, ref } = usePopover();
  // Real items only: exceptions first, then what waits for the current role.
  const mine = role === "pieter" ? ["ESCALATED", "UNCERTAIN_NEEDS_DECISION"] : ["AWAITING_APPROVAL", "DISPATCHER_REVIEW", "NEEDS_INFORMATION", "UNCERTAIN_NEEDS_DECISION"];
  const items = [...requests.filter(isException), ...requests.filter((r) => !isException(r) && mine.includes(r.state))];
  return (
    <div className="pop-wrap" ref={ref}>
      <button className="icon-btn" aria-label={`Notifications, ${items.length} items`} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="bell" size={17} />{items.length > 0 && <span className="badge-dot">{items.length > 9 ? "9+" : items.length}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="popover" style={{ width: 360 }} variants={pop} initial="initial" animate="enter" exit="exit" role="dialog" aria-label="Notifications">
            <div className="pop-head"><strong>Needs attention</strong><span className="xs faint">{items.length} for {role === "pieter" ? "Pieter" : "dispatch"}</span></div>
            {items.length === 0 ? <div className="pop-empty">You're all caught up.</div> : (
              <ul className="pop-list">
                {items.slice(0, 8).map((r) => (
                  <li key={r.id}><button onClick={() => { setOpen(false); go("command", r.id); }}>
                    <span className={`tone-dot ${isException(r) ? "bad" : "warn"}`} aria-hidden />
                    <span className="pop-main"><span className="small strong">{r.account?.companyName ?? r.emailId}</span><span className="xs muted">{STATE_LABELS[r.state]} · {r.nextStep}</span></span>
                  </button></li>
                ))}
              </ul>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Profile() {
  const { user, role, setUser, setRole } = useSession();
  const auth = useAuth();
  const { open, setOpen, ref } = usePopover();
  const name = auth.user ?? user;
  return (
    <div className="pop-wrap" ref={ref}>
      <button className="profile-btn" aria-expanded={open} aria-label="Profile and role" onClick={() => setOpen(!open)}>
        <span className="avatar" aria-hidden>{(user || name || "?").slice(0, 1).toUpperCase()}</span>
        <span className="profile-text nav-label-hide-sm"><span className="small strong">{user}</span><span className="xs muted">{role === "pieter" ? "Pieter · Ops lead" : "Dispatcher"}</span></span>
        <Icon name="chevron" size={14} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="popover right" style={{ width: 290 }} variants={pop} initial="initial" animate="enter" exit="exit" role="dialog" aria-label="Profile">
            <div className="pop-head"><strong>{name}</strong><span className="xs faint">{auth.mode === "demo" ? "Demo sign-in" : "Signed in"}</span></div>
            <div className="stack" style={{ gap: 10, padding: "4px 14px 14px" }}>
              <label className="small muted" htmlFor="who">Acting as (recorded on every action)</label>
              <input id="who" className="input" value={user} onChange={(e) => setUser(e.target.value)} />
              <label className="small muted" htmlFor="role">Role</label>
              <select id="role" className="select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                <option value="dispatcher">Dispatcher</option>
                <option value="pieter">Pieter · Ops lead</option>
              </select>
              <div className="xs faint">The server checks every action against this role.</div>
              {auth.mode !== "off" && <button className="btn sm" onClick={() => void auth.signOut()}><Icon name="logout" size={14} />Sign out</button>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

