"use client";

import { useEffect, useRef, useState } from "react";
import type { SourceToRecall } from "./source-to-recall/index.js";

/** Decorative animation behind the home hero: a page becomes a practice card linked to its source. */
export function HeroBackdrop() {
  const host = useRef<HTMLDivElement>(null);
  const animation = useRef<SourceToRecall | null>(null);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Loaded after the page, so Three.js does not delay the first paint.
    import("./source-to-recall/index.js")
      .then(({ createSourceToRecall }) => {
        if (cancelled || !host.current) return;
        animation.current = createSourceToRecall(host.current, { transparent: true });
        setReady(true);
      })
      .catch(() => { /* No WebGL, or offline before the chunk was cached: the plain hero remains. */ });
    return () => {
      cancelled = true;
      animation.current?.dispose();
      animation.current = null;
    };
  }, []);

  function toggle() {
    if (paused) animation.current?.play();
    else animation.current?.pause();
    setPaused(!paused);
  }

  return (
    <>
      <div className="hero-backdrop" ref={host} aria-hidden="true" />
      {ready && (
        <button className="hero-motion-toggle" type="button" onClick={toggle} aria-label={paused ? "Play background animation" : "Pause background animation"}>
          <span aria-hidden="true">{paused ? "▶" : "❚❚"}</span>
        </button>
      )}
    </>
  );
}
