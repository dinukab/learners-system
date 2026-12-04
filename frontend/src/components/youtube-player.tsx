"use client";

import { useEffect, useRef } from "react";

/* Minimal typings for the YouTube IFrame API. */
interface YTPlayer {
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getPlaybackRate(): number;
  destroy(): void;
}
interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      host?: string;
      videoId: string;
      width?: string;
      height?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (e: { target: YTPlayer }) => void;
        onStateChange?: (e: { data: number; target: YTPlayer }) => void;
      };
    },
  ) => YTPlayer;
  PlayerState: { ENDED: 0; PLAYING: 1; PAUSED: 2; BUFFERING: 3 };
}
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;
function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPromise ??= new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT) resolve(window.YT);
    };
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      reject(new Error("Could not load the YouTube player"));
    };
    document.head.appendChild(script);
  });
  return apiPromise;
}

export type WatchedRange = [number, number];
export interface ProgressReport {
  positionSeconds: number;
  ranges: WatchedRange[];
}

/** How often to report while playing. */
const REPORT_EVERY_MS = 15_000;
const TICK_MS = 500;

/**
 * An embedded YouTube video. With `onProgress` it records which parts were
 * actually played (not skipped) and reports them every 15 s, on pause, at the
 * end, and when the page is hidden or closed.
 */
export function YouTubePlayer({
  videoId,
  title,
  startSeconds = 0,
  onReady,
  onProgress,
}: {
  videoId: string;
  title: string;
  startSeconds?: number;
  onReady?: (durationSeconds: number) => void;
  /** Resolve to `false` to drop the ranges (not accepted); reject to retry them later. */
  onProgress?: (report: ProgressReport) => Promise<boolean | void>;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onReady, onProgress });
  useEffect(() => {
    callbacks.current = { onReady, onProgress };
  });
  // Read once per video so progress saves don't restart the player.
  const startRef = useRef(startSeconds);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let player: YTPlayer | null = null;
    let cancelled = false;
    let tick: ReturnType<typeof setInterval> | undefined;
    let lastTime: number | null = null;
    let pending: WatchedRange[] = [];
    let lastReport = 0;
    let sending = false;

    const flush = (force = false) => {
      const send = callbacks.current.onProgress;
      if (!player || !send || sending) return;
      if (!force && pending.length === 0) return;
      const ranges = pending;
      pending = [];
      lastReport = Date.now();
      sending = true;
      send({ positionSeconds: player.getCurrentTime(), ranges })
        .catch(() => {
          pending = [...ranges, ...pending]; // retry with the next report
        })
        .finally(() => {
          sending = false;
        });
    };

    const sample = () => {
      if (!player) return;
      const now = player.getCurrentTime();
      const rate = Math.max(player.getPlaybackRate?.() ?? 1, 1);
      if (lastTime !== null && now > lastTime && now - lastTime <= (TICK_MS / 1000) * rate * 2 + 0.5) {
        const last = pending.at(-1);
        if (last && Math.abs(last[1] - lastTime) < 0.001) last[1] = now;
        else pending.push([lastTime, now]);
      }
      lastTime = now;
      if (Date.now() - lastReport >= REPORT_EVERY_MS) flush();
    };

    const wrapper = document.createElement("div");
    host.replaceChildren(wrapper);

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        const start = Math.floor(startRef.current);
        player = new YT.Player(wrapper, {
          host: "https://www.youtube-nocookie.com",
          videoId,
          width: "100%",
          height: "100%",
          playerVars: { rel: 0, modestbranding: 1, playsinline: 1, ...(start > 0 ? { start } : {}) },
          events: {
            onReady: (e) => {
              const iframe = host.querySelector("iframe");
              if (iframe) iframe.title = title;
              callbacks.current.onReady?.(Math.round(e.target.getDuration()));
            },
            onStateChange: (e) => {
              if (e.data === YT.PlayerState.PLAYING) {
                lastTime = e.target.getCurrentTime();
                if (lastReport === 0) flush(true); // starts the server's clock
                clearInterval(tick);
                tick = setInterval(sample, TICK_MS);
              } else {
                sample();
                clearInterval(tick);
                lastTime = null;
                if (e.data === YT.PlayerState.PAUSED || e.data === YT.PlayerState.ENDED) flush();
              }
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) host.textContent = "The video could not be loaded. Check your internet connection and reload the page.";
      });

    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onHide);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onHide);
      clearInterval(tick);
      if (player) {
        sample();
        flush();
        player.destroy();
      }
    };
  }, [videoId, title]);

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black text-sm text-white">
      <div ref={hostRef} className="absolute inset-0 grid place-items-center p-4 text-center [&_iframe]:size-full" />
    </div>
  );
}
