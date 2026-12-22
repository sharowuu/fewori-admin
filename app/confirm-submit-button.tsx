'use client';

import { type MouseEvent, useRef, useState } from 'react';
import { Modal, Button } from '@/components/fewori-ui';

export function ConfirmSubmitButton({
  children,
  title,
  description,
  warning,
  confirmLabel = '确认',
  eyebrow = '',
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
  const bypassConfirmRef = useRef(false);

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
    const form = trigger?.form;
    if (!trigger || !form) return;

    // Prefer requestSubmit so the server action runs even when the trigger
    // lives inside a portaled dropdown that may close on the next paint.
    bypassConfirmRef.current = true;
    setOpen(false);
    if (typeof form.requestSubmit === 'function') {
      form.requestSubmit(trigger);
    } else {
      trigger.click();
    }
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

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        size="sm"
        footer={
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button variant="secondary" type="button" onClick={() => setOpen(false)}>
              取消
            </Button>
            <Button variant={danger ? 'danger' : 'primary'} type="button" onClick={handleConfirm}>
              {confirmLabel}
            </Button>
          </div>
        }
      >
        <div className="mui-stack" style={{ gap: 12 }}>
          {eyebrow ? <p className="mui-tiny" style={{ margin: 0 }}>{eyebrow}</p> : null}
          <p className="mui-muted" style={{ margin: 0 }}>{description}</p>
          {warning ? (
            <p className="mui-muted" style={{ margin: 0 }}>
              <strong>请注意：</strong>
              {warning}
            </p>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
