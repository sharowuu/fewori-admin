'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { submitKycAction } from '@/app/actions/kyc';
import { Modal, Button, Checkbox } from '@/components/morrow-ui';

function SubmitButton({ accepted }: { accepted: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button variant="primary" type="submit" loading={pending} disabled={!accepted || pending}>
      {pending ? '正在提交…' : '确认提交审核'}
    </Button>
  );
}

function SubmitDialog({
  missingItems,
  onClose
}: {
  missingItems: string[];
  onClose: () => void;
}) {
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState('');

  async function handleAction(formData: FormData) {
    setError('');
    const result = await submitKycAction(formData);
    if (result?.error) {
      setError(result.error);
    }
  }

  return (
    <Modal open onClose={onClose} title="确认提交支付资质审核？" size="md">
      <form action={handleAction} className="mui-stack" style={{ gap: 16 }}>
        <p className="mui-muted" style={{ margin: 0 }}>
          提交后资料会锁定并生成版本快照。平台审核期间不能再修改；如需补充资料，平台会通知你重新开放编辑。
        </p>

        <div className="kyc-submit-summary">
          <div><span>资料项</span><strong>{missingItems.length === 0 ? '已完整' : `缺少 ${missingItems.length} 项`}</strong></div>
          <div><span>下一步</span><strong>平台人工审核</strong></div>
          <div><span>通过后</span><strong>进入 Stripe 开户阶段</strong></div>
        </div>

        {error ? (
          <p className="mui-field__error" role="alert" style={{ margin: 0 }}>{error}</p>
        ) : null}

        <Checkbox
          className="mui-checkbox--dialog"
          name="termsAccepted"
          value="1"
          required
          checked={accepted}
          onChange={event => setAccepted(event.target.checked)}
          label="我确认提交的经营资料及附件准确，并知悉 Morrow 留存这些资料用于平台资质审核和后续风控。此确认不是接受 Stripe 的服务条款。"
        />

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="secondary" type="button" onClick={onClose}>取消</Button>
          <SubmitButton accepted={accepted} />
        </div>
      </form>
    </Modal>
  );
}

export function KycSubmitPanel({
  editable,
  canSubmit,
  missingItems,
  submitted = false
}: {
  editable: boolean;
  canSubmit: boolean;
  missingItems: string[];
  submitted?: boolean;
}) {
  const [open, setOpen] = useState(false);
  let action: ReactNode;

  useEffect(() => {
    if (submitted) setOpen(false);
  }, [submitted]);

  if (!editable) {
    action = <span className="kyc-locked-label">当前状态下资料已锁定</span>;
  } else if (canSubmit) {
    action = (
      <Button variant="primary" type="button" onClick={() => setOpen(true)}>
        提交审核
      </Button>
    );
  } else {
    action = <Button variant="primary" type="button" disabled>资料完整后可提交</Button>;
  }

  return (
    <section className="mui-panel kyc-submit-card">
      <div className="mui-panel__head">
        <div>
          <h2 className="mui-identity__title">提交审核</h2>
          <p className="mui-muted">提交后会生成资料快照；通过后进入 Stripe 开户。</p>
        </div>
        {action}
      </div>

      <div className="mui-panel__body">
        <div className={`kyc-readiness ${canSubmit ? 'ready' : 'incomplete'}`}>
          <span className="kyc-readiness-mark" aria-hidden="true">{canSubmit ? '✓' : '!'}</span>
          <div>
            <strong>{canSubmit ? '必填资料已完整' : `还有 ${missingItems.length} 项需要补充`}</strong>
            {canSubmit ? (
              <p>请确认信息无误后提交，平台通常会在 1 个工作日内处理。</p>
            ) : null}
          </div>
        </div>

        {!canSubmit && missingItems.length > 0 ? (
          <div className="kyc-missing-list" aria-label="尚缺资料">
            {missingItems.map(item => <span key={item}>{item}</span>)}
          </div>
        ) : null}
      </div>

      {open ? <SubmitDialog missingItems={missingItems} onClose={() => setOpen(false)} /> : null}
    </section>
  );
}
