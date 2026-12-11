import Link from 'next/link';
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
import { formatFinanceDate, formatFinanceMoney, WITHDRAWAL_STATUS_CLASS } from '@/lib/finance-ui';
import { PlatformFinancePanel } from '@/app/platform-finance-panel';

export const dynamic = 'force-dynamic';

const auditActionLabels: Record<string, string> = {
  withdrawal_approve: '通过提现',
  withdrawal_reject: '驳回提现',
  withdrawal_process: '标记处理中',
  withdrawal_pay: '确认模拟到账',
  withdrawal_fail: '标记处理失败'
};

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

  return (
    <main className="ops-page finance-ops-page">
      <header className="ops-header">
        <div>
          <p className="eyebrow">Finance reconciliation</p>
          <h1>财务对账</h1>
          <p>查看 USD 沙箱平台代收、服务费及商家结算，以及独立的 CNY 模拟账。任何操作都不会发起真实银行打款。</p>
        </div>
        <div className="finance-page-actions">
          <Link className="quiet-button" href="/ops/finance/transactions">查看资金流水</Link>
          <Link className="primary-button" href="/ops/finance/withdrawals">处理提现 <span>→</span></Link>
        </div>
      </header>

      <PlatformFinancePanel admin />
      <p className="platform-description">以下为 CNY 旧模拟账；USD 代收和结算单独列账。</p>
      <section className="finance-kpis" aria-label="平台资金概览">
        <div className="finance-kpi primary">
          <span>累计成交额</span>
          <strong>{formatFinanceMoney(summary.grossRevenueCents)}</strong>
          <small>{summary.paidOrderCount} 笔已付款订单</small>
        </div>
        <div className="finance-kpi">
          <span>平台佣金</span>
          <strong>{formatFinanceMoney(summary.platformCommissionCents)}</strong>
          <small>按订单总额 5% 计提</small>
        </div>
        <div className="finance-kpi">
          <span>商家可提现余额</span>
          <strong>{formatFinanceMoney(summary.availableToMerchantsCents)}</strong>
          <small>已解冻且未被提现占用</small>
        </div>
        <div className="finance-kpi">
          <span>待结算商家净额</span>
          <strong>{formatFinanceMoney(summary.awaitingSettlementCents)}</strong>
          <small>仍在确认收货 / 冻结期内</small>
        </div>
      </section>

      <section className="finance-metric-strip">
        <div><span>商家累计净收入</span><strong>{formatFinanceMoney(summary.merchantNetCents)}</strong></div>
        <div><span>提现冻结中</span><strong>{formatFinanceMoney(summary.heldWithdrawalCents)}</strong></div>
        <div><span>已完成提现</span><strong>{formatFinanceMoney(summary.paidWithdrawalCents)}</strong></div>
        <div><span>待审核提现</span><strong>{pendingCount} 笔</strong></div>
      </section>

      <section className="finance-info-banner">
        <span aria-hidden="true">i</span>
        <p><strong>对账口径</strong> 订单收款、佣金、支付手续费、提现冻结 / 释放、提现到账都会写入不可修改的资金流水；管理员每次审核提现都会留下独立审计记录。</p>
      </section>

      <section className="ops-stats finance-queue-stats" aria-label="提现处理队列">
        <Link href="/ops/finance/withdrawals?status=requested"><span>待审核</span><strong>{queue.requested}</strong><small>需要管理员审核</small></Link>
        <Link href="/ops/finance/withdrawals?status=approved"><span>已通过</span><strong>{queue.approved}</strong><small>等待标记处理</small></Link>
        <Link href="/ops/finance/withdrawals?status=processing"><span>处理中</span><strong>{queue.processing}</strong><small>等待模拟成功或失败</small></Link>
        <Link href="/ops/finance/withdrawals?status=paid"><span>已到账</span><strong>{queue.paid}</strong><small>已完成模拟打款</small></Link>
      </section>

      <div className="finance-grid finance-ops-grid">
        <section className="product-panel finance-panel">
          <div className="panel-head">
            <div className="tabs"><span className="tab active">最近资金流水 <b>{events.events.length}</b></span></div>
            <Link href="/ops/finance/transactions">全部流水 →</Link>
          </div>
          <div className="finance-event-list">
            {events.events.map(event => (
              <div className="finance-event-row" key={event.id}>
                <span className={`finance-event-mark ${event.direction}`} aria-hidden="true" />
                <div>
                  <strong>{event.description}</strong>
                  <span>{event.merchantName}{event.orderNumber ? ` · ${event.orderNumber}` : ''}{event.withdrawalNumber ? ` · ${event.withdrawalNumber}` : ''}</span>
                  <small>{formatFinanceDate(event.occurredAt, true)} · {event.eventNumber}</small>
                </div>
                <b className={event.direction === 'debit' ? 'debit' : ''}>{formatFinanceMoney(event.amountCents, event.currency)}</b>
              </div>
            ))}
            {events.events.length === 0 ? <div className="finance-empty compact"><strong>暂无资金流水</strong><p>订单收款后会自动生成。</p></div> : null}
          </div>
        </section>

        <aside className="finance-side-stack">
          <section className="product-panel finance-panel">
            <div className="panel-head">
              <div className="tabs"><span className="tab active">最近提现 <b>{withdrawals.total}</b></span></div>
              <Link href="/ops/finance/withdrawals">全部 →</Link>
            </div>
            <div className="finance-withdrawal-list">
              {withdrawals.withdrawals.map(withdrawal => (
                <Link className="finance-withdrawal-row" href={`/ops/finance/withdrawals/${withdrawal.id}`} key={withdrawal.id}>
                  <div>
                    <strong>{withdrawal.withdrawalNumber}</strong>
                    <span>{withdrawal.merchantName}</span>
                  </div>
                  <div className="finance-withdrawal-amount">
                    <strong>{formatFinanceMoney(withdrawal.amountCents, withdrawal.currency)}</strong>
                    <span className={`finance-status-pill ${WITHDRAWAL_STATUS_CLASS[withdrawal.status]}`}><i />{WITHDRAWAL_STATUS_LABELS[withdrawal.status]}</span>
                  </div>
                </Link>
              ))}
              {withdrawals.withdrawals.length === 0 ? <div className="finance-empty compact"><strong>还没有提现申请</strong><p>商家提交后会进入审核队列。</p></div> : null}
            </div>
          </section>

          <section className="product-panel finance-panel">
            <div className="panel-head"><div className="tabs"><span className="tab active">财务审计日志</span></div></div>
            <div className="finance-audit-list">
              {auditLogs.map(log => (
                <div className="finance-audit-row" key={log.id}>
                  <div><strong>{auditActionLabels[log.action] || log.action}</strong><span>{log.adminName} · {log.note || '未填写说明'}</span></div>
                  <time>{formatFinanceDate(log.createdAt, true)}</time>
                </div>
              ))}
              {auditLogs.length === 0 ? <div className="finance-empty compact"><strong>暂无财务审计记录</strong><p>管理员处理提现后会在这里留痕。</p></div> : null}
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
}
