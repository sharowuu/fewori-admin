'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFormStatus } from 'react-dom';
import { submitKycAction } from '@/app/actions/kyc';

function SubmitButton({ accepted }: { accepted: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button className="template-confirm-primary" type="submit" disabled={!accepted || pending}>
      {pending ? '正在提交…' : '确认提交审核'}
    </button>
  );
}

function SubmitDialog({
  missingItems,
  onClose
}: {
  missingItems: string[];
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const focusFrame = window.requestAnimationFrame(() => {
      dialogRef.current?.querySelector<HTMLElement>('input[type="checkbox"]')?.focus();
    });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }

    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [onClose]);

  return createPortal(
    <div
      className="template-confirm-overlay"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        ref={dialogRef}
        className="template-confirm-dialog kyc-submit-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <div className="kyc-dialog-heading">
          <div>
            <p className="eyebrow">Submit for review</p>
            <h2 id={titleId}>确认提交支付资质审核？</h2>
          </div>
          <button className="moderation-decision-close" type="button" aria-label="关闭弹窗" onClick={onClose}>×</button>
        </div>
        <p id={descriptionId} className="template-confirm-description">
          提交后资料会锁定并生成版本快照。平台审核期间不能再修改；如需补充资料，平台会通知你重新开放编辑。
        </p>

        <div className="kyc-submit-summary">
          <div><span>资料项</span><strong>{missingItems.length === 0 ? '已完整' : `缺少 ${missingItems.length} 项`}</strong></div>
          <div><span>下一步</span><strong>平台人工审核</strong></div>
          <div><span>通过后</span><strong>进入 Stripe 开户阶段</strong></div>
        </div>

        <form
          action={submitKycAction}
          className="moderation-decision-form"
        >
          <label className="checkbox-field kyc-terms-check">
            <input
              type="checkbox"
              name="termsAccepted"
              value="1"
              required
              checked={accepted}
              onChange={event => setAccepted(event.target.checked)}
            />
            <span>我确认提交的经营资料及附件准确，并知悉 Morrow 留存这些资料用于平台资质审核和后续风控。此确认不是接受 Stripe 的服务条款。</span>
          </label>
          <div className="template-confirm-actions">
            <button className="quiet-button" type="button" onClick={onClose}>取消</button>
            <SubmitButton accepted={accepted} />
          </div>
        </form>
      </section>
    </div>,
    document.body
  );
}

export function KycSubmitPanel({
  editable,
  canSubmit,
  missingItems
}: {
  editable: boolean;
  canSubmit: boolean;
  missingItems: string[];
}) {
  const [open, setOpen] = useState(false);
  let action: ReactNode;

  if (!editable) {
    action = <span className="kyc-locked-label">当前状态下资料已锁定</span>;
  } else if (canSubmit) {
    action = (
      <button className="primary-button" type="button" onClick={() => setOpen(true)}>
        提交审核 <span>→</span>
      </button>
    );
  } else {
    action = <button className="primary-button" type="button" disabled>资料完整后可提交</button>;
  }

  return (
    <section className="settings-card kyc-submit-card">
      <div className="settings-card-head">
        <div>
          <p className="eyebrow">Review readiness</p>
          <h2>提交审核</h2>
          <p>提交后会生成不可变的资料快照。Morrow 审核通过后，才会进入 Stripe 开户和验证阶段。</p>
        </div>
        {action}
      </div>

      <div className={`kyc-readiness ${canSubmit ? 'ready' : 'incomplete'}`}>
        <span className="kyc-readiness-mark" aria-hidden="true">{canSubmit ? '✓' : '!'}</span>
        <div>
          <strong>{canSubmit ? '必填资料已完整' : `还有 ${missingItems.length} 项需要补充`}</strong>
          <p>{canSubmit ? '请确认信息无误后提交，平台通常会在 1 个工作日内处理。' : '下面列出当前缺失的必填项，保存后会实时更新。'}</p>
        </div>
      </div>

      {!canSubmit && missingItems.length > 0 ? (
        <div className="kyc-missing-list" aria-label="尚缺资料">
          {missingItems.map(item => <span key={item}>{item}</span>)}
        </div>
      ) : null}

      {open ? <SubmitDialog missingItems={missingItems} onClose={() => setOpen(false)} /> : null}
    </section>
  );
}
