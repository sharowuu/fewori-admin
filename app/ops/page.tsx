import Link from 'next/link';
import { ButtonLink, MetricCard, PageHeader, StatusBadge } from '@/components/fewori-ui';
import { requireAdmin } from '@/lib/admin-auth';
import { getPlatformSummary, listMerchantSummaries } from '@/lib/ops';

export const dynamic = 'force-dynamic';
const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 2 });
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' });

export default async function OpsOverviewPage() {
  await requireAdmin();
  const [summary, merchants] = await Promise.all([getPlatformSummary(), listMerchantSummaries()]);
  return (
    <>
      <PageHeader
        title="平台概览"
        actions={<ButtonLink href="/ops/merchants" variant="secondary">管理商家</ButtonLink>}
      />
      <section className="mui-metrics" aria-label="平台统计">
        <MetricCard title="商家总数" value={summary.merchantCount} />
        <MetricCard title="商品" value={summary.productCount} />
        <MetricCard title="买家" value={summary.buyerCount} />
        <MetricCard title="已付款订单" value={summary.paidOrderCount} />
      </section>
      <section className="mui-stack ops-overview-columns">
        <div className="mui-panel">
          <div className="mui-panel__head">
            <h2 className="mui-identity__title">最近商家</h2>
            <Link className="mui-link" href="/ops/merchants">查看全部</Link>
          </div>
          <div className="mui-row-list">
            {merchants.slice(0, 6).map(merchant => (
              <Link className="mui-row ops-overview-merchant-row" href={`/ops/merchants/${merchant.id}`} key={merchant.id}>
                <div className="mui-identity">
                  <div className="mui-identity__media">{merchant.name.slice(0, 1).toUpperCase()}</div>
                  <div>
                    <p className="mui-identity__title">{merchant.name}</p>
                    <p className="mui-identity__sub">{merchant.email}</p>
                  </div>
                </div>
                <StatusBadge tone={merchant.status === 'active' ? 'success' : 'error'}>
                  {merchant.status === 'active' ? '正常' : '已暂停'}
                </StatusBadge>
                <span className="mui-muted">{merchant.productCount} 商品</span>
                <time className="mui-tiny">{dateFormatter.format(new Date(merchant.createdAt))}</time>
              </Link>
            ))}
            {merchants.length === 0 ? <div className="mui-panel__body mui-muted">还没有商家。</div> : null}
          </div>
        </div>
        <div className="mui-panel">
          <div className="mui-panel__head"><h2 className="mui-identity__title">交易概览</h2></div>
          <div className="mui-panel__body mui-stack">
            <div><span className="mui-tiny">订单总数</span><p className="mui-identity__title">{summary.orderCount}</p></div>
            <div><span className="mui-tiny">已付款订单</span><p className="mui-identity__title">{summary.paidOrderCount}</p></div>
            <div><span className="mui-tiny">CNY 模拟待结算</span><p className="mui-identity__title mui-money">{money.format(summary.awaitingSettlementCents / 100)}</p></div>
            <div><span className="mui-tiny">CNY 模拟成交额</span><p className="mui-identity__title mui-money">{money.format(summary.grossRevenueCents / 100)}</p></div>
          </div>
        </div>
      </section>
    </>
  );
}
