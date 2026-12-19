import { useCallback, useState } from "react";
import { LazyMotion, MotionConfig, domAnimation, m, useReducedMotion } from "motion/react";
import { useAuth } from "../../hooks/useAuth.tsx";
import { go } from "../../hooks/useRoute.ts";
import { usePersistentState } from "../../hooks/usePersistentState.ts";
import { CinematicBackground, type VideoStatus } from "./CinematicBackground.tsx";
import { BramwellMark, BrandOverlay } from "./BrandOverlay.tsx";
import { LoginForm } from "./LoginForm.tsx";
import "../../styles/authentication.css";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Sign-in screen: brand film on the left ~65%, glass authentication panel on the right ~35%. Lazy-loaded from App. */
export default function LoginPage() {
  const { enter, mode } = useAuth();
  const reduced = useReducedMotion() ?? false;
  const [scene, setScene] = useState(0);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<VideoStatus>("loading");
  const [userPaused, setUserPaused] = usePersistentState("bf.login.filmPaused", false);
  const [playRequest, setPlayRequest] = useState(0); // explicit play: reduced motion, or autoplay blocked
  const [leaving, setLeaving] = useState(false);

  const onSuccess = useCallback((user: string) => {
    setLeaving(true);
    setTimeout(() => {
      if (!window.location.hash || window.location.hash === "#/") go("command"); // otherwise keep the deep link the user came from
      enter(user);
    }, reduced ? 0 : 700);
  }, [enter, reduced]);

  // With reduced motion the film stays on its poster until the user presses play.
  const paused = userPaused || (reduced && playRequest === 0);
  const toggle = () => {
    if (status === "playing") setUserPaused(true);
    else { setUserPaused(false); setPlayRequest((n) => n + 1); }
  };

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div className={`auth${leaving ? " is-leaving" : ""}`}>
          <CinematicBackground paused={paused} playRequest={playRequest} reducedMotion={reduced} onScene={setScene} onStatus={setStatus} onProgress={setProgress} leaving={leaving} />

          <section className="auth-stage" aria-label="Bramwell Freight">
            <BrandOverlay scene={scene} progress={progress} status={status} paused={paused} onTogglePause={toggle} reducedMotion={reduced} />
          </section>

          <m.aside className="auth-panel" aria-labelledby="auth-title"
            initial={reduced ? { opacity: 0 } : { opacity: 0, x: 40 }}
            animate={leaving ? { opacity: 0, x: reduced ? 0 : 24 } : { opacity: 1, x: 0 }}
            transition={{ duration: leaving ? 0.5 : 0.9, delay: leaving ? 0 : 0.15, ease: EASE }}>
            <div className="auth-panel-inner">
              <m.div className="auth-panel-head" initial={{ opacity: 0, y: reduced ? 0 : 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.35, ease: EASE }}>
                <BramwellMark size={44} />
                <h2 id="auth-title" className="auth-title">Welcome back</h2>
                <p className="auth-sub">Sign in to Bramwell Freight operations.</p>
              </m.div>
              <m.div initial={{ opacity: 0, y: reduced ? 0 : 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.5, ease: EASE }}>
                <LoginForm onSuccess={onSuccess} reducedMotion={reduced} unconfigured={mode === "unconfigured"} />
              </m.div>
              <m.footer className="auth-panel-foot" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.7, delay: 0.8 }}>
                <span className="auth-secure">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
                  </svg>
                  Encrypted session · HttpOnly cookie
                </span>
                {mode === "demo" && <span className="auth-env">Demo environment</span>}
              </m.footer>
            </div>
          </m.aside>
          <div className="auth-veil" aria-hidden />
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
