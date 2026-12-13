import Link from 'next/link';
import { MerchantShell } from '@/app/merchant/merchant-shell';
import { FinancePanels } from '@/app/merchant/finance/finance-panels';
import { PlatformFinancePanel } from '@/app/platform-finance-panel';
import { Notice, ButtonLink, MetricCard, PageHeader, StatusBadge } from '@/components/morrow-ui';
import { requireMerchant } from '@/lib/auth';
import {
  FINANCIAL_DIRECTION_LABELS,
  FINANCIAL_EVENT_LABELS,
  WITHDRAWAL_STATUS_LABELS,
  getFinanceSummary
} from '@/lib/finance';
import { formatFinanceDate, formatFinanceMoney } from '@/lib/finance-ui';
import { getUnreadNotificationCount } from '@/lib/product-moderation';

export const dynamic = 'force-dynamic';

function settlementLabel(item: { status: string; confirmedAt: string | null; settlementAvailableAt: string | null }) {
  if (item.status === 'available') return '可提现';
  if (item.confirmedAt && item.settlementAvailableAt) return `${formatFinanceDate(item.settlementAvailableAt)} 解冻`;
  return '待确认收货';
}

function safeDecode(value: string | undefined) {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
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

  const settlements = (
    <div className="mui-data-table-wrap" style={{ maxHeight: 'none' }}>
      <table className="mui-data-table">
        <thead>
          <tr>
            <th>订单 / 商品</th>
            <th className="mui-money">订单总额</th>
            <th className="mui-money">平台佣金</th>
            <th className="mui-money">商家净额</th>
            <th>结算状态</th>
          </tr>
        </thead>
        <tbody>
          {finance.items.map(item => (
            <tr key={item.id}>
              <td>
                <Link className="mui-link-plain" href={`/merchant/orders/${item.id}`}>
                  <p className="mui-identity__title">{item.orderNumber}</p>
                  <p className="mui-identity__sub">{item.productTitle}</p>
                </Link>
              </td>
              <td className="mui-money">{formatFinanceMoney(item.totalCents, item.currency)}</td>
              <td className="mui-money">−{formatFinanceMoney(item.platformFeeCents, item.currency)}</td>
              <td className="mui-money">{formatFinanceMoney(item.merchantNetCents, item.currency)}</td>
              <td>
                <StatusBadge tone={item.status === 'available' ? 'success' : 'neutral'}>
                  {settlementLabel(item)}
                </StatusBadge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const withdrawals = (
    <div className="mui-data-table-wrap" style={{ maxHeight: 'none' }}>
      <table className="mui-data-table">
        <thead>
          <tr>
            <th>提现单号</th>
            <th>申请时间</th>
            <th className="mui-money">金额</th>
            <th>状态</th>
          </tr>
        </thead>
        <tbody>
          {finance.withdrawals.map(withdrawal => (
            <tr key={withdrawal.id}>
              <td>
                <Link className="mui-link" href={`/merchant/finance/withdrawals/${withdrawal.id}`}>
                  {withdrawal.withdrawalNumber}
                </Link>
              </td>
              <td className="mui-tiny">{formatFinanceDate(withdrawal.requestedAt, true)}</td>
              <td className="mui-money">{formatFinanceMoney(withdrawal.amountCents, withdrawal.currency)}</td>
              <td>
                <StatusBadge
                  tone={
                    withdrawal.status === 'paid' || withdrawal.status === 'approved'
                      ? 'success'
                      : withdrawal.status === 'rejected' || withdrawal.status === 'cancelled'
                        ? 'error'
                        : 'warning'
                  }
                >
                  {WITHDRAWAL_STATUS_LABELS[withdrawal.status]}
                </StatusBadge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const events = (
    <div className="mui-data-table-wrap" style={{ maxHeight: 'none' }}>
      <table className="mui-data-table">
        <thead>
          <tr>
            <th>类型</th>
            <th>说明</th>
            <th>时间</th>
            <th className="mui-money">金额</th>
          </tr>
        </thead>
        <tbody>
          {finance.events.map(event => (
            <tr key={event.id}>
              <td>{FINANCIAL_EVENT_LABELS[event.eventType]}</td>
              <td>
                <p className="mui-identity__title">{event.description}</p>
                <p className="mui-identity__sub">{FINANCIAL_DIRECTION_LABELS[event.direction]}</p>
              </td>
              <td className="mui-tiny">{formatFinanceDate(event.occurredAt, true)}</td>
              <td className="mui-money">
                {event.direction === 'debit' ? '−' : event.direction === 'credit' ? '+' : ''}
                {formatFinanceMoney(event.amountCents, event.currency)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <MerchantShell
      merchantName={merchant.name}
      merchantEmail={merchant.email}
      active="finance"
      notificationCount={notificationCount}
    >
      <PageHeader
        title="资金"
        actions={
          <>
            <Link className="mui-link" href="/merchant/orders">
              查看订单
            </Link>
            <ButtonLink href="/merchant/finance/withdraw" variant="primary">
              申请提现
            </ButtonLink>
          </>
        }
      />
      <p className="mui-muted" style={{ marginBottom: 16 }}>
        <Link className="mui-link" href="/merchant/finance/direct">查看 USD 商家直收对账</Link>
        （不计入下方 CNY 模拟账）
      </p>

      {error ? (
        <Notice tone="error">
<p>{error}</p>
</Notice>
      ) : null}

      <PlatformFinancePanel merchantId={merchant.merchantId} />

      <section className="mui-metrics" aria-label="商家财务概览">
        <MetricCard title="可提现余额" value={formatFinanceMoney(finance.availableCents)} />
        <MetricCard title="待结算" value={formatFinanceMoney(finance.awaitingSettlementCents)} />
        <MetricCard title="冻结中" value={formatFinanceMoney(finance.heldWithdrawalCents)} />
        <MetricCard title="累计已提现" value={formatFinanceMoney(finance.withdrawnCents)} />
      </section>

      <details className="mui-collapse">
        <summary>结算规则</summary>
        <div className="mui-collapse__body">
          <p>买家确认收货后进入 30 天冻结期；解冻后计入可提现余额。</p>
          <p>
            平台佣金按订单总额的 5% 计算，提现手续费当前为 0。累计成交额{' '}
            {formatFinanceMoney(finance.grossRevenueCents)}，平台佣金{' '}
            {formatFinanceMoney(finance.platformCommissionCents)}，已结算净收入{' '}
            {formatFinanceMoney(finance.settledNetCents)}。
          </p>
        </div>
      </details>

      <FinancePanels
        settlements={settlements}
        withdrawals={withdrawals}
        events={events}
        settlementCount={finance.items.length}
        withdrawalCount={finance.withdrawals.length}
        eventCount={finance.events.length}
        settlementsEmpty={finance.items.length === 0}
        withdrawalsEmpty={finance.withdrawals.length === 0}
        eventsEmpty={finance.events.length === 0}
      />
    </MerchantShell>
  );
}
