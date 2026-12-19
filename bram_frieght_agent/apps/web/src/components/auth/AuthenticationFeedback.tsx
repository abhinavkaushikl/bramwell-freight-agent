import { AnimatePresence, m } from "motion/react";

export interface Feedback { tone: "error" | "warn"; title: string; detail?: string }

/** Form-level message (wrong credentials, lockout, server unreachable). Announced to screen readers. */
export function AuthenticationFeedback({ feedback, reducedMotion }: { feedback: Feedback | null; reducedMotion: boolean }) {
  return (
    <div role="alert" aria-live="assertive" className="auth-feedback-slot">
      <AnimatePresence initial={false} mode="wait">
        {feedback && (
          <m.div
            key={feedback.title + (feedback.detail ?? "")}
            className={`auth-feedback tone-${feedback.tone}`}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, height: "auto", y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -4 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="auth-feedback-inner">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M12 3a9 9 0 100 18 9 9 0 000-18zM12 7.5v5.5M12 16.5v.5" />
              </svg>
              <div>
                <div className="auth-feedback-title">{feedback.title}</div>
                {feedback.detail && <div className="auth-feedback-detail">{feedback.detail}</div>}
              </div>
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
