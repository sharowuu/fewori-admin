import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cancelWithdrawalAction } from '@/app/actions/finance';
import { ConfirmSubmitButton } from '@/app/confirm-submit-button';
import { MerchantShell } from '@/app/merchant/merchant-shell';
import { Notice, MetricCard, PageHeader, StatusBadge } from '@/components/morrow-ui';
import { requireMerchant } from '@/lib/auth';
import {
  WITHDRAWAL_STATUS_LABELS,
  getWithdrawalById
} from '@/lib/finance';
import {
  formatFinanceDate,
  formatFinanceMoney,
  withdrawalTimelineStatusLabel
} from '@/lib/finance-ui';
import { getUnreadNotificationCount } from '@/lib/product-moderation';

export const dynamic = 'force-dynamic';

function safeDecode(value: string | undefined) {
  if (!value) return '';
  try { return decodeURIComponent(value); } catch { return value; }
}

function withdrawalTone(status: string) {
  if (status === 'paid' || status === 'approved') return 'success' as const;
  if (status === 'rejected' || status === 'cancelled' || status === 'failed') return 'error' as const;
  return 'warning' as const;
}

export default async function WithdrawalDetailPage({
  params,
  searchParams
}: {
  params: { id: string };
  searchParams?: { requested?: string; cancelled?: string; error?: string };
}) {
  const merchant = await requireMerchant();
  const [withdrawal, notificationCount] = await Promise.all([
    getWithdrawalById(params.id, merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId)
  ]);
  if (!withdrawal) notFound();
  const error = safeDecode(searchParams?.error);
  const notice = searchParams?.requested
    ? '提现申请已提交，资金已冻结，等待平台审核。'
    : searchParams?.cancelled
      ? '提现申请已取消，冻结金额已释放。'
      : '';
  const canCancel = withdrawal.status === 'requested';
  const reason = withdrawal.rejectionReason || withdrawal.failureReason;

  return (
    <MerchantShell
      merchantName={merchant.name}
      merchantEmail={merchant.email}
      active="finance"
      notificationCount={notificationCount}
    >
      <div className="mui-breadcrumbs" style={{ marginBottom: 12 }}>
        <Link href="/merchant/finance">资金</Link>
        <span>/</span>
        <span>{withdrawal.withdrawalNumber}</span>
      </div>

      <PageHeader
        title={withdrawal.withdrawalNumber}
        actions={
          <>
            <StatusBadge tone={withdrawalTone(withdrawal.status)}>
              {WITHDRAWAL_STATUS_LABELS[withdrawal.status]}
            </StatusBadge>
            {canCancel ? (
              <form action={cancelWithdrawalAction}>
                <input type="hidden" name="withdrawalId" value={withdrawal.id} />
                <ConfirmSubmitButton
                  className="mui-btn mui-btn--secondary"
                  title="取消这笔提现申请？"
                  description="取消后，冻结金额会立即释放回可提现余额。此操作提交后无法恢复。"
                  confirmLabel="确认取消"
                >
                  取消申请
                </ConfirmSubmitButton>
              </form>
            ) : null}
          </>
        }
      />

      {notice ? (
        <Notice tone="success"><p>{notice}</p></Notice>
      ) : null}
      {error ? (
        <Notice tone="error"><p>{error}</p></Notice>
      ) : null}
      {reason ? (
        <Notice tone="error">
<p>{withdrawal.rejectionReason ? '驳回原因' : '失败原因'}：{reason}</p>
</Notice>
      ) : null}

      <section className="mui-metrics" aria-label="提现摘要">
        <MetricCard title="提现金额" value={formatFinanceMoney(withdrawal.amountCents, withdrawal.currency)} />
        <MetricCard title="手续费" value={formatFinanceMoney(withdrawal.feeCents, withdrawal.currency)} />
        <MetricCard title="到账金额" value={formatFinanceMoney(withdrawal.netAmountCents, withdrawal.currency)} />
        <MetricCard title="当前状态" value={WITHDRAWAL_STATUS_LABELS[withdrawal.status]} />
      </section>

      <section className="mui-split">
        <div className="mui-stack">
          <section className="mui-panel">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">收款账户</h2>
            </div>
            <div className="mui-panel__body mui-stack">
              <div><span className="mui-tiny">银行名称</span><p className="mui-identity__title">{withdrawal.bankName}</p></div>
              <div><span className="mui-tiny">户名</span><p className="mui-identity__title">{withdrawal.bankAccountHolder}</p></div>
              <div><span className="mui-tiny">账户标签</span><p className="mui-identity__title">{withdrawal.bankAccountLabel || '—'}</p></div>
              <div><span className="mui-tiny">卡号后四位</span><p className="mui-identity__title">•••• {withdrawal.bankAccountLast4}</p></div>
              <div><span className="mui-tiny">商家备注</span><p className="mui-identity__title">{withdrawal.merchantNote || '—'}</p></div>
              <div><span className="mui-tiny">平台备注</span><p className="mui-identity__title">{withdrawal.reviewNote || '—'}</p></div>
            </div>
          </section>

          <section className="mui-panel">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">处理进度</h2>
              <span className="mui-tiny">所有状态变化都会追加记录</span>
            </div>
            <div className="mui-panel__body">
              <ol className="finance-timeline">
                {withdrawal.events.map(event => (
                  <li key={event.id} className={event.status === withdrawal.status ? 'current' : ''}>
                    <span className="finance-timeline-dot" aria-hidden="true" />
                    <div>
                      <strong>{withdrawalTimelineStatusLabel(event.status)}</strong>
                      <time>{formatFinanceDate(event.createdAt, true)}</time>
                      {event.note ? <p>{event.note}</p> : null}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </div>

        <aside className="mui-stack mui-side-sticky">
          <section className="mui-panel">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">{WITHDRAWAL_STATUS_LABELS[withdrawal.status]}</h2>
            </div>
            <div className="mui-panel__body mui-stack">
              <div><span className="mui-tiny">申请时间</span><p className="mui-identity__title">{formatFinanceDate(withdrawal.requestedAt, true)}</p></div>
              <div><span className="mui-tiny">审核时间</span><p className="mui-identity__title">{formatFinanceDate(withdrawal.reviewedAt, true)}</p></div>
              <div><span className="mui-tiny">处理开始</span><p className="mui-identity__title">{formatFinanceDate(withdrawal.processingAt, true)}</p></div>
              <div><span className="mui-tiny">完成时间</span><p className="mui-identity__title">{formatFinanceDate(withdrawal.completedAt, true)}</p></div>
              <p className="mui-muted">{canCancel ? '平台审核前可以取消，取消后冻结金额会立即释放。' : '申请进入审核或处理流程后，商家端不能自行取消。'}</p>
            </div>
          </section>
          <section className="mui-panel">
            <div className="mui-panel__body">
              <h2 className="mui-identity__title">模拟资金</h2>
              <p className="mui-muted">当前状态用于验证提现审核和处理流程，不代表真实银行到账。</p>
            </div>
          </section>
        </aside>
      </section>
    </MerchantShell>
  );
}
