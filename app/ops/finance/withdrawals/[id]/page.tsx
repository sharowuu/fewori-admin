import Link from 'next/link';
import { Notice, EmptyState, MetricCard, PageHeader, StatusBadge } from '@/components/fewori-ui';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/admin-auth';
import {
  WITHDRAWAL_STATUS_LABELS,
  getWithdrawalById,
  listFinanceAuditLogsForTarget
} from '@/lib/finance';
import {
  formatFinanceDate,
  formatFinanceMoney,
  withdrawalTimelineStatusLabel
} from '@/lib/finance-ui';
import { WithdrawalActionBar } from './withdrawal-actions';

export const dynamic = 'force-dynamic';

const auditActionLabels: Record<string, string> = {
  withdrawal_approve: '通过提现',
  withdrawal_reject: '驳回提现',
  withdrawal_process: '标记处理中',
  withdrawal_pay: '确认模拟到账',
  withdrawal_fail: '标记处理失败'
};

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function safeDecode(value: string | undefined) {
  if (!value) return '';
  try { return decodeURIComponent(value); } catch { return value; }
}

function withdrawalTone(status: string) {
  if (status === 'paid' || status === 'approved') return 'success' as const;
  if (status === 'rejected' || status === 'failed' || status === 'cancelled') return 'error' as const;
  return 'warning' as const;
}

