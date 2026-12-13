'use client';

import { type ReactNode, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { ConfirmSubmitButton } from '@/app/confirm-submit-button';
import { DateInput } from '@/app/date-input';
import {
  addKycPersonAction,
  deleteKycPersonAction,
  updateKycPersonAction
} from '@/app/actions/kyc';
import type { KycPerson, KycPersonRole } from '@/lib/kyc';
import { Button, Checkbox, EmptyState, FieldLabel, Input, Modal, Select, Textarea } from '@/components/morrow-ui';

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
    <Button variant="primary" type="submit" loading={pending} disabled={pending}>
      {pending ? '保存中…' : children}
    </Button>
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
  return (
    <Modal open onClose={onClose} title={person ? '编辑人员信息' : '新增人员'} size="lg">
      <div className="mui-stack">
        <p className="mui-muted" style={{ margin: 0 }}>法定代表人和持股 25% 及以上的受益所有人都需要完整填写。</p>

        <form
          key={person?.id || 'new-person'}
          action={person ? updateKycPersonAction : addKycPersonAction}
          className="mui-stack"
          onSubmit={onClose}
        >
          {person ? <input type="hidden" name="personId" value={person.id} /> : null}
          <div className="mui-field-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
            <Select
              name="role"
              label="人员角色 *"
              options={roleOptions}
              defaultValue={person?.role || 'representative'}
              disabled={!editable}
              placeholder="请选择人员角色"
            />
            <Input
              name="name"
              label="姓名 *"
              defaultValue={person?.name || ''}
              maxLength={120}
              required
              disabled={!editable}
              autoComplete="name"
              placeholder="请输入证件上的完整姓名"
            />
            <label className="mui-field">
              <FieldLabel>出生日期 *</FieldLabel>
              <DateInput name="dateOfBirth" defaultValue={person?.dateOfBirth || ''} disabled={!editable} placeholder="请选择出生日期" />
            </label>
            <Input
              name="title"
              label="职位"
              defaultValue={person?.title || ''}
              maxLength={500}
              disabled={!editable}
              placeholder="例如：CEO、Manager"
            />
            <Input
              name="nationality"
              label="国籍 *"
              defaultValue={person?.nationality || ''}
              maxLength={100}
              required
              disabled={!editable}
              placeholder="例如：美国"
            />
            <Input
              name="residenceCountry"
              label="居住国家 / 地区 *"
              defaultValue={person?.residenceCountry || ''}
              maxLength={100}
              required
              disabled={!editable}
              placeholder="例如：美国"
            />
          </div>
          <Textarea
            name="residentialAddress"
            label="居住地址 *"
            defaultValue={person?.residentialAddress || ''}
            maxLength={500}
            rows={3}
            required
            disabled={!editable}
            placeholder="街道、城市、州 / 省、邮编"
          />
          <Input
            type="number"
            name="ownershipPercentage"
            label="持股比例 (%)"
            hint="如果选择“受益所有人”，该项必须大于 0。"
            defaultValue={person?.ownershipPercentage ?? ''}
            min={0}
            max={100}
            step={0.01}
            disabled={!editable}
            placeholder="受益所有人必填"
          />

          <div className="mui-stack">
            <Checkbox name="isPep" value="1" defaultChecked={person?.isPep || false} disabled={!editable} label="该人员是政治公众人物（PEP）" />
            <Checkbox name="sanctionsDeclaration" value="1" defaultChecked={person?.sanctionsDeclaration || false} disabled={!editable} label="该人员不在制裁名单中，且声明信息真实" />
          </div>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button variant="secondary" type="button" onClick={onClose}>取消</Button>
            <PendingSubmitButton>{person ? '保存人员' : '添加人员'}</PendingSubmitButton>
          </div>
        </form>
      </div>
    </Modal>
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
    <section className="mui-panel">
      <div className="mui-panel__head">
        <div>
          <h2 className="mui-identity__title">人员与受益所有人</h2>
          <p className="mui-tiny">补充法定代表人、董事、高管和最终受益所有人。</p>
        </div>
        {editable ? (
          <Button variant="primary" type="button" onClick={() => setEditor({ person: null })}>
            新增人员
          </Button>
        ) : null}
      </div>

      <div className="mui-panel__body mui-stack">
        {people.map(person => (
          <article className="mui-stack" key={person.id} style={{ borderBottom: '1px solid var(--border-default)', paddingBottom: 12 }}>
            <div className="mui-stack">
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <span className="mui-tiny">{KYC_ROLE_LABELS[person.role]}</span>
                <strong className="mui-identity__title">{person.name}</strong>
                {person.isPep ? <span className="mui-tiny">PEP</span> : null}
              </div>
              <p className="mui-tiny">
                {person.nationality || '未填写国籍'} · {person.residenceCountry || '未填写居住国家'}
                {person.role === 'beneficial_owner' ? ` · 持股 ${person.ownershipPercentage ?? 0}%` : ''}
                {' · '}出生日期 {person.dateOfBirth || '未填写'}
                {' · '}制裁声明 {person.sanctionsDeclaration ? '已确认' : '未确认'}
              </p>
              <p className="mui-muted">{person.residentialAddress || '尚未填写居住地址'}</p>
            </div>
            {editable ? (
              <div style={{ display: 'flex', gap: 8 }}>
                <Button variant="secondary" type="button" onClick={() => setEditor({ person })}>编辑</Button>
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
          <EmptyState title="还没有人员信息" description="至少需要一位法定代表人和一位受益所有人才能提交审核。" />
        ) : null}
      </div>

      {editor ? <PersonEditor person={editor.person} editable={editable} onClose={() => setEditor(null)} /> : null}
    </section>
  );
}
