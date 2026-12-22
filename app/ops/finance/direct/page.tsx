import Link from 'next/link';
import { EmptyState, MetricCard, Notice, PageHeader, StatusBadge } from '@/components/fewori-ui';
import { requireAdmin } from '@/lib/admin-auth';
import {
  listMerchantDirectReconciliation,
  summarizeDirectReconciliation
} from '@/lib/merchant-direct-after-sales';

export const dynamic = 'force-dynamic';

const money = (cents: number | null) =>
  cents == null ? '待核对' : new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'USD' }).format(cents / 100);

export default async function OpsDirectReconciliationPage({
  searchParams
}: {
  searchParams?: { q?: string };
}) {
  await requireAdmin();
  const q = (searchParams?.q || '').trim();
  const rows = await listMerchantDirectReconciliation(undefined, q || undefined);
  const summary = summarizeDirectReconciliation(rows);

  return (
    <div className="mui-stack">
      <PageHeader
        title="USD 商家直收对账"
        subtitle="平台查看全部直收订单的实付、手续费、退款与净额。不写入 CNY 模拟账或平台代收结算。"
        actions={
          <>
            <Link className="mui-btn mui-btn--secondary" href={'/ops/finance/direct/export' + (q ? '?q=' + encodeURIComponent(q) : '')}>
              导出 CSV
            </Link>
            <Link className="mui-btn mui-btn--secondary" href="/ops/finance">返回财务</Link>
          </>
        }
      />

      <form className="mui-toolbar" action="/ops/finance/direct" method="get">
        <input className="mui-input" name="q" defaultValue={q} placeholder="按订单号查找" />
        <button className="mui-btn mui-btn--secondary" type="submit">查找</button>
      </form>

      <section className="mui-metrics" aria-label="直收汇总">
        <MetricCard title="订单数" value={summary.count} />
        <MetricCard title="实付合计" value={money(summary.gross)} />
        <MetricCard title="手续费（已读回）" value={money(summary.feesKnown)} />
        <MetricCard title="待核对笔数" value={summary.feesPending} />
        <MetricCard title="退款合计" value={money(summary.refunded)} />
        <MetricCard title="差异/待核对" value={summary.mismatchCount} />
      </section>

      <Notice tone="warning">
        <p>手续费缺失时标记为「待核对」，不会记为零。差异列用于提示需要人工核对的订单。</p>
      </Notice>

      <div className="mui-panel">
        <div className="mui-panel__head"><h2 className="mui-identity__title">直收明细</h2></div>
        {rows.length === 0 ? (
          <EmptyState title="没有匹配的直收订单。" description="可清空查找条件，或等待商家完成沙箱收款。" />
        ) : (
          <div className="mui-row-list">
            {rows.map(row => (
              <Link className="mui-row" href={'/order/' + row.publicToken} key={row.orderId}>
                <div>
                  <p className="mui-identity__title">{row.orderNumber} · {row.merchantName}</p>
                  <p className="mui-identity__sub">
                    实付 {money(row.amountCents)} · 手续费 {money(row.processingFeeCents)} · 退款 {money(row.refundedCents)} · 净额 {money(row.netCents)}
                  </p>
                </div>
                <StatusBadge tone={row.mismatch || row.processingFeeCents == null ? 'warning' : 'success'}>
                  {row.mismatch || row.processingFeeCents == null ? '待核对/差异' : '已匹配'}
                </StatusBadge>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
