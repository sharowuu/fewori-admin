import Link from 'next/link';
import { MerchantSidebar } from '@/app/merchant/merchant-sidebar';
import { requireMerchant } from '@/lib/auth';
import {
  FINANCIAL_DIRECTION_LABELS,
  FINANCIAL_EVENT_LABELS,
  WITHDRAWAL_STATUS_LABELS,
  getFinanceSummary
} from '@/lib/finance';
import { formatFinanceDate, formatFinanceMoney, WITHDRAWAL_STATUS_CLASS } from '@/lib/finance-ui';
import { getUnreadNotificationCount } from '@/lib/product-moderation';
import { PlatformFinancePanel } from '@/app/platform-finance-panel';

export const dynamic = 'force-dynamic';

function settlementLabel(item: { status: string; confirmedAt: string | null; settlementAvailableAt: string | null }) {
  if (item.status === 'available') return '可提现';
  if (item.confirmedAt && item.settlementAvailableAt) return `${formatFinanceDate(item.settlementAvailableAt)} 解冻`;
  return '待确认收货';
}

function safeDecode(value: string | undefined) {
  if (!value) return '';
  try { return decodeURIComponent(value); } catch { return value; }
}

export default async function FinancePage({
  searchParams
}: {
  searchParams?: { error?: string };
}) {
  const merchant = await requireMerchant();
  const [finance, notificationCount] = await Promise.all([
    getFinanceSummary(merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId)
  ]);
  const error = safeDecode(searchParams?.error);

  return (
    <div className="app-shell">
      <MerchantSidebar
        merchantName={merchant.name}
        merchantEmail={merchant.email}
        active="finance"
        notificationCount={notificationCount}
      />

      <main className="main finance-page">
        <header className="page-header">
          <div>
            <p className="eyebrow">Finance overview</p>
            <h1>资金</h1>
            <p className="page-subtitle">查看订单结算、平台佣金和提现进度。当前为本地模拟资金，不会产生真实转账。</p>
          </div>
          <div className="finance-page-actions">
            <Link className="quiet-button" href="/merchant/orders">查看订单</Link>
            <Link className="primary-button" href="/merchant/finance/withdraw">
              申请提现 <span>→</span>
            </Link>
          </div>
        </header>

        {error ? <div className="notice-banner error"><span>!</span><p>{error}</p></div> : null}

        <PlatformFinancePanel merchantId={merchant.merchantId} />
        <p className="platform-description">以下为 CNY 旧模拟账；不包含 USD 沙箱代收款。</p>
        <section className="finance-kpis" aria-label="商家财务概览">
          <div className="finance-kpi primary"><span>可提现余额</span><strong>{formatFinanceMoney(finance.availableCents)}</strong><small>{finance.availableCount} 笔订单已解冻</small></div>
          <div className="finance-kpi"><span>待结算</span><strong>{formatFinanceMoney(finance.awaitingSettlementCents)}</strong><small>{finance.awaitingSettlementCount} 笔订单等待解冻</small></div>
          <div className="finance-kpi"><span>冻结中</span><strong>{formatFinanceMoney(finance.heldWithdrawalCents)}</strong><small>{finance.pendingWithdrawalCount} 笔提现处理中</small></div>
          <div className="finance-kpi"><span>累计净收入</span><strong>{formatFinanceMoney(finance.merchantNetCents)}</strong><small>{finance.paidOrderCount} 笔已付款订单</small></div>
        </section>

        <section className="finance-metric-strip">
          <div><span>累计成交额</span><strong>{formatFinanceMoney(finance.grossRevenueCents)}</strong></div>
          <div><span>平台佣金</span><strong>{formatFinanceMoney(finance.platformCommissionCents)}</strong></div>
          <div><span>已结算净收入</span><strong>{formatFinanceMoney(finance.settledNetCents)}</strong></div>
          <div><span>累计已提现</span><strong>{formatFinanceMoney(finance.withdrawnCents)}</strong></div>
        </section>

        <section className="finance-info-banner">
          <span aria-hidden="true">i</span>
          <p><strong>结算规则</strong> 买家确认收货后进入 30 天冻结期；解冻后计入可提现余额。平台佣金按订单总额的 5% 计算，提现手续费当前为 0。</p>
        </section>

        <div className="finance-grid">
          <section className="product-panel finance-panel">
            <div className="panel-head">
              <div className="tabs"><span className="tab active">订单结算明细 <b>{finance.items.length}</b></span></div>
              <Link href="/merchant/orders">全部订单 →</Link>
            </div>
            {finance.items.length === 0 ? (
              <div className="finance-empty">
                <strong>还没有可结算收入</strong>
                <p>订单完成支付后，会在这里生成待结算记录。</p>
                <Link className="quiet-button" href="/merchant/orders">查看订单</Link>
              </div>
            ) : (
              <>
                <div className="finance-table-head" aria-hidden="true">
                  <span>订单 / 商品</span><span>订单总额</span><span>平台佣金</span><span>商家净额</span><span>结算状态</span>
                </div>
                <div className="finance-list">
                  {finance.items.map(item => (
                    <Link className="finance-row finance-settlement-row" href={`/merchant/orders/${item.id}`} key={item.id}>
                      <div className="finance-order-id">
                        <strong>{item.orderNumber}</strong>
                        <span>{item.productTitle}</span>
                      </div>
                      <strong className="finance-amount">{formatFinanceMoney(item.totalCents, item.currency)}</strong>
                      <span className="finance-muted-amount">−{formatFinanceMoney(item.platformFeeCents, item.currency)}</span>
                      <strong className="finance-amount">{formatFinanceMoney(item.merchantNetCents, item.currency)}</strong>
                      <span className={`finance-status-pill ${item.status}`}>
                        <i />{settlementLabel(item)}
                      </span>
                    </Link>
                  ))}
                </div>
              </>
            )}
          </section>

          <aside className="finance-side-stack">
            <section className="product-panel finance-panel">
              <div className="panel-head">
                <div className="tabs"><span className="tab active">提现记录 <b>{finance.withdrawals.length}</b></span></div>
                <Link href="/merchant/finance/withdraw">申请 →</Link>
              </div>
              <div className="finance-withdrawal-list">
                {finance.withdrawals.slice(0, 8).map(withdrawal => (
                  <Link className="finance-withdrawal-row" href={`/merchant/finance/withdrawals/${withdrawal.id}`} key={withdrawal.id}>
                    <div>
                      <strong>{withdrawal.withdrawalNumber}</strong>
                      <span>{formatFinanceDate(withdrawal.requestedAt, true)}</span>
                    </div>
                    <div className="finance-withdrawal-amount">
                      <strong>{formatFinanceMoney(withdrawal.amountCents, withdrawal.currency)}</strong>
                      <span className={`finance-status-pill ${WITHDRAWAL_STATUS_CLASS[withdrawal.status]}`}><i />{WITHDRAWAL_STATUS_LABELS[withdrawal.status]}</span>
                    </div>
                  </Link>
                ))}
                {finance.withdrawals.length === 0 ? <div className="finance-empty compact"><strong>还没有提现记录</strong><p>满足最低 ¥10.00 后可申请。</p></div> : null}
              </div>
            </section>

            <section className="product-panel finance-panel">
              <div className="panel-head"><div className="tabs"><span className="tab active">资金流水</span></div></div>
              <div className="finance-event-list">
                {finance.events.slice(0, 8).map(event => (
                  <div className="finance-event-row" key={event.id}>
                    <span className={`finance-event-mark ${event.direction}`} aria-hidden="true" />
                    <div>
                      <strong>{FINANCIAL_EVENT_LABELS[event.eventType]}</strong>
                      <span>{event.description}</span>
                      <small>{formatFinanceDate(event.occurredAt, true)} · {FINANCIAL_DIRECTION_LABELS[event.direction]}</small>
                    </div>
                    <b className={event.direction === 'debit' ? 'debit' : ''}>
                      {event.direction === 'debit' ? '−' : event.direction === 'credit' ? '+' : ''}{formatFinanceMoney(event.amountCents, event.currency)}
                    </b>
                  </div>
                ))}
                {finance.events.length === 0 ? <div className="finance-empty compact"><strong>暂无资金流水</strong><p>订单收款后会自动记录。</p></div> : null}
              </div>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
