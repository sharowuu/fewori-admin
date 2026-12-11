'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
    <button
      className={danger ? 'template-confirm-danger' : 'template-confirm-primary'}
      type="submit"
      disabled={pending}
    >
      {pending ? '处理中…' : children}
    </button>
  );
}

function StartReviewButton() {
  const { pending } = useFormStatus();
  return (
    <button className="moderation-action-button approve" type="submit" disabled={pending}>
      {pending ? '正在开始…' : '开始审核'}
    </button>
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

  function closeAfterSubmit() {
    setActiveAction(null);
  }

  const canReview = status === 'in_review';
  const actionCopy = activeAction === 'request_info'
    ? {
        eyebrow: 'Request more information',
        title: '要求商家补充资料？',
        description: '提交后商家会收到通知，支付资质会转为“需补充资料”并重新开放编辑。历史提交版本会保留。'
      }
    : activeAction === 'approve'
      ? {
          eyebrow: 'Approve verification',
          title: '通过支付资质审核？',
          description: autoProvision
            ? '通过后，Morrow 会自动创建或复用该商家的 Stripe 测试子账户。商家仍须完成 Stripe 要求的验证才能收款。'
            : '通过后会开放 Stripe 开户入口。平台审核不替代 Stripe 的验证。'
        }
      : activeAction === 'reject'
        ? {
            eyebrow: 'Reject verification',
            title: '拒绝这次支付资质申请？',
            description: '商家会收到审核说明，并可修改资料后重新提交。拒绝不会删除商家的历史提交和操作记录。'
          }
        : activeAction === 'suspend'
          ? {
              eyebrow: 'Suspend verification',
              title: '暂停商家的支付资质？',
              description: '暂停后商家不能继续发起 Stripe 开户或收款。已有提交记录和文件会完整保留，可稍后恢复。'
            }
          : {
              eyebrow: 'Restore verification',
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
        <button className="moderation-action-button info" type="button" onClick={() => setActiveAction('request_info')}>
          要求补件
        </button>
        <button className="moderation-action-button approve" type="button" onClick={() => setActiveAction('approve')}>
          审核通过
        </button>
        <button className="moderation-action-button reject" type="button" onClick={() => setActiveAction('reject')}>
          拒绝
        </button>
      </div>
    );
  } else if (status === 'approved') {
    controls = (
      <button className="moderation-action-button block" type="button" onClick={() => setActiveAction('suspend')}>
        暂停资质
      </button>
    );
  } else if (status === 'suspended') {
    controls = (
      <button className="moderation-action-button restore" type="button" onClick={() => setActiveAction('restore')}>
        恢复资质
      </button>
    );
  } else {
    controls = (
      <span className="kyc-action-hint">
        {status === 'draft'
          ? '等待商家提交审核'
          : status === 'info_required'
            ? '等待商家补充并重新提交'
            : status === 'rejected'
              ? '等待商家修改并重新提交'
              : status === 'expired'
                ? '需要商家重新提交资料'
                : '当前没有可执行操作'}
      </span>
    );
  }

  return (
    <>
      <div className="moderation-header-actions">
        <span className="moderation-header-actions-label">审核操作</span>
        {controls}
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
                <p className="eyebrow">{actionCopy.eyebrow}</p>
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

            {activeAction === 'request_info' ? (
              <form action={requestKycInfoAction} className="moderation-decision-form" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="caseId" value={caseId} />
                <div className="moderation-record-reference"><span>审核记录</span><code>{caseId}</code></div>
                <label className="moderation-decision-field">
                  <span>补件说明 <small>必填 · 商家可见</small></span>
                  <textarea name="reason" rows={4} maxLength={1000} minLength={2} required placeholder="清楚说明缺少或需要重新提交的资料" />
                </label>
                <label className="moderation-decision-field">
                  <span>内部备注 <small>选填 · 仅平台内部可见</small></span>
                  <textarea name="note" rows={3} maxLength={1000} placeholder="记录核验依据或后续跟进事项" />
                </label>
                <div className="template-confirm-actions">
                  <button className="quiet-button" type="button" onClick={() => setActiveAction(null)}>取消</button>
                  <PendingSubmitButton>确认要求补件</PendingSubmitButton>
                </div>
              </form>
            ) : null}

            {activeAction === 'approve' ? (
              <form action={approveKycAction} className="moderation-decision-form" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="caseId" value={caseId} />
                <div className="moderation-record-reference"><span>审核记录</span><code>{caseId}</code></div>
                <label className="moderation-decision-field">
                  <span>审核说明 <small>选填 · 商家可见</small></span>
                  <textarea name="reason" rows={3} maxLength={1000} placeholder="不填写时将使用系统默认通过说明" />
                </label>
                <label className="moderation-decision-field">
                  <span>内部备注 <small>选填 · 仅平台内部可见</small></span>
                  <textarea name="note" rows={3} maxLength={1000} placeholder="记录本次核验结果" />
                </label>
                <div className="template-confirm-warning">
                  <strong>审核范围说明</strong>
                  <span>平台通过只代表 Morrow 预审完成，不代表 Stripe 已完成法定 KYC 或一定会批准收款。</span>
                </div>
                <div className="template-confirm-actions">
                  <button className="quiet-button" type="button" onClick={() => setActiveAction(null)}>取消</button>
                  <PendingSubmitButton>确认通过</PendingSubmitButton>
                </div>
              </form>
            ) : null}

            {activeAction === 'reject' ? (
              <form action={rejectKycAction} className="moderation-decision-form" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="caseId" value={caseId} />
                <div className="moderation-record-reference"><span>审核记录</span><code>{caseId}</code></div>
                <label className="moderation-decision-field">
                  <span>拒绝原因 <small>必填 · 商家可见</small></span>
                  <textarea name="reason" rows={4} maxLength={1000} minLength={2} required placeholder="说明未通过原因和商家需要修正的内容" />
                </label>
                <label className="moderation-decision-field">
                  <span>内部备注 <small>选填 · 仅平台内部可见</small></span>
                  <textarea name="note" rows={3} maxLength={1000} placeholder="记录内部风险判断或复核依据" />
                </label>
                <div className="template-confirm-actions">
                  <button className="quiet-button" type="button" onClick={() => setActiveAction(null)}>取消</button>
                  <PendingSubmitButton danger>确认拒绝</PendingSubmitButton>
                </div>
              </form>
            ) : null}

            {activeAction === 'suspend' ? (
              <form action={suspendKycAction} className="moderation-decision-form" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="caseId" value={caseId} />
                <div className="moderation-record-reference"><span>审核记录</span><code>{caseId}</code></div>
                <label className="moderation-decision-field">
                  <span>暂停原因 <small>必填 · 商家可见</small></span>
                  <textarea name="reason" rows={4} maxLength={1000} minLength={2} required placeholder="说明暂停支付资质的原因和后续处理方式" />
                </label>
                <label className="moderation-decision-field">
                  <span>内部备注 <small>选填 · 仅平台内部可见</small></span>
                  <textarea name="note" rows={3} maxLength={1000} placeholder="记录内部风险信息" />
                </label>
                <div className="template-confirm-actions">
                  <button className="quiet-button" type="button" onClick={() => setActiveAction(null)}>取消</button>
                  <PendingSubmitButton danger>确认暂停</PendingSubmitButton>
                </div>
              </form>
            ) : null}

            {activeAction === 'restore' ? (
              <form action={restoreKycAction} className="moderation-decision-form" onSubmit={closeAfterSubmit}>
                <input type="hidden" name="caseId" value={caseId} />
                <div className="moderation-record-reference"><span>审核记录</span><code>{caseId}</code></div>
                <label className="moderation-decision-field">
                  <span>恢复说明 <small>选填 · 商家可见</small></span>
                  <textarea name="reason" rows={3} maxLength={1000} placeholder="不填写时将使用系统默认恢复说明" />
                </label>
                <label className="moderation-decision-field">
                  <span>内部备注 <small>选填 · 仅平台内部可见</small></span>
                  <textarea name="note" rows={3} maxLength={1000} placeholder="记录解除暂停的依据" />
                </label>
                <div className="template-confirm-actions">
                  <button className="quiet-button" type="button" onClick={() => setActiveAction(null)}>取消</button>
                  <PendingSubmitButton>确认恢复</PendingSubmitButton>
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
