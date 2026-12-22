'use client';

import type { ReactNode } from 'react';
import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button';
import { getFocusable, trapTab } from './focus-trap';
import { MOTION_EXIT_MS, usePresence } from './presence';

export type DrawerProps = {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  /** Default right. */
  side?: 'right' | 'left';
  closeOnScrim?: boolean;
  className?: string;
};

export function Drawer({
  open,
  onClose,
  title,
  children,
  side = 'right',
  closeOnScrim = true,
  className
}: DrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();
  const { mounted, entered, leaving } = usePresence(open, MOTION_EXIT_MS.drawer);

  useEffect(() => {
    if (!open) return;
    const trigger = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    if (panel) {
      const target = getFocusable(panel).find(el => !el.closest('.mui-drawer__close')) ?? getFocusable(panel)[0];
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

  if (!mounted) return null;

  return (
    <div
      className={['mui-drawer-root', className].filter(Boolean).join(' ')}
      role="presentation"
      data-motion={entered ? 'open' : 'closed'}
      aria-hidden={leaving ? true : undefined}
    >
      <div
        className="mui-drawer__scrim"
        onClick={closeOnScrim ? onClose : undefined}
        aria-hidden
      />
      <div
        ref={panelRef}
        className={['mui-drawer__panel', 'mui-drawer__panel--' + side].join(' ')}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : '抽屉'}
      >
        <div className="mui-drawer__head">
          {title ? (
            <h2 className="mui-drawer__title" id={titleId}>
              {title}
            </h2>
          ) : (
            <span />
          )}
          <div className="mui-drawer__close">
            <Button variant="ghost" iconOnly icon={X} aria-label="关闭" onClick={onClose} />
          </div>
        </div>
        <div className="mui-drawer__body">{children}</div>
      </div>
    </div>
  );
}
