import { m } from "motion/react";
import { SCENES, type VideoStatus } from "./CinematicBackground.tsx";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Bramwell mark: a "B" whose two bowls are forward-pointing arrows. */
export function BramwellMark({ size = 32 }: { size?: number }) {
  return (
    <svg className="bw-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill="var(--bw-orange)" />
      <path d="M9 6.5h7.6l4.6 4.5-4.6 4.5H9z" fill="var(--bw-ink)" />
      <path d="M9 16.8h8.6l5 4.85-5 4.85H9z" fill="var(--bw-ink)" />
    </svg>
  );
}
export function BramwellWordmark() {
  return (
    <span className="bw-wordmark">
      <BramwellMark />
      <span className="bw-wordmark-text">BRAMWELL<span>FREIGHT</span></span>
    </span>
  );
}

/** Brand story over the film: wordmark, headline, supporting line and the scene index with its playback control. */
export function BrandOverlay({ scene, progress, status, paused, onTogglePause, reducedMotion }: {
  scene: number;
  progress: number;
  status: VideoStatus;
  paused: boolean;
  onTogglePause: () => void;
  reducedMotion: boolean;
}) {
  const rise = (delay: number) => (reducedMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2 } }
    : { initial: { opacity: 0, y: 28 }, animate: { opacity: 1, y: 0 }, transition: { duration: 1.1, delay, ease: EASE } });
  const filmRunning = status === "playing";
  const canControl = status !== "failed";
  const current = SCENES[scene]!;

  return (
    <div className="brand-overlay">
      <m.header className="brand-top" {...rise(0.1)}>
        <BramwellWordmark />
      </m.header>

      <div className="brand-story">
        <m.p className="brand-eyebrow" {...rise(0.35)}><span className="brand-eyebrow-rule" />Freight operations platform</m.p>
        <h1 className="brand-headline">
          <span className="line-mask"><m.span className="line" {...rise(0.45)}>Moving freight.</m.span></span>
          <span className="line-mask"><m.span className="line" {...rise(0.6)}>Moving forward<span className="bw-accent">.</span></m.span></span>
        </h1>
        <m.p className="brand-support" {...rise(0.8)}>
          Intelligent freight operations. Connected logistics. Complete visibility.
        </m.p>

        <m.div className="scene-index" {...rise(1.0)}>
          {canControl && (
            <button type="button" className="film-toggle" onClick={onTogglePause}
              aria-label={filmRunning ? "Pause background video" : "Play background video"} aria-pressed={!filmRunning && paused}>
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
                {filmRunning ? <path d="M3 2h2v8H3zM7 2h2v8H7z" fill="currentColor" /> : <path d="M3 1.8v8.4L10 6z" fill="currentColor" />}
              </svg>
            </button>
          )}
          <div className="scene-bars" aria-hidden>
            {SCENES.map((s, i) => (
              <span key={s.title} className="scene-bar">
                <span className="scene-bar-fill" style={{ transform: `scaleX(${i < scene ? 1 : i === scene ? (filmRunning || paused ? progress : 0) : 0})` }} />
              </span>
            ))}
          </div>
          <div className="scene-label" aria-live="off">
            <span className="scene-num">{String(scene + 1).padStart(2, "0")}<span className="faint"> / {String(SCENES.length).padStart(2, "0")}</span></span>
            <m.span key={current.title} className="scene-title"
              initial={reducedMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }}>
              {current.title} <span className="faint">· {current.caption}</span>
            </m.span>
          </div>
        </m.div>
      </div>
    </div>
  );
}
