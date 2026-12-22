'use client';

import type { ReactNode } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from './Button';
import { getFocusable, trapTab } from './focus-trap';
import { MOTION_EXIT_MS, usePresence } from './presence';

export type ModalProps = {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** When true, clicking scrim closes. Default true. */
  closeOnScrim?: boolean;
};

export function Modal({ open, onClose, title, children, footer, size = 'md', closeOnScrim = true }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();
  const { mounted, entered, leaving } = usePresence(open, MOTION_EXIT_MS.modal);
  const [domReady, setDomReady] = useState(false);

  useEffect(() => {
    setDomReady(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;

    // Move focus into the dialog: first focusable control, otherwise the panel itself.
    if (panel) {
      const target = getFocusable(panel).find((el) => !el.closest('.mui-modal__close')) ?? getFocusable(panel)[0];
      (target ?? panel).focus();
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (panelRef.current) trapTab(e, panelRef.current);
    };
    // If focus escapes the dialog by any other means, pull it back.
    const onFocusIn = (e: FocusEvent) => {
      const p = panelRef.current;
      if (p && e.target instanceof Node && !p.contains(e.target)) {
        (getFocusable(p)[0] ?? p).focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocusIn);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocusIn);
      document.body.style.overflow = prev;
      if (trigger && typeof trigger.focus === 'function' && document.contains(trigger)) {
        trigger.focus();
      }
    };
  }, [open]);

  if (!mounted || !domReady) return null;

  return createPortal(
    <div
      className="mui-modal-root fewori-ui"
      role="presentation"
      data-motion={entered ? 'open' : 'closed'}
      aria-hidden={leaving ? true : undefined}
    >
      <div
        className="mui-modal__scrim"
        onClick={closeOnScrim ? onClose : undefined}
        aria-hidden
      />
      <div
        ref={panelRef}
        className={`mui-modal__panel mui-modal__panel--${size}`}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : '对话框'}
      >
        <div className="mui-modal__close">
          <Button variant="ghost" iconOnly icon={X} aria-label="关闭" onClick={onClose} />
        </div>
        {title ? (
          <h2 className="mui-modal__title" id={titleId}>
            {title}
          </h2>
        ) : null}
        <div className="mui-modal__body">{children}</div>
        {footer ? <div className="mui-modal__footer">{footer}</div> : null}
      </div>
    </div>,
    document.body
  );
}