export default async function OpsWithdrawalDetailPage({
  params,
  searchParams
}: {
  params: { id: string };
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  await requireAdmin();
  const [withdrawal, auditLogs] = await Promise.all([
    getWithdrawalById(params.id),
    listFinanceAuditLogsForTarget(params.id)
  ]);
  if (!withdrawal) notFound();

  const updated = Boolean(firstParam(searchParams?.updated));
  const error = safeDecode(firstParam(searchParams?.error));
  const reason = withdrawal.rejectionReason || withdrawal.failureReason;

  return (
    <>
      <div className="mui-breadcrumbs" style={{ marginBottom: 12 }}>
        <Link href="/ops/finance/withdrawals">提现审核</Link>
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
            <WithdrawalActionBar
              key={withdrawal.updatedAt}
              withdrawalId={withdrawal.id}
              withdrawalNumber={withdrawal.withdrawalNumber}
              status={withdrawal.status}
            />
          </>
        }
      />
      <p className="mui-muted" style={{ marginTop: 0, marginBottom: 16 }}>
        商家 {withdrawal.merchantName} · 申请于 {formatFinanceDate(withdrawal.requestedAt, true)}
      </p>

      {updated ? <Notice tone="success"><p>提现状态已更新，并已写入处理记录和审计日志。</p></Notice> : null}
      {error ? <Notice tone="error"><p>{error}</p></Notice> : null}
      {reason ? <Notice tone="warning"><p>{withdrawal.rejectionReason ? '驳回原因' : '失败原因'}：{reason}</p></Notice> : null}

      <section className="mui-metrics" aria-label="提现摘要">
        <MetricCard title="提现金额" value={formatFinanceMoney(withdrawal.amountCents, withdrawal.currency)} />
        <MetricCard title="手续费" value={formatFinanceMoney(withdrawal.feeCents, withdrawal.currency)} />
        <MetricCard title="到账金额" value={formatFinanceMoney(withdrawal.netAmountCents, withdrawal.currency)} />
        <MetricCard title="当前状态" value={WITHDRAWAL_STATUS_LABELS[withdrawal.status]} />
      </section>

      <div className="ops-review-detail-grid" style={{ marginTop: 16 }}>
        <div className="ops-review-main-stack mui-stack">
          <section className="mui-panel">
            <div className="mui-panel__head"><h2 className="mui-identity__title">商家信息</h2></div>
            <div className="mui-panel__body mui-stack">
              <div><span className="mui-tiny">商家名称</span><p className="mui-identity__title">{withdrawal.merchantName}</p></div>
              <div><span className="mui-tiny">商家邮箱</span><p className="mui-identity__title">{withdrawal.merchantEmail || '—'}</p></div>
              <div><span className="mui-tiny">商家 ID</span><p className="mui-identity__title"><code>{withdrawal.merchantId}</code></p></div>
              <div><span className="mui-tiny">提现编号</span><p className="mui-identity__title"><code>{withdrawal.withdrawalNumber}</code></p></div>
            </div>
          </section>

          <section className="mui-panel">
            <div className="mui-panel__head"><h2 className="mui-identity__title">收款账户</h2></div>
            <div className="mui-panel__body mui-stack">
              <div><span className="mui-tiny">银行名称</span><p className="mui-identity__title">{withdrawal.bankName}</p></div>
              <div><span className="mui-tiny">户名</span><p className="mui-identity__title">{withdrawal.bankAccountHolder}</p></div>
              <div><span className="mui-tiny">账户标签</span><p className="mui-identity__title">{withdrawal.bankAccountLabel}</p></div>
              <div><span className="mui-tiny">卡号后四位</span><p className="mui-identity__title">•••• {withdrawal.bankAccountLast4}</p></div>
              <div><span className="mui-tiny">商家备注</span><p className="mui-muted">{withdrawal.merchantNote || '—'}</p></div>
              <div><span className="mui-tiny">平台备注</span><p className="mui-muted">{withdrawal.reviewNote || '—'}</p></div>
            </div>
          </section>

          <section className="mui-panel">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">处理进度</h2>
              <span className="mui-tiny">状态变化只追加</span>
            </div>
            <div className="mui-panel__body mui-stack mui-scroll-list--md">
              {withdrawal.events.map(event => (
                <div key={event.id} className="mui-stack" style={{ borderBottom: '1px solid var(--border-default)', paddingBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <strong>{withdrawalTimelineStatusLabel(event.status)}</strong>
                    <time className="mui-tiny">{formatFinanceDate(event.createdAt, true)}</time>
                  </div>
                  {event.note ? <p className="mui-muted">{event.note}</p> : null}
                </div>
              ))}
              {withdrawal.events.length === 0 ? <EmptyState title="暂无处理进度" description="状态变更后会在这里留下记录。" /> : null}
            </div>
          </section>

          <section className="mui-panel">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">财务审计记录</h2>
              <span className="mui-tiny">{auditLogs.length} 条</span>
            </div>
            <div className="mui-panel__body mui-stack mui-scroll-list--md">
              {auditLogs.map(log => (
                <article key={log.id} className="mui-stack" style={{ borderBottom: '1px solid var(--border-default)', paddingBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <strong>{auditActionLabels[log.action] || log.action}</strong>
                    <time className="mui-tiny">{formatFinanceDate(log.createdAt, true)}</time>
                  </div>
                  <p className="mui-tiny">
                    {log.adminName} · {log.previousStatus ? WITHDRAWAL_STATUS_LABELS[log.previousStatus as keyof typeof WITHDRAWAL_STATUS_LABELS] : '—'}
                    {' → '}
                    {log.nextStatus ? WITHDRAWAL_STATUS_LABELS[log.nextStatus as keyof typeof WITHDRAWAL_STATUS_LABELS] : '—'}
                  </p>
                  {log.note ? <p className="mui-muted">{log.note}</p> : null}
                </article>
              ))}
              {auditLogs.length === 0 ? <EmptyState title="暂无审计记录" description="管理员操作提现后会在这里留痕。" /> : null}
            </div>
          </section>
        </div>

        <aside className="ops-review-side-stack mui-side-sticky--ops">
          <section className="mui-panel">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">{WITHDRAWAL_STATUS_LABELS[withdrawal.status]}</h2>
            </div>
            <div className="mui-panel__body mui-stack">
              <div><span className="mui-tiny">申请时间</span><p className="mui-identity__title">{formatFinanceDate(withdrawal.requestedAt, true)}</p></div>
              <div><span className="mui-tiny">审核时间</span><p className="mui-identity__title">{formatFinanceDate(withdrawal.reviewedAt, true)}</p></div>
              <div><span className="mui-tiny">处理开始</span><p className="mui-identity__title">{formatFinanceDate(withdrawal.processingAt, true)}</p></div>
              <div><span className="mui-tiny">完成时间</span><p className="mui-identity__title">{formatFinanceDate(withdrawal.completedAt, true)}</p></div>
              <p className="mui-tiny">状态按“待审核 → 已通过 → 处理中 → 已到账”流转；驳回或失败会释放冻结金额。</p>
            </div>
          </section>
          <section className="mui-panel">
            <div className="mui-panel__head"><h2 className="mui-identity__title">模拟资金</h2></div>
            <div className="mui-panel__body">
              <p className="mui-muted">当前操作不会调用 Stripe Payout 或银行接口，只验证审核与资金状态流转。</p>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
