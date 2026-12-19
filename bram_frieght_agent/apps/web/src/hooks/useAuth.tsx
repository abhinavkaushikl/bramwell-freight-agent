import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { authApi, UNAUTHORIZED_EVENT, type AuthSession } from "../api.ts";

export type AuthStatus = "checking" | "anonymous" | "authenticated";
interface AuthState {
  status: AuthStatus;
  user: string | null;
  mode: AuthSession["mode"] | null;
  /** Checks credentials with the server. Resolves with the user; does not leave the sign-in screen yet. */
  signIn: (username: string, password: string, remember: boolean) => Promise<string>;
  /** Enters the app once the sign-in success transition has played. */
  enter: (user: string) => void;
  signOut: () => Promise<void>;
}
const Ctx = createContext<AuthState | null>(null);

/** Session state comes from the server (HttpOnly cookie); nothing about the session is kept in browser storage. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("checking");
  const [user, setUser] = useState<string | null>(null);
  const [mode, setMode] = useState<AuthSession["mode"] | null>(null);

  useEffect(() => {
    let live = true;
    authApi.session()
      .then((s) => { if (!live) return; setMode(s.mode); setUser(s.user); setStatus(s.authenticated ? "authenticated" : "anonymous"); })
      .catch(() => { if (live) setStatus("anonymous"); }); // API down: show sign-in, which reports the error on submit
    const onExpired = () => { setUser(null); setStatus("anonymous"); };
    window.addEventListener(UNAUTHORIZED_EVENT, onExpired);
    return () => { live = false; window.removeEventListener(UNAUTHORIZED_EVENT, onExpired); };
  }, []);

  const signIn = useCallback(async (u: string, p: string, remember: boolean) => (await authApi.login(u, p, remember)).user, []);
  const enter = useCallback((u: string) => { setUser(u); setStatus("authenticated"); }, []);
  const signOut = useCallback(async () => {
    await authApi.logout().catch(() => undefined);
    setUser(null);
    setStatus("anonymous");
  }, []);

  const v = useMemo(() => ({ status, user, mode, signIn, enter, signOut }), [status, user, mode, signIn, enter, signOut]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
