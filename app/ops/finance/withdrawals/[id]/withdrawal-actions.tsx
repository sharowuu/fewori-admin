'use client';

import { type ReactNode, useState } from 'react';
import { useFormStatus } from 'react-dom';
import {
  approveWithdrawalAction,
  failWithdrawalAction,
  payWithdrawalAction,
  processWithdrawalAction,
  rejectWithdrawalAction
} from '@/app/ops/finance-actions';
import type { WithdrawalStatus } from '@/lib/finance';
import { Button, Modal, Textarea } from '@/components/morrow-ui';

type WithdrawalAction = 'approve' | 'reject' | 'process' | 'pay' | 'fail';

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

const actionCopy: Record<WithdrawalAction, {
  title: string;
  description: string;
  submit: string;
  noteLabel: string;
  notePlaceholder: string;
  required: boolean;
  danger: boolean;
  icon: string;
  className: string;
}> = {
  approve: {
    title: '通过这笔提现申请？',
    description: '通过后商家端会看到审核结果，冻结金额继续保留。下一步需要管理员标记为“处理中”。',
    submit: '确认通过',
    noteLabel: '审核备注',
    notePlaceholder: '选填，仅平台内部可见',
    required: false,
    danger: false,
    icon: '✓',
    className: 'approve'
  },
  reject: {
    title: '驳回这笔提现申请？',
    description: '驳回后冻结金额会立即释放回商家可提现余额，并通知商家。原因会展示给商家。',
    submit: '确认驳回',
    noteLabel: '驳回原因',
    notePlaceholder: '请说明驳回原因，至少 2 个字符',
    required: true,
    danger: true,
    icon: '!',
    className: 'reject'
  },
  process: {
    title: '标记为处理中？',
    description: '标记后资金仍保持冻结，等待下一步确认模拟成功或处理失败。',
    submit: '标记处理中',
    noteLabel: '处理备注',
    notePlaceholder: '选填，记录本次处理说明',
    required: false,
    danger: false,
    icon: '→',
    className: 'process'
  },
  pay: {
    title: '确认模拟到账？',
    description: '确认后会产生一笔提现到账流水，商家状态变为“已到账”。当前仅模拟，不会真的向银行卡打款。',
    submit: '确认模拟到账',
    noteLabel: '到账备注',
    notePlaceholder: '选填，记录模拟打款信息',
    required: false,
    danger: false,
    icon: '¥',
    className: 'pay'
  },
  fail: {
    title: '标记为处理失败？',
    description: '失败后冻结金额会释放回商家可提现余额，并通知商家。原因会展示给商家。',
    submit: '确认处理失败',
    noteLabel: '失败原因',
    notePlaceholder: '请说明失败原因，至少 2 个字符',
    required: true,
    danger: true,
    icon: '!',
    className: 'fail'
  }
};

const actionForStatus: Partial<Record<WithdrawalStatus, WithdrawalAction[]>> = {
  requested: ['approve', 'reject'],
  approved: ['process'],
  processing: ['pay', 'fail']
};

export function WithdrawalActionBar({
  withdrawalId,
  withdrawalNumber,
  status
}: {
  withdrawalId: string;
  withdrawalNumber: string;
  status: WithdrawalStatus;
}) {
  const [activeAction, setActiveAction] = useState<WithdrawalAction | null>(null);
  const availableActions = actionForStatus[status] || [];

  function closeAfterSubmit() {
    setActiveAction(null);
  }

  if (availableActions.length === 0) {
    return <span className="finance-no-action">当前状态无需继续操作</span>;
  }

  const copy = activeAction ? actionCopy[activeAction] : null;
  const action = activeAction === 'approve'
    ? approveWithdrawalAction
    : activeAction === 'reject'
      ? rejectWithdrawalAction
      : activeAction === 'process'
        ? processWithdrawalAction
        : activeAction === 'pay'
          ? payWithdrawalAction
          : failWithdrawalAction;

  return (
    <>
      <div className="moderation-header-actions finance-detail-header-actions-block">
        <span className="moderation-header-actions-label">提现操作</span>
        <div className="moderation-quick-actions" role="group" aria-label="提现操作">
          {availableActions.map(item => {
            const itemCopy = actionCopy[item];
            return (
              <button
                className={`moderation-action-button ${itemCopy.className}`}
                type="button"
                key={item}
                onClick={() => setActiveAction(item)}
              >
                {itemCopy.submit}
              </button>
            );
          })}
        </div>
      </div>

      {activeAction && copy ? (
        <Modal open onClose={() => setActiveAction(null)} title={copy.title} size="md">
          <div className="mui-stack">
            <p className="mui-muted" style={{ margin: 0 }}>{copy.description}</p>

            <form action={action} className="mui-stack" onSubmit={closeAfterSubmit}>
              <input type="hidden" name="withdrawalId" value={withdrawalId} />
              <div className="moderation-record-reference">
                <span>提现编号</span>
                <code>{withdrawalNumber}</code>
              </div>
              <Textarea
                name="note"
                label={copy.noteLabel}
                hint={copy.required ? '必填 · 商家可见' : '选填 · 仅平台内部可见'}
                rows={4}
                maxLength={1000}
                minLength={copy.required ? 2 : undefined}
                required={copy.required}
                placeholder={copy.notePlaceholder}
              />
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <Button variant="secondary" type="button" onClick={() => setActiveAction(null)}>取消</Button>
                <PendingSubmitButton danger={copy.danger}>{copy.submit}</PendingSubmitButton>
              </div>
            </form>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
