'use client';

import { type MouseEvent, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export function ConfirmSubmitButton({
  children,
  title,
  description,
  warning,
  confirmLabel = '确认',
  eyebrow = 'Confirm action',
  className = 'primary-button',
  danger = false
}: {
  children: React.ReactNode;
  title: string;
  description: string;
  warning?: string;
  confirmLabel?: string;
  eyebrow?: string;
  className?: string;
  danger?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const bypassConfirmRef = useRef(false);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!open) return;

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const focusFrame = window.requestAnimationFrame(() => cancelRef.current?.focus());

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [open]);

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (bypassConfirmRef.current) {
      bypassConfirmRef.current = false;
      return;
    }

    event.preventDefault();
    setOpen(true);
  }

  function handleConfirm() {
    const trigger = triggerRef.current;
    if (!trigger?.form) return;

    bypassConfirmRef.current = true;
    setOpen(false);
    trigger.click();
  }

  return (
    <>
      <button
        ref={triggerRef}
        className={className}
        type="submit"
        aria-haspopup="dialog"
        onClick={handleClick}
      >
        {children}
      </button>

      {open ? createPortal(
        <div
          className="template-confirm-overlay"
          onClick={event => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <section
            className="template-confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
          >
            <p className="eyebrow">{eyebrow}</p>
            <h2 id={titleId}>{title}</h2>
            <p id={descriptionId} className="template-confirm-description">{description}</p>
            {warning ? (
              <div className="template-confirm-warning">
                <strong>请注意</strong>
                <span>{warning}</span>
              </div>
            ) : null}
            <div className="template-confirm-actions">
              <button ref={cancelRef} className="quiet-button" type="button" onClick={() => setOpen(false)}>
                取消
              </button>
              <button
                className={danger ? 'template-confirm-danger' : 'template-confirm-primary'}
                type="button"
                onClick={handleConfirm}
              >
                {confirmLabel}
              </button>
            </div>
          </section>
        </div>,
        document.body
      ) : null}
    </>
  );
}
