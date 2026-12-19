import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { z } from "zod";

/**
 * Sign-in for the dispatcher screen.
 *
 * - "demo": one local account whose credentials come from DEMO_USERNAME / DEMO_PASSWORD (default admin/admin).
 *   Only allowed outside production; loadAuthConfig() refuses it when NODE_ENV=production.
 * - "unconfigured": no identity provider yet (production default). Every sign-in is refused and the API stays closed.
 * - "off": explicit opt-out for local tooling; the API behaves as before authentication existed.
 *
 * Sessions are opaque random tokens held server-side, sent in an HttpOnly, SameSite=Strict cookie.
 */
export type AuthMode = "demo" | "unconfigured" | "off";
export interface AuthConfig {
  mode: AuthMode;
  demoUsername: string;
  demoPassword: string;
  secureCookies: boolean;
  sessionTtlMs: number; // "remember me" sessions
  shortSessionTtlMs: number; // browser-session cookie, still bounded server-side
  maxFailures: number;
  lockoutMs: number;
}

export function loadAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const production = env.NODE_ENV === "production";
  const requested = env.AUTH_MODE as AuthMode | undefined;
  let mode: AuthMode = requested === "off" || requested === "unconfigured" || requested === "demo" ? requested : production ? "unconfigured" : "demo";
  if (production && mode === "demo") {
    console.warn("[auth] AUTH_MODE=demo is not allowed in production – sign-in disabled");
    mode = "unconfigured";
  }
  return {
    mode,
    demoUsername: env.DEMO_USERNAME || "admin",
    demoPassword: env.DEMO_PASSWORD || "admin",
    secureCookies: production,
    sessionTtlMs: 30 * 24 * 3600_000,
    shortSessionTtlMs: 8 * 3600_000,
    maxFailures: Number(env.AUTH_MAX_FAILURES ?? 5),
    lockoutMs: Number(env.AUTH_LOCKOUT_MS ?? 5 * 60_000),
  };
}

export const COOKIE = "bf_session";
const loginSchema = z.object({ username: z.string().trim().min(1).max(120), password: z.string().min(1).max(200), remember: z.boolean().optional() });
const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();
/** Constant-time comparison (hashing first makes lengths equal). */
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

interface Session { user: string; expires: number }
export interface Auth {
  router: Router;
  /** Mount on /api after the router: rejects requests without a valid session (unless mode is "off"). */
  requireSession: (req: Request, res: Response, next: NextFunction) => void;
  config: AuthConfig;
}

export function createAuth(config: AuthConfig, now: () => number = Date.now): Auth {
  const sessions = new Map<string, Session>();
  const failures = new Map<string, { count: number; first: number }>();

  const current = (req: Request): Session | null => {
    const token = readCookie(req, COOKIE);
    if (!token) return null;
    const s = sessions.get(token);
    if (!s) return null;
    if (s.expires <= now()) { sessions.delete(token); return null; }
    return s;
  };
  const cookie = (value: string, maxAgeMs: number | null) =>
    [`${COOKIE}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly", "SameSite=Strict", config.secureCookies ? "Secure" : "",
      maxAgeMs === null ? "" : `Max-Age=${Math.floor(maxAgeMs / 1000)}`].filter(Boolean).join("; ");
  // Throttle by client address and by account, so neither one IP nor one username can be hammered.
  const keys = (req: Request, username: string) => [`ip:${req.ip ?? "?"}`, `user:${username.toLowerCase()}`];
  const lockedFor = (key: string): number => {
    const f = failures.get(key);
    if (!f) return 0;
    if (now() - f.first > config.lockoutMs) { failures.delete(key); return 0; }
    return f.count >= config.maxFailures ? f.first + config.lockoutMs - now() : 0;
  };
  const fail = (key: string) => {
    const f = failures.get(key);
    if (!f || now() - f.first > config.lockoutMs) failures.set(key, { count: 1, first: now() });
    else f.count++;
  };

  const router = Router();
  router.get("/api/auth/session", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const s = config.mode === "off" ? { user: "local" } : current(req);
    res.json({ authenticated: !!s, user: s?.user ?? null, mode: config.mode });
  });

  router.post("/api/auth/login", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (config.mode === "off") return void res.json({ user: "local" });
    if (config.mode !== "demo") return void res.status(503).json({ error: "Sign-in is not configured for this environment.", code: "auth_unconfigured" });
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: "Enter your username and password.", code: "invalid_input" });
    const { username, password, remember } = parsed.data;
    const ks = keys(req, username);
    const wait = Math.max(...ks.map(lockedFor));
    if (wait > 0) {
      res.setHeader("Retry-After", String(Math.ceil(wait / 1000)));
      return void res.status(429).json({ error: "Too many attempts. Try again in a few minutes.", code: "locked", retryAfterSeconds: Math.ceil(wait / 1000) });
    }
    // Evaluate both comparisons so timing does not reveal which one failed.
    const userOk = same(username, config.demoUsername);
    const passOk = same(password, config.demoPassword);
    if (!(userOk && passOk)) {
      ks.forEach(fail);
      return void res.status(401).json({ error: "That username and password don't match.", code: "invalid_credentials" });
    }
    ks.forEach((k) => failures.delete(k));
    const old = readCookie(req, COOKIE);
    if (old) sessions.delete(old); // rotate: never reuse a token issued before sign-in
    const token = randomBytes(32).toString("base64url");
    const ttl = remember ? config.sessionTtlMs : config.shortSessionTtlMs;
    sessions.set(token, { user: config.demoUsername, expires: now() + ttl });
    res.setHeader("Set-Cookie", cookie(token, remember ? ttl : null));
    res.json({ user: config.demoUsername });
  });

  router.post("/api/auth/logout", (req, res) => {
    const token = readCookie(req, COOKIE);
    if (token) sessions.delete(token);
    res.setHeader("Set-Cookie", cookie("", 0));
    res.status(204).end();
  });

  const requireSession = (req: Request, res: Response, next: NextFunction) => {
    const s = config.mode === "off" ? { user: "local" } : current(req);
    if (s) { res.locals.user = s.user; return next(); } // routes can attribute actions to the signed-in user
    res.status(401).json({ error: "Sign in to continue.", code: "unauthenticated" });
  };

  return { router, requireSession, config };
}
