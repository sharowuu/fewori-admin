import Link from 'next/link';
import { PlatformFinancePanel } from '@/app/platform-finance-panel';
import { FinanceOverviewPanels } from '@/app/ops/finance/finance-overview-panels';
import { ButtonLink, MetricCard, PageHeader, StatusBadge } from '@/components/fewori-ui';
import { requireAdmin } from '@/lib/admin-auth';
import {
  WITHDRAWAL_STATUS_LABELS,
  getPendingWithdrawalCount,
  getPlatformFinanceSummary,
  getWithdrawalQueueCounts,
  listFinanceAuditLogs,
  listFinancialEvents,
  listWithdrawals
} from '@/lib/finance';
import { formatFinanceDate, formatFinanceMoney } from '@/lib/finance-ui';

export const dynamic = 'force-dynamic';

const auditActionLabels: Record<string, string> = {
  withdrawal_approve: '通过提现',
  withdrawal_reject: '驳回提现',
  withdrawal_process: '标记处理中',
  withdrawal_pay: '确认模拟到账',
  withdrawal_fail: '标记处理失败'
};

function withdrawalTone(status: string) {
  if (status === 'paid' || status === 'approved') return 'success' as const;
  if (status === 'rejected' || status === 'cancelled' || status === 'failed') return 'error' as const;
  return 'warning' as const;
}

export default async function OpsFinancePage() {
  await requireAdmin();
  const [summary, queue, pendingCount, withdrawals, events, auditLogs] = await Promise.all([
    getPlatformFinanceSummary(),
    getWithdrawalQueueCounts(),
    getPendingWithdrawalCount(),
    listWithdrawals({ limit: 6 }),
    listFinancialEvents({ limit: 8 }),
    listFinanceAuditLogs(8)
  ]);

  const eventsNode = (
    <div className="mui-row-list">
      {events.events.map(event => (
        <div className="mui-row" key={event.id}>
          <div>
            <p className="mui-identity__title">{event.description}</p>
            <p className="mui-identity__sub">
              {event.merchantName}
              {event.orderNumber ? ` · ${event.orderNumber}` : ''}
              {event.withdrawalNumber ? ` · ${event.withdrawalNumber}` : ''}
              {' · '}
              {formatFinanceDate(event.occurredAt, true)}
            </p>
          </div>
          <span className="mui-money">
            {event.direction === 'debit' ? '−' : '+'}
            {formatFinanceMoney(event.amountCents, event.currency)}
          </span>
        </div>
      ))}
    </div>
  );

  const withdrawalsNode = (
    <div className="mui-row-list">
      {withdrawals.withdrawals.map(withdrawal => (
        <Link className="mui-row" href={`/ops/finance/withdrawals/${withdrawal.id}`} key={withdrawal.id}>
          <div>
            <p className="mui-identity__title">{withdrawal.withdrawalNumber}</p>
            <p className="mui-identity__sub">{withdrawal.merchantName}</p>
          </div>
          <StatusBadge tone={withdrawalTone(withdrawal.status)}>
            {WITHDRAWAL_STATUS_LABELS[withdrawal.status]}
          </StatusBadge>
          <span className="mui-money">{formatFinanceMoney(withdrawal.amountCents, withdrawal.currency)}</span>
        </Link>
      ))}
    </div>
  );

  const auditsNode = (
    <div className="mui-row-list">
      {auditLogs.map(log => (
        <div className="mui-row" key={log.id}>
          <div>
            <p className="mui-identity__title">{auditActionLabels[log.action] || log.action}</p>
            <p className="mui-identity__sub">{log.adminName} · {log.note || '未填写说明'}</p>
          </div>
          <span className="mui-tiny">{formatFinanceDate(log.createdAt, true)}</span>
        </div>
      ))}
    </div>
  );

  return (
    <>
      <PageHeader
        title="财务对账"
        actions={
          <>
            <ButtonLink href="/ops/finance/transactions" variant="secondary">
              查看资金流水
            </ButtonLink>
            <ButtonLink href="/ops/finance/withdrawals" variant="primary">
              处理提现
            </ButtonLink>
          </>
        }
      />

      <PlatformFinancePanel admin />

      <details className="mui-collapse">
        <summary>对账说明</summary>
        <div className="mui-collapse__body">
          <p>以下为 CNY 旧模拟账；USD 代收和结算单独列账。</p>
          <p>订单收款、佣金、支付手续费、提现冻结 / 释放、提现到账都会写入不可修改的资金流水；管理员每次审核提现都会留下独立审计记录。</p>
        </div>
      </details>

      
      <p className="mui-muted" style={{ marginBottom: 16 }}><Link className="mui-link" href="/ops/finance/direct">USD 商家直收对账</Link>（含差异标记与 CSV 导出）</p>
<section className="mui-metrics" aria-label="平台资金概览">
        <MetricCard title="累计成交额" value={formatFinanceMoney(summary.grossRevenueCents)} />
        <MetricCard title="平台佣金" value={formatFinanceMoney(summary.platformCommissionCents)} />
        <MetricCard title="商家可提现余额" value={formatFinanceMoney(summary.availableToMerchantsCents)} />
        <MetricCard title="待审核提现" value={pendingCount} />
      </section>
      <p className="mui-muted" style={{ marginTop: -8, marginBottom: 16 }}>
        提现队列：待审核 {queue.requested} · 已通过 {queue.approved} · 处理中 {queue.processing} · 已到账 {queue.paid} · 冻结中 {formatFinanceMoney(summary.heldWithdrawalCents)}
      </p>

      <FinanceOverviewPanels
        events={eventsNode}
        withdrawals={withdrawalsNode}
        audits={auditsNode}
        eventCount={events.events.length}
        withdrawalCount={withdrawals.total}
        auditCount={auditLogs.length}
        eventsEmpty={events.events.length === 0}
        withdrawalsEmpty={withdrawals.withdrawals.length === 0}
        auditsEmpty={auditLogs.length === 0}
      />
    </>
  );
}
