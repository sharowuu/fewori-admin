'use client';

import { type MouseEvent, useRef, useState, type ReactNode } from 'react';
import { Button, Modal } from '@/components/morrow-ui';

type DeleteAction = (formData: FormData) => void | Promise<void>;

export function DeleteTemplateButton({
  action,
  title,
  description,
  disabled = false,
  disabledReason,
  className = 'template-delete-button',
  children = '删除'
}: {
  action?: DeleteAction;
  title: string;
  description: string;
  disabled?: boolean;
  disabledReason?: string;
  className?: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const bypassConfirmRef = useRef(false);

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
        className={className}
        type="submit"
        formAction={action}
        formNoValidate
        disabled={disabled}
        title={disabled ? disabledReason : undefined}
        aria-haspopup="dialog"
        onClick={handleTriggerClick}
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
            <Button variant="danger" type="button" onClick={handleConfirm}>
              确认删除
            </Button>
          </div>
        }
      >
        <div className="mui-stack" style={{ gap: 12 }}>
          <p className="mui-muted" style={{ margin: 0 }}>{description}</p>
          <p className="mui-muted" style={{ margin: 0 }}>
            <strong>历史订单不会受到影响：</strong>
            已创建订单会继续保留购买时的运费规则和退款政策快照。
          </p>
        </div>
      </Modal>
    </>
  );
}
