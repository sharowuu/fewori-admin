'use client';

import { type ReactNode, useState } from 'react';
import { useFormStatus } from 'react-dom';
import {
  approveKycAction,
  rejectKycAction,
  requestKycInfoAction,
  restoreKycAction,
  startKycReviewAction,
  suspendKycAction
} from '@/app/ops/kyc-actions';
import type { KycStatus } from '@/lib/kyc';
import { MoreHorizontal } from 'lucide-react';
import { DropdownMenu, Icon, Modal, Button, Textarea } from '@/components/fewori-ui';

type ReviewAction = 'request_info' | 'approve' | 'reject' | 'suspend' | 'restore';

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

function StartReviewButton() {
  const { pending } = useFormStatus();
  return (
    <Button variant="primary" type="submit" loading={pending} disabled={pending}>
      {pending ? '正在开始…' : '开始审核'}
    </Button>
  );
}

export function KycReviewActionBar({
  caseId,
  status,
  autoProvision
}: {
  caseId: string;
  status: KycStatus;
  autoProvision: boolean;
}) {
  const [activeAction, setActiveAction] = useState<ReviewAction | null>(null);

  function closeAfterSubmit() {
    setActiveAction(null);
  }

  const canReview = status === 'in_review';
  const actionCopy =
    activeAction === 'request_info'
      ? {
          title: '要求商家补充资料？',
          description: '提交后商家会收到通知，支付资质会转为“需补充资料”并重新开放编辑。历史提交版本会保留。'
        }
      : activeAction === 'approve'
        ? {
            title: '通过支付资质审核？',
            description: autoProvision
              ? '通过后，Fewori 会自动创建或复用该商家的 Stripe 测试子账户。商家仍须完成 Stripe 要求的验证才能收款。'
              : '通过后会开放 Stripe 开户入口。平台审核不替代 Stripe 的验证。'
          }
        : activeAction === 'reject'
          ? {
              title: '拒绝这次支付资质申请？',
              description: '商家会收到审核说明，并可修改资料后重新提交。拒绝不会删除商家的历史提交和操作记录。'
            }
          : activeAction === 'suspend'
            ? {
                title: '暂停商家的支付资质？',
                description: '暂停后商家不能继续发起 Stripe 开户或收款。已有提交记录和文件会完整保留，可稍后恢复。'
              }
            : {
                title: '恢复商家的支付资质？',
                description: '恢复后支付资质会重新变为“已通过”，Stripe 开户入口也会重新解锁。'
              };

  let controls: ReactNode;
  if (status === 'pending_review') {
    controls = (
      <form action={startKycReviewAction}>
        <input type="hidden" name="caseId" value={caseId} />
        <StartReviewButton />
      </form>
    );
  } else if (canReview) {
    controls = (
      <div className="moderation-quick-actions" role="group" aria-label="支付资质审核操作">
        <Button variant="secondary" type="button" onClick={() => setActiveAction('request_info')}>
          要求补件
        </Button>
        <Button variant="primary" type="button" onClick={() => setActiveAction('approve')}>
          审核通过
        </Button>
        <Button variant="danger" type="button" onClick={() => setActiveAction('reject')}>
          拒绝
        </Button>
      </div>
    );
  } else if (status === 'approved') {
    controls = (
      <DropdownMenu
        align="end"
        trigger={<Icon icon={MoreHorizontal} size="filter" />}
        triggerProps={{ className: 'mui-btn mui-btn--secondary mui-btn--icon-only', 'aria-label': '更多操作' }}
      >
        <li role="none">
          <button type="button" className="mui-menu__item mui-menu__item--danger" role="menuitem" tabIndex={-1} onClick={() => setActiveAction('suspend')}>
            <span>暂停资质</span>
          </button>
        </li>
      </DropdownMenu>
    );
  } else if (status === 'suspended') {
    controls = (
      <DropdownMenu
        align="end"
        trigger={<Icon icon={MoreHorizontal} size="filter" />}
        triggerProps={{ className: 'mui-btn mui-btn--secondary mui-btn--icon-only', 'aria-label': '更多操作' }}
      >
        <li role="none">
          <button type="button" className="mui-menu__item" role="menuitem" tabIndex={-1} onClick={() => setActiveAction('restore')}>
            <span>恢复资质</span>
          </button>
        </li>
      </DropdownMenu>
    );
  } else {
    controls = (
      <span className="mui-tiny" style={{ alignSelf: 'center' }}>
        {status === 'info_required' ? '等待商家补充资料' : status === 'rejected' ? '商家可修改后重新提交' : '当前状态无可执行操作'}
      </span>
    );
  }

  return (
    <>
      <div className="moderation-header-actions">{controls}</div>

      {activeAction ? (
        <Modal open onClose={() => setActiveAction(null)} title={actionCopy.title} size="md">
          <div className="mui-stack">
            <p className="mui-muted" style={{ margin: 0 }}>
              {actionCopy.description}
            </p>

            {activeAction === 'request_info' ? (
              <form action={requestKycInfoAction} className="mui-stack" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="caseId" value={caseId} />
                <div className="moderation-record-reference">
                  <span>审核记录</span>
                  <code>{caseId}</code>
                </div>
                <Textarea
                  name="reason"
                  label="补件说明"
                  hint="必填 · 商家可见"
                  rows={4}
                  maxLength={1000}
                  minLength={2}
                  required
                  placeholder="清楚说明缺少或需要重新提交的资料"
                />
                <Textarea
                  name="note"
                  label="内部备注"
                  hint="选填 · 仅平台内部可见"
                  rows={3}
                  maxLength={1000}
                  placeholder="记录核验依据或后续跟进事项"
                />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <Button variant="secondary" type="button" onClick={() => setActiveAction(null)}>
                    取消
                  </Button>
                  <PendingSubmitButton>确认要求补件</PendingSubmitButton>
                </div>
              </form>
            ) : null}

            {activeAction === 'approve' ? (
              <form action={approveKycAction} className="mui-stack" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="caseId" value={caseId} />
                <div className="moderation-record-reference">
                  <span>审核记录</span>
                  <code>{caseId}</code>
                </div>
                <Textarea name="reason" label="审核说明" hint="选填 · 商家可见" rows={3} maxLength={1000} placeholder="不填写时将使用系统默认通过说明" />
                <Textarea name="note" label="内部备注" hint="选填 · 仅平台内部可见" rows={3} maxLength={1000} placeholder="记录本次核验结果" />
                <div
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: 'var(--warning-bg)',
                    color: 'var(--warning-text)'
                  }}
                >
                  <strong>审核范围说明</strong>
                  <span> 平台通过只代表 Fewori 预审完成，不代表 Stripe 已完成法定 KYC 或一定会批准收款。</span>
                </div>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <Button variant="secondary" type="button" onClick={() => setActiveAction(null)}>
                    取消
                  </Button>
                  <PendingSubmitButton>确认通过</PendingSubmitButton>
                </div>
              </form>
            ) : null}

            {activeAction === 'reject' ? (
              <form action={rejectKycAction} className="mui-stack" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="caseId" value={caseId} />
                <div className="moderation-record-reference">
                  <span>审核记录</span>
                  <code>{caseId}</code>
                </div>
                <Textarea
                  name="reason"
                  label="拒绝原因"
                  hint="必填 · 商家可见"
                  rows={4}
                  maxLength={1000}
                  minLength={2}
                  required
                  placeholder="说明未通过原因和商家需要修正的内容"
                />
                <Textarea name="note" label="内部备注" hint="选填 · 仅平台内部可见" rows={3} maxLength={1000} placeholder="记录内部风险判断或复核依据" />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <Button variant="secondary" type="button" onClick={() => setActiveAction(null)}>
                    取消
                  </Button>
                  <PendingSubmitButton danger>确认拒绝</PendingSubmitButton>
                </div>
              </form>
            ) : null}

            {activeAction === 'suspend' ? (
              <form action={suspendKycAction} className="mui-stack" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="caseId" value={caseId} />
                <div className="moderation-record-reference">
                  <span>审核记录</span>
                  <code>{caseId}</code>
                </div>
                <Textarea
                  name="reason"
                  label="暂停原因"
                  hint="必填 · 商家可见"
                  rows={4}
                  maxLength={1000}
                  minLength={2}
                  required
                  placeholder="说明暂停支付资质的原因和后续处理方式"
                />
                <Textarea name="note" label="内部备注" hint="选填 · 仅平台内部可见" rows={3} maxLength={1000} placeholder="记录内部风险信息" />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <Button variant="secondary" type="button" onClick={() => setActiveAction(null)}>
                    取消
                  </Button>
                  <PendingSubmitButton danger>确认暂停</PendingSubmitButton>
                </div>
              </form>
            ) : null}

            {activeAction === 'restore' ? (
              <form action={restoreKycAction} className="mui-stack" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="caseId" value={caseId} />
                <div className="moderation-record-reference">
                  <span>审核记录</span>
                  <code>{caseId}</code>
                </div>
                <Textarea name="reason" label="恢复说明" hint="选填 · 商家可见" rows={3} maxLength={1000} placeholder="不填写时将使用系统默认恢复说明" />
                <Textarea name="note" label="内部备注" hint="选填 · 仅平台内部可见" rows={3} maxLength={1000} placeholder="记录解除暂停的依据" />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <Button variant="secondary" type="button" onClick={() => setActiveAction(null)}>
                    取消
                  </Button>
                  <PendingSubmitButton>确认恢复</PendingSubmitButton>
                </div>
              </form>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </>
  );
}
