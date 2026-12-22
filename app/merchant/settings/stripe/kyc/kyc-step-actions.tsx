'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { saveKycBusinessDraftAction } from '@/app/actions/kyc';
import { Button } from '@/components/fewori-ui';
import { useKycWizard, type KycStepId } from './kyc-form-wizard';

const AUTOSAVE_MS = 1200;

export function KycStepActions({
  pane,
  editable,
  formId = 'kyc-business-form'
}: {
  pane: Extract<KycStepId, 'business' | 'contact' | 'documents'>;
  editable: boolean;
  formId?: string;
}) {
  const { goNext } = useKycWizard();
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState('');
  const timerRef = useRef<number | null>(null);
  const savingRef = useRef(false);

  const saveDraft = useCallback(async (source: 'auto' | 'manual') => {
    if (!editable || savingRef.current) return;
    const form = document.getElementById(formId);
    if (!(form instanceof HTMLFormElement)) return;

    savingRef.current = true;
    setStatus('saving');
    setError('');
    try {
      const result = await saveKycBusinessDraftAction(new FormData(form));
      if (result.ok) {
        setStatus('saved');
      } else {
        setStatus('error');
        setError(result.error);
        // Manual click should surface the error; autosave stays quiet in the hint.
        if (source === 'manual') {
          // keep error text visible
        }
      }
    } catch {
      setStatus('error');
      setError('保存失败，请稍后重试');
    } finally {
      savingRef.current = false;
    }
  }, [editable, formId]);

  useEffect(() => {
    if (!editable) return;
    const form = document.getElementById(formId);
    if (!(form instanceof HTMLFormElement)) return;

    function schedule() {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        void saveDraft('auto');
      }, AUTOSAVE_MS);
    }

    form.addEventListener('input', schedule);
    form.addEventListener('change', schedule);
    return () => {
      form.removeEventListener('input', schedule);
      form.removeEventListener('change', schedule);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [editable, formId, saveDraft]);

  if (!editable) return null;

  return (
    <div className={`kyc-business-actions kyc-tab-pane`} data-kyc-pane={pane}>
      <Button variant="primary" type="button" onClick={() => goNext()}>
        下一步
      </Button>
      <Button
        variant="secondary"
        type="button"
        loading={status === 'saving'}
        disabled={status === 'saving'}
        onClick={() => void saveDraft('manual')}
      >
        保存草稿
      </Button>
      {status === 'saved' ? (
        <span className="mui-autosave-hint">已自动保存草稿</span>
      ) : status === 'error' ? (
        <span className="mui-autosave-hint" role="status" style={{ color: 'var(--error-text)' }}>
          {error || '保存失败'}
        </span>
      ) : status === 'saving' ? (
        <span className="mui-autosave-hint">正在保存…</span>
      ) : (
        <span className="mui-autosave-hint">保存后可继续修改，提交审核前不会锁定资料</span>
      )}
    </div>
  );
}
