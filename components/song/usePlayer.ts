'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { clamp } from '@/lib/format';

/** Playback of the real recording. `src` is null when a version has no audio file. */
export function usePlayer({ src, duration, title, artist }: { src: string | null; duration: number; title: string; artist: string }) {
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [failed, setFailed] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!src) return;
    const a = new Audio();
    a.preload = 'metadata';
    a.src = src;
    audio.current = a;
    let raf = 0;
    const show = () => setPosition(clamp(a.currentTime, 0, duration));
    const tick = () => {
      if (!a.seeking) show();
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      setPlaying(false);
      setWaiting(false);
    };
    const on: Record<string, () => void> = {
      play: () => setPlaying(true),
      playing: () => {
        setWaiting(false);
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(tick);
      },
      waiting: () => setWaiting(true),
      timeupdate: () => !a.seeking && !a.paused && show(), // keeps moving when the screen is off and rAF is paused
      pause: stop,
      ended: () => {
        stop();
        setPosition(duration);
      },
      error: () => {
        stop();
        setFailed(true);
      },
    };
    for (const [k, f] of Object.entries(on)) a.addEventListener(k, f);
    return () => {
      for (const [k, f] of Object.entries(on)) a.removeEventListener(k, f);
      cancelAnimationFrame(raf);
      a.pause();
      a.removeAttribute('src');
      a.load();
      audio.current = null;
    };
  }, [src, duration]);

  const seek = useCallback(
    (t: number) => {
      const to = clamp(t, 0, duration);
      setPosition(to);
      if (audio.current) audio.current.currentTime = to;
    },
    [duration],
  );

  const skip = useCallback((delta: number) => seek((audio.current?.currentTime ?? position) + delta), [seek, position]);

  const toggle = useCallback(() => {
    const a = audio.current;
    if (!a) return;
    if (!a.paused) return a.pause();
    if (failed) {
      // The signed link may have expired while the page sat open: ask for a fresh one.
      const at = position;
      setFailed(false);
      a.load();
      a.currentTime = at;
    }
    if (a.ended || position >= duration) seek(0);
    setWaiting(a.readyState < 3);
    a.play().catch((e: DOMException) => {
      if (e.name !== 'AbortError') {
        setWaiting(false);
        setFailed(true);
      }
    });
  }, [failed, position, duration, seek]);

  // Lock-screen and headphone controls.
  useEffect(() => {
    if (!playing || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    ms.metadata = new MediaMetadata({ title, artist, album: 'PBC Songwriters' });
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => audio.current?.play()],
      ['pause', () => audio.current?.pause()],
      ['seekbackward', () => skip(-10)],
      ['seekforward', () => skip(10)],
    ];
    for (const [k, f] of handlers) ms.setActionHandler(k, f);
    return () => {
      for (const [k] of handlers) ms.setActionHandler(k, null);
    };
  }, [playing, title, artist, skip]);

  return { position, playing, waiting, failed, available: !!src, seek, toggle, skip };
}
