import { useEffect, useRef, useState } from "react";
import videoH264 from "../../assets/videos/bramwell-logistics.mp4";
import videoHevc from "../../assets/videos/bramwell-logistics.hevc.mp4";
import videoMobile from "../../assets/videos/bramwell-logistics-mobile.mp4";
import poster from "../../assets/images/bramwell-poster.jpg";
import posterMobile from "../../assets/images/bramwell-poster-mobile.jpg";

/**
 * Scene boundaries of bramwell-logistics.mp4 (25.8 s loop), at the middle of each crossfade.
 * They come from the edit in scripts/video/compose.swift – change both together.
 */
export const SCENES = [
  { start: 0, title: "Alpine corridor", caption: "Mountain highway" },
  { start: 4.6, title: "Forest highway", caption: "Tree-lined corridor" },
  { start: 9.4, title: "Valley convoy", caption: "Fleet on the move" },
  { start: 14.2, title: "Viaduct crossing", caption: "Above the canyon" },
  { start: 20.0, title: "Golden hour", caption: "Towards the horizon" },
] as const;
const LOOP_SEAM = 25.2; // the last crossfade returns to scene 1

export type VideoStatus = "loading" | "playing" | "paused" | "blocked" | "failed";
const sceneAt = (t: number) => (t >= LOOP_SEAM ? 0 : SCENES.reduce((i, s, k) => (t >= s.start ? k : i), 0));

/** Compact screens and data-saver connections get the 360p encode (2.3 MB instead of 4.8–7.8 MB). */
function wantsCompact() {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return window.matchMedia("(max-width: 760px)").matches || conn?.saveData === true;
}

/**
 * Full-bleed looping brand film. The poster is painted first (it is the LCP element), the video fades in once it
 * is actually playing, and any failure leaves the poster in place – sign-in never waits on the video.
 */
export function CinematicBackground({ paused, playRequest, reducedMotion, onScene, onStatus, onProgress, leaving }: {
  paused: boolean;
  playRequest: number;
  reducedMotion: boolean;
  onScene: (index: number) => void;
  onStatus: (s: VideoStatus) => void;
  onProgress?: (fractionOfScene: number) => void;
  leaving?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [compact] = useState(wantsCompact);
  const [visible, setVisible] = useState(false);
  const status = useRef<VideoStatus>("loading");
  const set = (s: VideoStatus) => { status.current = s; onStatus(s); };

  // Play / pause follows the user's control and tab visibility (reduced motion arrives here as `paused`).
  useEffect(() => {
    const v = ref.current;
    if (!v || status.current === "failed") return;
    const sync = () => {
      if (paused || document.hidden) { v.pause(); return; }
      v.play().catch(() => { if (!v.error) set("blocked"); }); // autoplay policy: poster + play control stay
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, playRequest]);

  const lastScene = useRef(0);
  const onTime = () => {
    const v = ref.current!;
    const i = sceneAt(v.currentTime);
    if (i !== lastScene.current) { lastScene.current = i; onScene(i); }
    if (onProgress) {
      const start = SCENES[i]!.start;
      const end = i + 1 < SCENES.length ? SCENES[i + 1]!.start : LOOP_SEAM;
      onProgress(v.currentTime >= LOOP_SEAM ? 0 : Math.min(1, (v.currentTime - start) / (end - start)));
    }
  };
  const fail = () => { setVisible(false); set("failed"); };

  return (
    <div className={`cine${leaving ? " cine-leaving" : ""}`} aria-hidden>
      <img className="cine-poster" src={compact ? posterMobile : poster} alt="" fetchPriority="high" decoding="async" />
      <video
        ref={ref}
        className={`cine-video${visible ? " is-visible" : ""}`}
        muted
        loop
        playsInline
        autoPlay={!paused}
        preload={reducedMotion ? "metadata" : "auto"}
        poster={compact ? posterMobile : poster}
        disablePictureInPicture
        disableRemotePlayback
        onPlaying={() => { setVisible(true); set("playing"); }}
        onPause={() => { if (status.current === "playing") set("paused"); }}
        onTimeUpdate={onTime}
        onError={fail}
      >
        {compact ? (
          <source src={videoMobile} type="video/mp4" onError={fail} />
        ) : (
          <>
            <source src={videoHevc} type='video/mp4; codecs="hvc1"' />
            <source src={videoH264} type="video/mp4" onError={fail} />
          </>
        )}
      </video>
      <div className="cine-grade" />
      <div className="cine-vignette" />
    </div>
  );
}
