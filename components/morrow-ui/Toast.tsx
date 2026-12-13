'use client';

import type { ReactNode } from 'react';
import { Check, CircleAlert, Info, X } from 'lucide-react';
import { Icon } from './Icon';

export type ToastTone = 'success' | 'error' | 'info';

export type ToastProps = {
  children: ReactNode;
  tone?: ToastTone;
  onClose?: () => void;
  className?: string;
  /** Enter/leave motion state. Omit for static previews (no motion). */
  motion?: 'open' | 'closed';
};

/** White toast (§7.8). Status is conveyed by icon + text, never colour alone. */
export function Toast({ children, tone = 'info', onClose, className, motion }: ToastProps) {
  const icon = tone === 'success' ? Check : tone === 'error' ? CircleAlert : Info;
  return (
    <div
      className={['mui-toast', `mui-toast--${tone}`, motion ? 'mui-motion-toast' : null, className].filter(Boolean).join(' ')}
      data-motion={motion}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <Icon icon={icon} size={16} className={`mui-toast__icon mui-toast__icon--${tone}`} />
      <span className="mui-toast__text">{children}</span>
      {onClose ? (
        <button type="button" className="mui-toast__close" aria-label="关闭提示" onClick={onClose}>
          <Icon icon={X} size={13} />
        </button>
      ) : null}
    </div>
  );
}

/** Fixed container: horizontally centred, 48px from the bottom of the viewport. */
export function ToastViewport({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={['mui-toast-viewport', className].filter(Boolean).join(' ')} aria-live="polite">
      {children}
    </div>
  );
}
