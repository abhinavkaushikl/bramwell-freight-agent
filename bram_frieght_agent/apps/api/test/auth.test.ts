import express from "express";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { COOKIE, createAuth, loadAuthConfig, type AuthConfig } from "../src/auth/auth.ts";

// Mounts the auth module exactly as server.ts does, in front of a stand-in protected route.
const servers: { close: () => void }[] = [];
afterEach(() => { servers.splice(0).forEach((s) => s.close()); });

async function start(overrides: Partial<AuthConfig> = {}, now?: () => number) {
  const auth = createAuth({ ...loadAuthConfig({ NODE_ENV: "development" }), ...overrides }, now);
  const app = express();
  app.use(express.json());
  app.use(auth.router);
  app.use("/api", auth.requireSession);
  app.get("/api/requests", (_req, res) => { res.json([]); });
  const server = app.listen(0);
  servers.push(server);
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const login = (username: string, password: string, remember = false) =>
    fetch(`${base}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password, remember }) });
  return { base, login };
}
const sessionCookie = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0]!;

describe("auth modes", () => {
  it("defaults to demo outside production and refuses demo in production", () => {
    expect(loadAuthConfig({ NODE_ENV: "development" }).mode).toBe("demo");
    expect(loadAuthConfig({ NODE_ENV: "production" }).mode).toBe("unconfigured");
    expect(loadAuthConfig({ NODE_ENV: "production", AUTH_MODE: "demo" }).mode).toBe("unconfigured");
  });

  it("never accepts the demo account when sign-in is unconfigured", async () => {
    const { login, base } = await start({ mode: "unconfigured" });
    expect((await login("admin", "admin")).status).toBe(503);
    expect((await fetch(`${base}/api/requests`)).status).toBe(401);
  });

  it("mode off keeps the API open as before", async () => {
    const { base } = await start({ mode: "off" });
    expect((await fetch(`${base}/api/requests`)).status).toBe(200);
  });
});

describe("demo sign-in", () => {
  it("protects the API until signed in, then issues an HttpOnly session cookie", async () => {
    const { login, base } = await start();
    expect((await fetch(`${base}/api/requests`)).status).toBe(401);
    const res = await login("admin", "admin");
    expect(res.status).toBe(200);
    const raw = res.headers.get("set-cookie")!;
    expect(raw).toContain(`${COOKIE}=`);
    expect(raw).toContain("HttpOnly");
    expect(raw).toContain("SameSite=Strict");
    expect(raw).not.toContain("Max-Age"); // no "remember me": browser-session cookie
    const cookie = sessionCookie(res);
    expect((await fetch(`${base}/api/requests`, { headers: { cookie } })).status).toBe(200);
    const s = await (await fetch(`${base}/api/auth/session`, { headers: { cookie } })).json();
    expect(s).toMatchObject({ authenticated: true, user: "admin", mode: "demo" });
  });

  it("remember me sets a persistent cookie", async () => {
    const { login } = await start();
    expect((await login("admin", "admin", true)).headers.get("set-cookie")).toMatch(/Max-Age=\d+/);
  });

  it("rejects wrong credentials with a meaningful error", async () => {
    const { login } = await start();
    const res = await login("admin", "nope");
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code: string }).code).toBe("invalid_credentials");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect((await login("", "")).status).toBe(400);
  });

  it("locks out repeated failures, then recovers after the window", async () => {
    let t = 1_000_000;
    const { login } = await start({ maxFailures: 3, lockoutMs: 60_000 }, () => t);
    for (let i = 0; i < 3; i++) expect((await login("admin", "x")).status).toBe(401);
    const locked = await login("admin", "admin"); // even the right password is refused while locked
    expect(locked.status).toBe(429);
    expect(Number(locked.headers.get("retry-after"))).toBeGreaterThan(0);
    t += 61_000;
    expect((await login("admin", "admin")).status).toBe(200);
  });

  it("logout ends the session server-side", async () => {
    const { login, base } = await start();
    const cookie = sessionCookie(await login("admin", "admin"));
    expect((await fetch(`${base}/api/auth/logout`, { method: "POST", headers: { cookie } })).status).toBe(204);
    expect((await fetch(`${base}/api/requests`, { headers: { cookie } })).status).toBe(401);
  });

  it("expires sessions", async () => {
    let t = 0;
    const { login, base } = await start({ shortSessionTtlMs: 1000 }, () => t);
    const cookie = sessionCookie(await login("admin", "admin"));
    t = 2000;
    expect((await fetch(`${base}/api/requests`, { headers: { cookie } })).status).toBe(401);
  });

  it("honours credentials from the environment", async () => {
    const { login } = await start({ demoUsername: "ops", demoPassword: "s3cret!" });
    expect((await login("admin", "admin")).status).toBe(401);
    expect((await login("ops", "s3cret!")).status).toBe(200);
  });
});
