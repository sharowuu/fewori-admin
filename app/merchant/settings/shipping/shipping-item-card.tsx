'use client';

import type { ReactNode } from 'react';
import { useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { Button, DropdownMenu, Icon, MenuDivider, MenuItem, Modal } from '@/components/morrow-ui';

type DeleteAction = (formData: FormData) => void | Promise<void>;

export function ShippingItemCard({
  title,
  subtitle,
  badge,
  deleteHiddenFields,
  deleteAction,
  deleteTitle,
  deleteDescription,
  deleteDisabled = false,
  deleteDisabledReason,
  children
}: {
  title: ReactNode;
  subtitle: ReactNode;
  badge?: ReactNode;
  deleteHiddenFields: ReactNode;
  deleteAction: DeleteAction;
  deleteTitle: string;
  deleteDescription: string;
  deleteDisabled?: boolean;
  deleteDisabledReason?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  function handleConfirmDelete() {
    setConfirmOpen(false);
    formRef.current?.requestSubmit();
  }

  return (
    <article className={`shipping-item-card${open ? ' is-open' : ''}`}>
      <form ref={formRef} action={deleteAction} className="shipping-item-card__delete-form" hidden>
        {deleteHiddenFields}
      </form>

      <div className="shipping-item-card__head">
        <div className="shipping-item-card__copy">
          <div className="shipping-item-card__title">
            <strong>{title}</strong>
            {badge}
          </div>
          <p>{subtitle}</p>
        </div>
        <DropdownMenu
          align="end"
          trigger={<Icon icon={MoreHorizontal} size="filter" />}
          triggerProps={{ className: 'mui-btn mui-btn--ghost mui-btn--icon-only', 'aria-label': '更多操作' }}
        >
          <MenuItem type="button" onClick={() => setOpen(current => !current)}>
            {open ? '收起编辑' : '编辑'}
          </MenuItem>
          <MenuDivider />
          <MenuItem
            type="button"
            danger
            disabled={deleteDisabled}
            title={deleteDisabled ? deleteDisabledReason : undefined}
            onClick={() => {
              if (!deleteDisabled) setConfirmOpen(true);
            }}
          >
            删除
          </MenuItem>
        </DropdownMenu>
      </div>
      {open ? <div className="shipping-item-card__body">{children}</div> : null}

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={deleteTitle}
        size="sm"
        footer={
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button variant="secondary" type="button" onClick={() => setConfirmOpen(false)}>
              取消
            </Button>
            <Button variant="danger" type="button" onClick={handleConfirmDelete}>
              确认删除
            </Button>
          </div>
        }
      >
        <div className="mui-stack" style={{ gap: 12 }}>
          <p className="mui-muted" style={{ margin: 0 }}>{deleteDescription}</p>
          <p className="mui-muted" style={{ margin: 0 }}>
            <strong>历史订单不会受到影响：</strong>
            已创建订单会继续保留购买时的运费规则和退款政策快照。
          </p>
        </div>
      </Modal>
    </article>
  );
}

export function NewShippingPanel({
  label,
  children,
  variant = 'block'
}: {
  label: string;
  children: ReactNode;
  /** header: trigger sits in panel head; open form wraps onto the next full-width row */
  variant?: 'block' | 'header';
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className={['shipping-new-panel', variant === 'header' ? 'shipping-new-panel--header' : null].filter(Boolean).join(' ')}>
      <button type="button" className="mui-btn mui-btn--secondary" onClick={() => setOpen(current => !current)}>
        {open ? '收起' : label}
      </button>
      {open ? <div className="shipping-new-panel__body">{children}</div> : null}
    </div>
  );
}
