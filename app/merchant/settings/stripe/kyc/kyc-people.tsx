'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFormStatus } from 'react-dom';
import { ConfirmSubmitButton } from '@/app/confirm-submit-button';
import { DateInput } from '@/app/date-input';
import { FormSelect } from '@/app/form-select';
import {
  addKycPersonAction,
  deleteKycPersonAction,
  updateKycPersonAction
} from '@/app/actions/kyc';
import type { KycPerson, KycPersonRole } from '@/lib/kyc';

const KYC_ROLE_LABELS: Record<KycPersonRole, string> = {
  representative: '法定代表人',
  beneficial_owner: '受益所有人',
  director: '董事',
  officer: '高管'
};

const roleOptions = (Object.entries(KYC_ROLE_LABELS) as Array<[KycPersonRole, string]>).map(([value, label]) => ({ value, label }));

function PendingSubmitButton({ children }: { children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button className="template-confirm-primary" type="submit" disabled={pending}>
      {pending ? '保存中…' : children}
    </button>
  );
}

function PersonEditor({
  person,
  editable,
  onClose
}: {
  person: KycPerson | null;
  editable: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    const focusFrame = window.requestAnimationFrame(() => {
      dialogRef.current?.querySelector<HTMLElement>('input, textarea, .form-select-trigger')?.focus();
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
        className="template-confirm-dialog kyc-person-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
      >
        <div className="kyc-dialog-heading">
          <div>
            <p className="eyebrow">Identity & ownership</p>
            <h2 id={titleId}>{person ? '编辑人员信息' : '新增人员'}</h2>
          </div>
          <button className="moderation-decision-close" type="button" aria-label="关闭弹窗" onClick={onClose}>×</button>
        </div>
        <p id={descriptionId} className="template-confirm-description">法定代表人和持股 25% 及以上的受益所有人都需要完整填写。</p>

        <form
          key={person?.id || 'new-person'}
          action={person ? updateKycPersonAction : addKycPersonAction}
          className="moderation-decision-form kyc-person-form"
          onSubmit={onClose}
        >
          {person ? <input type="hidden" name="personId" value={person.id} /> : null}
          <div className="field-grid">
            <label className="field">
              <span>人员角色 *</span>
              <FormSelect name="role" options={roleOptions} defaultValue={person?.role || 'representative'} disabled={!editable} placeholder="请选择人员角色" />
            </label>
            <label className="field">
              <span>姓名 *</span>
              <input name="name" defaultValue={person?.name || ''} maxLength={120} required disabled={!editable} autoComplete="name" placeholder="请输入证件上的完整姓名" />
            </label>
            <label className="field">
              <span>出生日期 *</span>
              <DateInput name="dateOfBirth" defaultValue={person?.dateOfBirth || ''} disabled={!editable} placeholder="请选择出生日期" />
            </label>
            <label className="field">
              <span>职位</span>
              <input name="title" defaultValue={person?.title || ''} maxLength={500} disabled={!editable} placeholder="例如：CEO、Manager" />
            </label>
            <label className="field">
              <span>国籍 *</span>
              <input name="nationality" defaultValue={person?.nationality || ''} maxLength={100} required disabled={!editable} placeholder="例如：美国" />
            </label>
            <label className="field">
              <span>居住国家 / 地区 *</span>
              <input name="residenceCountry" defaultValue={person?.residenceCountry || ''} maxLength={100} required disabled={!editable} placeholder="例如：美国" />
            </label>
          </div>
          <label className="field">
            <span>居住地址 *</span>
            <textarea name="residentialAddress" defaultValue={person?.residentialAddress || ''} maxLength={500} rows={3} required disabled={!editable} placeholder="街道、城市、州 / 省、邮编" />
          </label>

          <label className="field">
            <span>持股比例 (%)</span>
            <input type="number" name="ownershipPercentage" defaultValue={person?.ownershipPercentage ?? ''} min="0" max="100" step="0.01" disabled={!editable} placeholder="受益所有人必填" />
            <small>如果选择“受益所有人”，该项必须大于 0。</small>
          </label>

          <div className="kyc-checkbox-stack">
            <label className="checkbox-field">
              <input type="checkbox" name="isPep" value="1" defaultChecked={person?.isPep || false} disabled={!editable} />
              <span>该人员是政治公众人物（PEP）</span>
            </label>
            <label className="checkbox-field">
              <input type="checkbox" name="sanctionsDeclaration" value="1" defaultChecked={person?.sanctionsDeclaration || false} disabled={!editable} />
              <span>该人员不在制裁名单中，且声明信息真实</span>
            </label>
          </div>

          <div className="template-confirm-actions">
            <button className="quiet-button" type="button" onClick={onClose}>取消</button>
            <PendingSubmitButton>{person ? '保存人员' : '添加人员'}</PendingSubmitButton>
          </div>
        </form>
      </section>
    </div>,
    document.body
  );
}

export function KycPeopleManager({
  people,
  editable
}: {
  people: KycPerson[];
  editable: boolean;
}) {
  const [editor, setEditor] = useState<{ person: KycPerson | null } | null>(null);

  return (
    <section className="settings-card kyc-section-card">
      <div className="settings-card-head">
        <div>
          <p className="eyebrow">People & ownership</p>
          <h2>人员与受益所有人</h2>
          <p>补充法定代表人、董事、高管和最终受益所有人信息。提交后平台会核验证件与声明。</p>
        </div>
        {editable ? (
          <button className="primary-button" type="button" onClick={() => setEditor({ person: null })}>
            新增人员
          </button>
        ) : null}
      </div>

      <div className="kyc-person-list">
        {people.map(person => (
          <article className="kyc-person-card" key={person.id}>
            <div className="kyc-person-main">
              <div className="kyc-person-title">
                <span className={`kyc-role-badge ${person.role}`}>{KYC_ROLE_LABELS[person.role]}</span>
                <strong>{person.name}</strong>
                {person.isPep ? <span className="kyc-mini-warning">PEP</span> : null}
              </div>
              <div className="kyc-person-meta">
                <span>{person.nationality || '未填写国籍'} · {person.residenceCountry || '未填写居住国家'}</span>
                {person.role === 'beneficial_owner' ? <span>持股 {person.ownershipPercentage ?? 0}%</span> : null}
                <span>出生日期 {person.dateOfBirth || '未填写'}</span>
                <span>制裁声明 {person.sanctionsDeclaration ? '已确认' : '未确认'}</span>
              </div>
              <p>{person.residentialAddress || '尚未填写居住地址'}</p>
            </div>
            {editable ? (
              <div className="kyc-person-actions">
                <button className="quiet-button" type="button" onClick={() => setEditor({ person })}>编辑</button>
                <form action={deleteKycPersonAction}>
                  <input type="hidden" name="personId" value={person.id} />
                  <ConfirmSubmitButton
                    className="template-delete-button"
                    title="删除这条人员信息？"
                    description={`删除 ${person.name} 后，其关联证件也需要先移除。已提交的历史审核快照不会改变。`}
                    warning="如果该人员已经关联证件，系统会阻止删除。"
                    confirmLabel="确认删除"
                    danger
                  >
                    删除
                  </ConfirmSubmitButton>
                </form>
              </div>
            ) : null}
          </article>
        ))}
        {people.length === 0 ? (
          <div className="kyc-empty-state">
            <strong>还没有人员信息</strong>
            <p>至少需要一位法定代表人和一位受益所有人才能提交审核。</p>
          </div>
        ) : null}
      </div>

      {editor ? <PersonEditor person={editor.person} editable={editable} onClose={() => setEditor(null)} /> : null}
    </section>
  );
}
