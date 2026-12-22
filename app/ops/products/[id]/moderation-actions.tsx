'use client';

import { type ReactNode, useState } from 'react';
import { useFormStatus } from 'react-dom';
import {
  approveProductReviewAction,
  blockProductAction,
  rejectProductReviewAction,
  restoreProductAction
} from '@/app/ops/product-actions';
import { MoreHorizontal } from 'lucide-react';
import { Button, DropdownMenu, Icon, Modal, Textarea } from '@/components/fewori-ui';

type ModerationAction = 'approve' | 'reject' | 'block' | 'restore';

type ModerationActionBarProps = {
  productId: string;
  pendingReviewId: string | null;
  isBlocked: boolean;
  kycApproved: boolean;
  productSlug?: string | null;
  showProductPage?: boolean;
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
    <Button variant={danger ? 'danger' : 'primary'} type="submit" loading={pending} disabled={pending}>
      {pending ? '处理中…' : children}
    </Button>
  );
}

export function ModerationActionBar({
  productId,
  pendingReviewId,
  isBlocked,
  kycApproved,
  productSlug,
  showProductPage = false
}: ModerationActionBarProps) {
  const [activeAction, setActiveAction] = useState<ModerationAction | null>(null);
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
        <div className="moderation-quick-actions" role="group" aria-label="审核操作">
          {pendingReviewId ? (
            <>
              <button
                className="mui-btn mui-btn--primary"
                type="button"
                disabled={!kycApproved}
                title={!kycApproved
                  ? '商家支付资质尚未通过或已失效，当前不能发布商品'
                  : undefined}
                onClick={() => openAction('approve')}
              >
                通过并发布
              </button>
              <button
                className="mui-btn mui-btn--secondary"
                type="button"
                onClick={() => openAction('reject')}
              >
                驳回
              </button>
            </>
          ) : (
            <>
              {showProductPage && productSlug ? (
                <a
                  className="mui-btn mui-btn--secondary"
                  href={`/p/${encodeURIComponent(productSlug)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  打开商品页
                </a>
              ) : null}
              {isBlocked ? (
                <button
                  className="mui-btn mui-btn--secondary"
                  type="button"
                  onClick={() => openAction('restore')}
                >
                  解除封禁
                </button>
              ) : (
                <button
                  className="mui-btn mui-btn--secondary"
                  type="button"
                  onClick={() => openAction('block')}
                >
                  封禁商品
                </button>
              )}
            </>
          )}
          {pendingReviewId ? (
            <DropdownMenu
              align="end"
              trigger={<Icon icon={MoreHorizontal} size="filter" />}
              triggerProps={{ className: 'mui-btn mui-btn--ghost mui-btn--icon-only', 'aria-label': '更多操作' }}
            >
              {showProductPage && productSlug ? (
                <li role="none">
                  <a className="mui-menu__item" href={`/p/${encodeURIComponent(productSlug)}`} target="_blank" rel="noreferrer" role="menuitem" tabIndex={-1}>
                    <span>打开商品页</span>
                  </a>
                </li>
              ) : null}
              {isBlocked ? (
                <li role="none">
                  <button type="button" className="mui-menu__item" role="menuitem" tabIndex={-1} onClick={() => openAction('restore')}>
                    <span>解除封禁</span>
                  </button>
                </li>
              ) : (
                <li role="none">
                  <button type="button" className="mui-menu__item mui-menu__item--danger" role="menuitem" tabIndex={-1} onClick={() => openAction('block')}>
                    <span>封禁商品</span>
                  </button>
                </li>
              )}
            </DropdownMenu>
          ) : null}
        </div>
      </div>

      {activeAction ? (
        <Modal open onClose={() => setActiveAction(null)} title={actionCopy.title} size="md">
          <div className="mui-stack">
            <p className="mui-muted" style={{ margin: 0 }}>{actionCopy.description}</p>
            {activeAction === 'approve' ? (
              <form action={approveProductReviewAction} className="mui-stack" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="reviewId" value={pendingReviewId || ''} />
                <input type="hidden" name="productId" value={productId} />
                {(pendingReviewId && <div className="moderation-record-reference"><span>当前审核记录</span><code>{pendingReviewId}</code></div>) || null}
                <Textarea name="note" rows={4} maxLength={1000} placeholder="记录本次审核依据或补充说明" label="审核备注" hint="选填 · 仅平台内部可见" />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <Button variant="secondary" type="button" onClick={() => setActiveAction(null)}>取消</Button>
                  <PendingSubmitButton>通过并发布</PendingSubmitButton>
                </div>
              </form>
            ) : null}
            {activeAction === 'reject' ? (
              <form action={rejectProductReviewAction} className="mui-stack" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="reviewId" value={pendingReviewId || ''} />
                {(pendingReviewId && <div className="moderation-record-reference"><span>当前审核记录</span><code>{pendingReviewId}</code></div>) || null}
                <Textarea name="reason" rows={4} maxLength={1000} minLength={2} required placeholder="请清楚说明需要修改的内容" label="驳回原因" hint="必填 · 商家可见" />
                <Textarea name="note" rows={3} maxLength={1000} placeholder="补充内部审核记录" label="内部备注" hint="选填 · 仅平台内部可见" />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <Button variant="secondary" type="button" onClick={() => setActiveAction(null)}>取消</Button>
                  <PendingSubmitButton danger>确认驳回</PendingSubmitButton>
                </div>
              </form>
            ) : null}
            {activeAction === 'block' ? (
              <form action={blockProductAction} className="mui-stack" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="productId" value={productId} />
                <Textarea name="reason" rows={4} maxLength={1000} minLength={2} required placeholder="说明违反的规则或风险" label="封禁原因" hint="必填 · 商家可见" />
                <div
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: 'var(--warning-bg)',
                    color: 'var(--warning-text)'
                  }}
                >
                  <strong>历史订单不会受到影响</strong>
                  <span> 已创建订单会继续保留购买时的交易快照。</span>
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <Button variant="secondary" type="button" onClick={() => setActiveAction(null)}>取消</Button>
                  <PendingSubmitButton danger>确认封禁</PendingSubmitButton>
                </div>
              </form>
            ) : null}
            {activeAction === 'restore' ? (
              <form action={restoreProductAction} className="mui-stack" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="productId" value={productId} />
                <Textarea name="reason" rows={4} maxLength={1000} placeholder="记录解除限制的原因" label="解除封禁说明" hint="选填" />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <Button variant="secondary" type="button" onClick={() => setActiveAction(null)}>取消</Button>
                  <PendingSubmitButton>确认解除</PendingSubmitButton>
                </div>
              </form>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </>
  );
}
