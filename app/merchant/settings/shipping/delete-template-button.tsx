'use client';

import { type MouseEvent, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type DeleteAction = (formData: FormData) => void | Promise<void>;

export function DeleteTemplateButton({
  action,
  title,
  description,
  disabled = false,
  disabledReason
}: {
  action: DeleteAction;
  title: string;
  description: string;
  disabled?: boolean;
  disabledReason?: string;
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

  function handleTriggerClick(event: MouseEvent<HTMLButtonElement>) {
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
        className="template-delete-button"
        type="submit"
        formAction={action}
        formNoValidate
        disabled={disabled}
        title={disabled ? disabledReason : undefined}
        aria-haspopup="dialog"
        onClick={handleTriggerClick}
      >
        删除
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
            <p className="eyebrow">Delete template</p>
            <h2 id={titleId}>{title}</h2>
            <p id={descriptionId} className="template-confirm-description">{description}</p>
            <div className="template-confirm-warning">
              <strong>历史订单不会受到影响</strong>
              <span>已创建订单会继续保留购买时的运费规则和退款政策快照。</span>
            </div>
            <div className="template-confirm-actions">
              <button ref={cancelRef} className="quiet-button" type="button" onClick={() => setOpen(false)}>
                取消
              </button>
              <button className="template-confirm-danger" type="button" onClick={handleConfirm}>
                确认删除
              </button>
            </div>
          </section>
        </div>,
        document.body
      ) : null}
    </>
  );
}
