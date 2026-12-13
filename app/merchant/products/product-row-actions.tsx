'use client';

import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import {
  deleteProductAction,
  submitProductReviewAction,
  takeProductOfflineAction,
  withdrawProductReviewAction
} from '@/app/actions/products';
import { Button, ButtonLink, DropdownMenu, Icon, MenuDivider, MenuItem, Modal } from '@/components/morrow-ui';

type Lifecycle =
  | 'draft'
  | 'pending_review'
  | 'rejected'
  | 'published'
  | 'offline'
  | 'blocked';

type PendingConfirm = 'offline' | 'delete' | null;

export function ProductRowActions({
  productId,
  productTitle,
  productSlug,
  lifecycle,
  kycApproved
}: {
  productId: string;
  productTitle: string;
  productSlug: string;
  lifecycle: Lifecycle;
  kycApproved: boolean;
}) {
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm>(null);

  const primaryLabel =
    lifecycle === 'published'
      ? '库存'
      : lifecycle === 'pending_review'
        ? '查看'
        : lifecycle === 'blocked'
          ? '查看原因'
          : '编辑';

  const showSubmit = lifecycle === 'draft' || lifecycle === 'rejected' || lifecycle === 'offline';

  return (
    <div className="mui-row-actions">
      <ButtonLink href={`/merchant/products/${encodeURIComponent(productId)}/edit`} variant="ghost">
        {primaryLabel}
      </ButtonLink>

      {showSubmit ? (
        kycApproved ? (
          <form action={submitProductReviewAction}>
            <input type="hidden" name="id" value={productId} />
            <button className="mui-btn mui-btn--primary" type="submit">
              {lifecycle === 'rejected' ? '重新送审' : '提交审核'}
            </button>
          </form>
        ) : (
          <ButtonLink href="/merchant/settings/stripe/kyc" variant="primary">
            完成支付资质
          </ButtonLink>
        )
      ) : null}

      <DropdownMenu
        align="end"
        trigger={<Icon icon={MoreHorizontal} size="filter" />}
        triggerProps={{ className: 'mui-btn mui-btn--ghost mui-btn--icon-only', 'aria-label': '更多操作' }}
      >
        {lifecycle === 'published' ? (
          <MenuItem href={`/p/${encodeURIComponent(productSlug)}`}>商品页</MenuItem>
        ) : null}

        {lifecycle === 'pending_review' ? (
          <li role="none">
            <form action={withdrawProductReviewAction}>
              <input type="hidden" name="id" value={productId} />
              <button type="submit" className="mui-menu__item" role="menuitem" tabIndex={-1}>
                <span>撤回审核</span>
              </button>
            </form>
          </li>
        ) : null}

        {lifecycle === 'published' ? (
          <MenuItem danger onClick={() => setPendingConfirm('offline')}>
            下架
          </MenuItem>
        ) : null}

        {showSubmit ? (
          <>
            <MenuDivider />
            <MenuItem danger onClick={() => setPendingConfirm('delete')}>
              删除
            </MenuItem>
          </>
        ) : null}
      </DropdownMenu>

      {pendingConfirm === 'offline' ? (
        <Modal
          open
          onClose={() => setPendingConfirm(null)}
          title="下架这个商品？"
          size="sm"
          footer={
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <Button variant="secondary" type="button" onClick={() => setPendingConfirm(null)}>
                取消
              </Button>
              <form action={takeProductOfflineAction}>
                <input type="hidden" name="id" value={productId} />
                <Button variant="danger" type="submit">
                  确认下架
                </Button>
              </form>
            </div>
          }
        >
          <div className="mui-stack" style={{ gap: 12 }}>
            <p className="mui-muted" style={{ margin: 0 }}>
              下架后买家将无法继续访问商品页。再次发布前必须修改并重新提交平台审核。
            </p>
            <p className="mui-muted" style={{ margin: 0 }}>
              <strong>请注意：</strong>
              历史订单和买家已购买的商品信息不会受到影响。
            </p>
          </div>
        </Modal>
      ) : null}

      {pendingConfirm === 'delete' ? (
        <Modal
          open
          onClose={() => setPendingConfirm(null)}
          title={`删除「${productTitle}」？`}
          size="sm"
          footer={
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <Button variant="secondary" type="button" onClick={() => setPendingConfirm(null)}>
                取消
              </Button>
              <form action={deleteProductAction}>
                <input type="hidden" name="id" value={productId} />
                <Button variant="danger" type="submit">
                  确认删除
                </Button>
              </form>
            </div>
          }
        >
          <div className="mui-stack" style={{ gap: 12 }}>
            <p className="mui-muted" style={{ margin: 0 }}>
              删除后商品资料和审核记录将无法恢复。已有订单或曾经发布过的商品不能删除。
            </p>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
