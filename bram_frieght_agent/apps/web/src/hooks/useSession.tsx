import { createContext, useContext, useMemo, type ReactNode } from "react";
import { usePersistentState } from "./usePersistentState.ts";

export type Role = "dispatcher" | "pieter";
interface Session { user: string; role: Role; setUser: (u: string) => void; setRole: (r: Role) => void }
const Ctx = createContext<Session | null>(null);

/** Who is acting. NOTE: trusted selector for the pilot – the server enforces role rules, but there is no authentication yet. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = usePersistentState("bf.user", "dispatcher-1");
  const [role, setRole] = usePersistentState<Role>("bf.role", "dispatcher");
  const v = useMemo(() => ({ user, role, setUser, setRole }), [user, role, setUser, setRole]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useSession outside SessionProvider");
  return v;
}
