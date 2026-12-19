import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, m, useAnimationControls } from "motion/react";
import { ApiError } from "../../api.ts";
import { useAuth } from "../../hooks/useAuth.tsx";
import { AuthenticationFeedback, type Feedback } from "./AuthenticationFeedback.tsx";

const EASE = [0.22, 1, 0.36, 1] as const;
type Phase = "idle" | "submitting" | "success";
type FieldErrors = Partial<Record<"username" | "password", string>>;

const ICONS = {
  user: "M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20.5c1-3.8 4-5.5 7.5-5.5s6.5 1.7 7.5 5.5",
  lock: "M6 10.5h12v10H6zM8.5 10.5V7.5a3.5 3.5 0 017 0v3",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 100 6 3 3 0 000-6z",
  eyeOff: "M3 3l18 18M10.6 6.1A9.6 9.6 0 0112 6c6 0 9.5 6 9.5 6a16 16 0 01-3 3.6M6.6 7.6C4 9.4 2.5 12 2.5 12S6 18 12 18c1.6 0 3-.4 4.2-1M9.9 10a3 3 0 004.1 4.1",
  arrow: "M5 12h14M13 6l6 6-6 6",
  check: "M5 12.5l4.5 4.5L19 7.5",
};
const Glyph = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);

function Field({ id, label, icon, error, hint, children, trailing }: { id: string; label: string; icon: string; error?: string; hint?: ReactNode; children: ReactNode; trailing?: ReactNode }) {
  return (
    <div className={`auth-field${error ? " is-invalid" : ""}`}>
      <label htmlFor={id} className="auth-label">{label}</label>
      <div className="auth-control">
        <span className="auth-control-icon"><Glyph d={icon} /></span>
        {children}
        {trailing}
      </div>
      <AnimatePresence initial={false}>
        {(error || hint) && (
          <m.div key={error ? "e" : "h"} id={`${id}-msg`} className={error ? "auth-field-error" : "auth-field-hint"}
            initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22, ease: EASE }}>
            <div className="auth-field-msg-inner">{error ?? hint}</div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Credentials form. Checks with the server, guards against double submission and plays the success beat before `onSuccess`. */
export function LoginForm({ onSuccess, reducedMotion, unconfigured }: { onSuccess: (user: string) => void; reducedMotion: boolean; unconfigured: boolean }) {
  const { signIn } = useAuth();
  const ids = { u: useId(), p: useId(), r: useId() };
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [show, setShow] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [feedback, setFeedback] = useState<Feedback | null>(
    unconfigured ? { tone: "warn", title: "Sign-in isn't configured here.", detail: "This environment has no identity provider. Contact your administrator." } : null,
  );
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const inFlight = useRef(false);
  const shake = useAnimationControls();
  const userRef = useRef<HTMLInputElement>(null);
  const passRef = useRef<HTMLInputElement>(null);

  // Lockout countdown.
  useEffect(() => {
    if (lockedUntil <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [lockedUntil]);
  const lockSeconds = Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  useEffect(() => { if (lockedUntil && lockSeconds === 0) setFeedback(null); }, [lockSeconds, lockedUntil]);

  const reject = () => { if (!reducedMotion) void shake.start({ x: [0, -7, 6, -4, 3, 0], transition: { duration: 0.42, ease: "easeOut" } }); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (inFlight.current || phase !== "idle" || lockSeconds > 0 || unconfigured) return;
    const fe: FieldErrors = {};
    if (!username.trim()) fe.username = "Enter your username.";
    if (!password) fe.password = "Enter your password.";
    setErrors(fe);
    if (fe.username || fe.password) { reject(); (fe.username ? userRef : passRef).current?.focus(); return; }

    inFlight.current = true;
    setFeedback(null);
    setPhase("submitting");
    const started = performance.now();
    try {
      const user = await signIn(username.trim(), password, remember);
      // Keep the loading state on screen long enough to read as deliberate, not as a flicker.
      await new Promise((r) => setTimeout(r, Math.max(0, 450 - (performance.now() - started))));
      setPhase("success");
      setTimeout(() => onSuccess(user), reducedMotion ? 150 : 650);
    } catch (err) {
      inFlight.current = false;
      setPhase("idle");
      const ae = err instanceof ApiError ? err : null;
      if (ae?.code === "invalid_credentials") {
        setFeedback({ tone: "error", title: "That username and password don't match.", detail: "Check them and try again." });
        setPassword("");
        passRef.current?.focus();
      } else if (ae?.status === 429) {
        const secs = ae.retryAfterSeconds ?? 60;
        setLockedUntil(Date.now() + secs * 1000);
        setNow(Date.now());
        setFeedback({ tone: "warn", title: "Too many attempts.", detail: "For your security, sign-in is paused for a few minutes." });
      } else if (ae?.code === "auth_unconfigured") {
        setFeedback({ tone: "warn", title: "Sign-in isn't configured here.", detail: "Contact your administrator." });
      } else if (ae) {
        setFeedback({ tone: "error", title: "We couldn't sign you in.", detail: ae.message });
      } else {
        setFeedback({ tone: "error", title: "Can't reach Bramwell right now.", detail: "Check your connection and try again." });
      }
      reject();
    }
  }

  const caps = (e: KeyboardEvent<HTMLInputElement>) => setCapsLock(e.getModifierState?.("CapsLock") ?? false);
  const busy = phase !== "idle";
  const describe = (id: string, err?: string, hint?: boolean) => (err || hint ? `${id}-msg` : undefined);

  return (
    <m.form className="auth-form" onSubmit={submit} noValidate animate={shake} aria-busy={phase === "submitting"}>
      <AuthenticationFeedback feedback={feedback} reducedMotion={reducedMotion} />

      <Field id={ids.u} label="Username" icon={ICONS.user} error={errors.username}>
        <input ref={userRef} id={ids.u} className="auth-input" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
          autoFocus value={username} readOnly={busy} aria-invalid={!!errors.username} aria-describedby={describe(ids.u, errors.username)}
          onChange={(e) => { setUsername(e.target.value); if (errors.username) setErrors({ ...errors, username: undefined }); }} />
      </Field>

      <Field id={ids.p} label="Password" icon={ICONS.lock} error={errors.password}
        hint={capsLock && !errors.password ? "Caps Lock is on." : undefined}
        trailing={
          <button type="button" className="auth-reveal" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show} aria-controls={ids.p} disabled={busy}>
            <AnimatePresence initial={false} mode="popLayout">
              <m.span key={show ? "off" : "on"} className="auth-reveal-icon"
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.6, rotate: -20 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.6, rotate: 20 }}
                transition={{ duration: 0.2, ease: EASE }}>
                <Glyph d={show ? ICONS.eyeOff : ICONS.eye} />
              </m.span>
            </AnimatePresence>
          </button>
        }>
        <input ref={passRef} id={ids.p} className="auth-input has-trailing" name="password" type={show ? "text" : "password"} autoComplete="current-password"
          value={password} readOnly={busy} aria-invalid={!!errors.password} aria-describedby={describe(ids.p, errors.password, capsLock)}
          onKeyDown={caps} onKeyUp={caps}
          onChange={(e) => { setPassword(e.target.value); if (errors.password) setErrors({ ...errors, password: undefined }); }} />
      </Field>

      <label className="auth-check" htmlFor={ids.r}>
        <input id={ids.r} type="checkbox" checked={remember} disabled={busy} onChange={(e) => setRemember(e.target.checked)} />
        <span className="auth-check-box" aria-hidden><Glyph d={ICONS.check} size={12} /></span>
        <span>Keep me signed in for 30 days</span>
      </label>

      <m.button type="submit" className={`auth-submit is-${phase}`} disabled={busy || lockSeconds > 0 || unconfigured}
        whileHover={busy || reducedMotion ? undefined : { y: -1 }} whileTap={busy || reducedMotion ? undefined : { scale: 0.985 }}
        transition={{ duration: 0.18, ease: EASE }}>
        <span className="auth-submit-sheen" aria-hidden />
        <AnimatePresence initial={false} mode="wait">
          <m.span key={phase === "idle" && lockSeconds > 0 ? "locked" : phase} className="auth-submit-label"
            initial={{ opacity: 0, y: reducedMotion ? 0 : 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: reducedMotion ? 0 : -8 }}
            transition={{ duration: 0.2, ease: EASE }}>
            {phase === "idle" && lockSeconds > 0 && <>Try again in {lockSeconds}s</>}
            {phase === "idle" && lockSeconds === 0 && <>Sign in <span className="auth-submit-arrow"><Glyph d={ICONS.arrow} size={17} /></span></>}
            {phase === "submitting" && <><span className="auth-loader" aria-hidden><i /><i /><i /></span>Verifying</>}
            {phase === "success" && <><Glyph d={ICONS.check} size={18} />Signed in</>}
          </m.span>
        </AnimatePresence>
      </m.button>
      <span className="sr-only" aria-live="polite">{phase === "submitting" ? "Signing in" : phase === "success" ? "Signed in. Opening the dashboard." : ""}</span>
    </m.form>
  );
}
