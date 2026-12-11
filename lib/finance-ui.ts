import type { WithdrawalStatus } from './finance';

export const WITHDRAWAL_STATUS_CLASS: Record<WithdrawalStatus, string> = {
  requested: 'pending',
  approved: 'approved',
  processing: 'processing',
  paid: 'paid',
  rejected: 'rejected',
  failed: 'failed',
  cancelled: 'cancelled'
};

export function formatFinanceDate(value: string | null | undefined, withTime = false) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('zh-CN', withTime
    ? { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { year: 'numeric', month: 'short', day: 'numeric' }
  ).format(new Date(value));
}

export function formatFinanceMoney(cents: number, currency = 'CNY') {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2
  }).format(cents / 100);
}

export function withdrawalTimelineStatusLabel(status: WithdrawalStatus) {
  switch (status) {
    case 'requested': return '已提交申请';
    case 'approved': return '平台审核通过';
    case 'processing': return '提现处理中';
    case 'paid': return '提现已到账';
    case 'rejected': return '平台已驳回';
    case 'failed': return '提现处理失败';
    case 'cancelled': return '商家已取消';
  }
}
