import Link from 'next/link';
import { MerchantShell } from '@/app/merchant/merchant-shell';
import { EmptyState, MetricCard, Notice, PageHeader, StatusBadge } from '@/components/morrow-ui';
import { requireMerchant } from '@/lib/auth';
import { getUnreadNotificationCount } from '@/lib/product-moderation';
import {
  listMerchantDirectReconciliation,
  summarizeDirectReconciliation
} from '@/lib/merchant-direct-after-sales';

export const dynamic = 'force-dynamic';

const money = (cents: number | null) =>
  cents == null ? '待核对' : new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'USD' }).format(cents / 100);

export default async function MerchantDirectReconciliationPage() {
  const merchant = await requireMerchant();
  const [notificationCount, rows] = await Promise.all([
    getUnreadNotificationCount(merchant.merchantId),
    listMerchantDirectReconciliation(merchant.merchantId)
  ]);
  const summary = summarizeDirectReconciliation(rows);

  return (
    <MerchantShell
      merchantName={merchant.name}
      merchantEmail={merchant.email}
      active="finance"
      notificationCount={notificationCount}
    >
      <div className="mui-breadcrumbs" style={{ marginBottom: 12 }}>
        <Link href="/merchant/finance">财务</Link>
        <span>/</span>
        <span>USD 直收对账</span>
      </div>
      <PageHeader
        title="USD 商家直收对账"
        subtitle="只展示 Stripe 沙箱直收订单。不计入 CNY 模拟账，也没有 20 天结算或可提现余额。"
      />

      <section className="mui-metrics" aria-label="直收汇总">
        <MetricCard title="已核验订单" value={summary.count} />
        <MetricCard title="实付合计" value={money(summary.gross)} />
        <MetricCard title="手续费（已读回）" value={money(summary.feesKnown)} />
        <MetricCard title="待核对手续费" value={summary.feesPending} />
        <MetricCard title="退款合计" value={money(summary.refunded)} />
        <MetricCard title="净额（已读回）" value={money(summary.netKnown)} />
      </section>

      <Notice tone="info">
        <p>手续费来自 Stripe balance transaction。查不到或读取失败时显示「待核对」，不会记为零。</p>
      </Notice>

      <div className="mui-panel" style={{ marginTop: 16 }}>
        <div className="mui-panel__head">
          <h2 className="mui-identity__title">逐单明细</h2>
        </div>
        {rows.length === 0 ? (
          <EmptyState title="还没有已付款的直收订单。" description="买家完成 Stripe 沙箱付款后会出现在这里。" />
        ) : (
          <div className="mui-row-list">
            {rows.map(row => (
              <Link className="mui-row" href={'/merchant/orders/' + row.orderId} key={row.orderId}>
                <div>
                  <p className="mui-identity__title">{row.orderNumber}</p>
                  <p className="mui-identity__sub">
                    实付 {money(row.amountCents)} · 手续费 {money(row.processingFeeCents)} · 退款 {money(row.refundedCents)} · 净额 {money(row.netCents)}
                  </p>
                </div>
                <StatusBadge tone={row.mismatch || row.processingFeeCents == null ? 'warning' : 'success'}>
                  {row.status === 'refunded' ? '已退款' : row.processingFeeCents == null ? '待核对' : '已匹配'}
                </StatusBadge>
              </Link>
            ))}
          </div>
        )}
      </div>
    </MerchantShell>
  );
}
