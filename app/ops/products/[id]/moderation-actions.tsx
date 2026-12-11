'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFormStatus } from 'react-dom';
import {
  approveProductReviewAction,
  blockProductAction,
  rejectProductReviewAction,
  restoreProductAction
} from '@/app/ops/product-actions';

type ModerationAction = 'approve' | 'reject' | 'block' | 'restore';

type ModerationActionBarProps = {
  productId: string;
  pendingReviewId: string | null;
  isBlocked: boolean;
  kycApproved: boolean;
};

function PendingSubmitButton({
  children,
  danger = false
}: {
  children: ReactNode;
  danger?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      className={danger ? 'template-confirm-danger' : 'template-confirm-primary'}
      type="submit"
      disabled={pending}
    >
      {pending ? '处理中…' : children}
    </button>
  );
}

export function ModerationActionBar({
  productId,
  pendingReviewId,
  isBlocked,
  kycApproved
}: ModerationActionBarProps) {
  const [activeAction, setActiveAction] = useState<ModerationAction | null>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!activeAction) return;

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const focusFrame = window.requestAnimationFrame(() => {
      dialogRef.current?.querySelector<HTMLElement>('textarea, .template-confirm-primary, .template-confirm-danger')?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setActiveAction(null);
    }

    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [activeAction]);

  function openAction(action: ModerationAction) {
    if ((action === 'approve' || action === 'reject') && !pendingReviewId) return;
    if (action === 'approve' && !kycApproved) return;
    setActiveAction(action);
  }

  function closeAfterSubmit() {
    setActiveAction(null);
  }

  const actionCopy = activeAction === 'approve'
    ? {
        title: '通过这次审核？',
        description: '通过后商品会立即发布，审核快照中的商品、运费和退款政策将成为本轮上架依据。'
      }
    : activeAction === 'reject'
      ? {
          title: '驳回这次审核？',
          description: '驳回后商家会收到通知，并可以修改商品后重新提交。'
        }
      : activeAction === 'block'
        ? {
            title: '封禁这个商品？',
            description: '封禁后商品立即停止展示，商家端转为只读，且不能自行恢复或重新送审。'
          }
        : {
            title: '解除商品封禁？',
            description: '解除后商品会变为“已下架”，不会自动重新发布；商家仍需修改并重新提交审核。'
          };

  return (
    <>
      <div className="moderation-header-actions">
        <span className="moderation-header-actions-label">审核操作</span>
        <div className="moderation-quick-actions" role="group" aria-label="审核操作">
          <button
            className="moderation-action-button approve"
            type="button"
            disabled={!pendingReviewId || !kycApproved}
            title={!pendingReviewId
              ? '当前没有待处理的审核记录'
              : !kycApproved
                ? '商家支付资质尚未通过或已失效，当前不能发布商品'
                : undefined}
            onClick={() => openAction('approve')}
          >
            通过并发布
          </button>
          <button
            className="moderation-action-button reject"
            type="button"
            disabled={!pendingReviewId}
            title={!pendingReviewId ? '当前没有待处理的审核记录' : undefined}
            onClick={() => openAction('reject')}
          >
            驳回审核
          </button>
          {isBlocked ? (
            <button
              className="moderation-action-button restore"
              type="button"
              onClick={() => openAction('restore')}
            >
              解除封禁
            </button>
          ) : (
            <button
              className="moderation-action-button block"
              type="button"
              onClick={() => openAction('block')}
            >
              封禁商品
            </button>
          )}
        </div>
      </div>

      {activeAction ? createPortal(
        <div
          className="template-confirm-overlay"
          onClick={event => {
            if (event.target === event.currentTarget) setActiveAction(null);
          }}
        >
          <section
            ref={dialogRef}
            className="template-confirm-dialog moderation-decision-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
          >
            <div className="moderation-decision-head">
              <div>
                <p className="eyebrow">Moderation action</p>
                <h2 id={titleId}>{actionCopy.title}</h2>
              </div>
              <button
                className="moderation-decision-close"
                type="button"
                aria-label="关闭弹窗"
                onClick={() => setActiveAction(null)}
              >
                ×
              </button>
            </div>
            <p id={descriptionId} className="template-confirm-description">{actionCopy.description}</p>

            {activeAction === 'approve' ? (
              <form action={approveProductReviewAction} className="moderation-decision-form" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="reviewId" value={pendingReviewId || ''} />
                <input type="hidden" name="productId" value={productId} />
                {(pendingReviewId && <div className="moderation-record-reference"><span>当前审核记录</span><code>{pendingReviewId}</code></div>) || null}
                <label className="moderation-decision-field">
                  <span>审核备注 <small>选填 · 仅平台内部可见</small></span>
                  <textarea name="note" rows={4} maxLength={1000} placeholder="记录本次审核依据或补充说明" />
                </label>
                <div className="template-confirm-actions">
                  <button className="quiet-button" type="button" onClick={() => setActiveAction(null)}>取消</button>
                  <PendingSubmitButton>通过并发布</PendingSubmitButton>
                </div>
              </form>
            ) : null}

            {activeAction === 'reject' ? (
              <form action={rejectProductReviewAction} className="moderation-decision-form" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="reviewId" value={pendingReviewId || ''} />
                {(pendingReviewId && <div className="moderation-record-reference"><span>当前审核记录</span><code>{pendingReviewId}</code></div>) || null}
                <label className="moderation-decision-field">
                  <span>驳回原因 <small>必填 · 商家可见</small></span>
                  <textarea name="reason" rows={4} maxLength={1000} minLength={2} required placeholder="请清楚说明需要修改的内容" />
                </label>
                <label className="moderation-decision-field">
                  <span>内部备注 <small>选填 · 仅平台内部可见</small></span>
                  <textarea name="note" rows={3} maxLength={1000} placeholder="补充内部审核记录" />
                </label>
                <div className="template-confirm-actions">
                  <button className="quiet-button" type="button" onClick={() => setActiveAction(null)}>取消</button>
                  <PendingSubmitButton danger>确认驳回</PendingSubmitButton>
                </div>
              </form>
            ) : null}

            {activeAction === 'block' ? (
              <form action={blockProductAction} className="moderation-decision-form" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="productId" value={productId} />
                <label className="moderation-decision-field">
                  <span>封禁原因 <small>必填 · 商家可见</small></span>
                  <textarea name="reason" rows={4} maxLength={1000} minLength={2} required placeholder="说明违反的规则或风险" />
                </label>
                <div className="template-confirm-warning">
                  <strong>历史订单不会受到影响</strong>
                  <span>已创建订单会继续保留购买时的交易快照。</span>
                </div>
                <div className="template-confirm-actions">
                  <button className="quiet-button" type="button" onClick={() => setActiveAction(null)}>取消</button>
                  <PendingSubmitButton danger>确认封禁</PendingSubmitButton>
                </div>
              </form>
            ) : null}

            {activeAction === 'restore' ? (
              <form action={restoreProductAction} className="moderation-decision-form" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="productId" value={productId} />
                <label className="moderation-decision-field">
                  <span>解除封禁说明 <small>选填</small></span>
                  <textarea name="reason" rows={4} maxLength={1000} placeholder="记录解除限制的原因" />
                </label>
                <div className="template-confirm-actions">
                  <button className="quiet-button" type="button" onClick={() => setActiveAction(null)}>取消</button>
                  <PendingSubmitButton>确认解除</PendingSubmitButton>
                </div>
              </form>
            ) : null}
          </section>
        </div>,
        document.body
      ) : null}
    </>
  );
}
