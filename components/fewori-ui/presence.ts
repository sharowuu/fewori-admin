'use client';

import { useEffect, useState } from 'react';

/** Leave durations (ms) from motion-spec.md, used to keep a closing element mounted until its leave transition ends. */
export const MOTION_EXIT_MS = {
  pop: 120,
  drawer: 200,
  toast: 160,
  modal: 140
} as const;

const REDUCED_MOTION_EXIT_MS = 100;

function exitDuration(exitMs: number) {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return Math.min(exitMs, REDUCED_MOTION_EXIT_MS);
  }
  return exitMs;
}

/**
 * Keeps an overlay mounted while it plays its leave transition.
 * - `mounted`: render the element (true while open, and during the leave transition).
 * - `entered`: apply the "open" visual state. False on the first frame after mount
 *   (so the enter transition runs) and false while leaving.
 */
export function usePresence(open: boolean, exitMs: number) {
  const [mounted, setMounted] = useState(open);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    setEntered(false);
    if (!mounted) return;
    const timer = window.setTimeout(() => setMounted(false), exitDuration(exitMs) + 40);
    return () => window.clearTimeout(timer);
  }, [open, mounted, exitMs]);

  useEffect(() => {
    if (!mounted || !open || entered) return;
    let inner = 0;
    const outer = window.requestAnimationFrame(() => {
      inner = window.requestAnimationFrame(() => setEntered(true));
    });
    // Fallback when animation frames are throttled (e.g. background tab).
    const fallback = window.setTimeout(() => setEntered(true), 60);
    return () => {
      window.cancelAnimationFrame(outer);
      window.cancelAnimationFrame(inner);
      window.clearTimeout(fallback);
    };
  }, [mounted, open, entered]);

  return { mounted, entered: entered && open, leaving: mounted && !open };
}
