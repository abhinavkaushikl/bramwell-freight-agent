import type { ReactNode } from "react";
import { motion } from "motion/react";
import { spring } from "../motion.ts";
import { useData } from "../hooks/useData.tsx";
import { usePersistentState } from "../hooks/usePersistentState.ts";
import { useSession, type Role } from "../hooks/useSession.tsx";
import { useTheme } from "../hooks/useTheme.ts";
import { useAuth } from "../hooks/useAuth.tsx";
import { go, type Page } from "../hooks/useRoute.ts";
import { isException } from "../lib.ts";
import { Icon } from "./Icon.tsx";
import { ErrorState } from "./ui.tsx";

const NAV: { id: Page; label: string; icon: string }[] = [
  { id: "command", label: "Command Centre", icon: "grid" },
  { id: "studio", label: "AI Booking Studio", icon: "sparkle" },
  { id: "approvals", label: "Approvals", icon: "shield" },
  { id: "analytics", label: "Analytics", icon: "chart" },
  { id: "activity", label: "Activity & Audit", icon: "activity" },
  { id: "monitor", label: "Agent Monitor", icon: "scan" },
];

export function Shell({ page, children }: { page: Page; children: ReactNode }) {
  const [collapsed, setCollapsed] = usePersistentState("bf.sidebar", false);
  const { theme, toggle } = useTheme();
  const { user, role, setUser, setRole } = useSession();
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
          <div className="brand-mark" aria-hidden>BF</div>
          <div className="brand-text-wrap"><div className="brand-text">Bramwell Freight</div><div className="brand-sub">Booking operations</div></div>
        </div>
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
          <button className="nav-item" onClick={toggle} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}>
            <Icon name={theme === "dark" ? "sun" : "moon"} /><span className="nav-label">{theme === "dark" ? "Light" : "Dark"} theme</span>
          </button>
          {auth.mode !== "off" && (
            <button className="nav-item" onClick={() => void auth.signOut()} title={collapsed ? "Sign out" : undefined}>
              <Icon name="logout" /><span className="nav-label">Sign out{auth.user ? ` · ${auth.user}` : ""}</span>
            </button>
          )}
          <button className="nav-item" onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}>
            <Icon name="panel" /><span className="nav-label">Collapse</span>
          </button>
        </div>
      </nav>
      <div className="main">
        <header className="topbar">
          <span className="crumb">{NAV.find((n) => n.id === page)?.label}</span>
          {config && <span className="info-pill nav-label-hide-sm" title={config.interimNotice}><b>●</b> {config.readerMode === "live" ? "Live AI reader" : "Recorded AI reader"} · RouteGrid {config.routegridMode === "fake" ? "simulator" : "live"} · {config.approvalMode === "approval" ? "approval-first (interim)" : "straight-through"}</span>}
          <span className="spacer" />
          <label className="sr-only" htmlFor="who">Your name</label>
          <input id="who" className="input" style={{ width: 130 }} value={user} onChange={(e) => setUser(e.target.value)} />
          <label className="sr-only" htmlFor="role">Role</label>
          <select id="role" className="select" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="dispatcher">Dispatcher</option>
            <option value="pieter">Pieter · Ops lead</option>
          </select>
        </header>
        <main id="main" className="content" tabIndex={-1}>
          {error && <div style={{ marginBottom: 16 }}><ErrorState message={error} /></div>}
          {children}
        </main>
      </div>
    </div>
  );
}
