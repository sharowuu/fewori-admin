'use client';

import { useEffect, useState } from 'react';
import { Toast, ToastViewport, type ToastTone } from './Toast';
import { MOTION_EXIT_MS, usePresence } from './presence';

const DEFAULT_DURATION_MS = 3000;

export type EphemeralToastProps = {
  message: string;
  tone?: ToastTone;
  /** Auto-dismiss after this many ms. Default 3000. */
  durationMs?: number;
};

/**
 * One-shot toast for post-action feedback. Mounted with a message, it appears in
 * the existing ToastViewport (bottom-center, 48px from bottom) and disappears
 * after durationMs. Persistent status copy should stay as Notice, not toast.
 */
export function EphemeralToast({ message, tone = 'success', durationMs = DEFAULT_DURATION_MS }: EphemeralToastProps) {
  const [visible, setVisible] = useState(Boolean(message));
  // Stays mounted through the leave transition (auto-dismiss or close button) before removal.
  const { mounted, entered } = usePresence(visible && Boolean(message), MOTION_EXIT_MS.toast);

  useEffect(() => {
    if (!message) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), durationMs);
    return () => window.clearTimeout(timer);
  }, [message, durationMs]);

  if (!mounted || !message) return null;

  return (
    <ToastViewport>
      <Toast tone={tone} motion={entered ? 'open' : 'closed'} onClose={() => setVisible(false)}>
        {message}
      </Toast>
    </ToastViewport>
  );
}
