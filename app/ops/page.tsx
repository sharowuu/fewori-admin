import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-auth';
import { getPlatformSummary, listMerchantSummaries } from '@/lib/ops';

export const dynamic = 'force-dynamic';
const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 2 });
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' });

export default async function OpsOverviewPage() {
  await requireAdmin();
  const [summary, merchants] = await Promise.all([getPlatformSummary(), listMerchantSummaries()]);
  return (
    <main className="ops-page">
      <header className="ops-header"><div><p className="eyebrow">Platform overview</p><h1>平台概览</h1><p>卖家、商品和交易的整体运行情况。</p></div><Link className="quiet-button" href="/ops/merchants">管理卖家</Link></header>
      <section className="ops-stats">
        <div><span>卖家总数</span><strong>{summary.merchantCount}</strong><small>{summary.activeMerchantCount} 正常 · {summary.suspendedMerchantCount} 暂停</small></div>
        <div><span>商品</span><strong>{summary.productCount}</strong><small>{summary.publishedProductCount} 个已发布</small></div>
        <div><span>买家</span><strong>{summary.buyerCount}</strong><small>独立买家账号</small></div>
        <div><span>CNY 模拟成交额</span><strong>{money.format(summary.grossRevenueCents / 100)}</strong><small>{summary.paidOrderCount} 笔已付款订单</small></div>
      </section>
      <section className="ops-grid">
        <div className="ops-card">
          <div className="ops-card-head"><div><p className="eyebrow">Merchants</p><h2>最近卖家</h2></div><Link href="/ops/merchants">查看全部 →</Link></div>
          <div className="ops-merchant-list">
            {merchants.slice(0, 6).map(merchant => (
              <Link className="ops-merchant-row" href={`/ops/merchants/${merchant.id}`} key={merchant.id}>
                <div className="ops-merchant-avatar">{merchant.name.slice(0, 1).toUpperCase()}</div>
                <div><strong>{merchant.name}</strong><span>{merchant.email}</span></div>
                <span className={`ops-status ${merchant.status}`}><i />{merchant.status === 'active' ? '正常' : '已暂停'}</span>
                <span>{merchant.productCount} 商品</span>
                <time>{dateFormatter.format(new Date(merchant.createdAt))}</time>
              </Link>
            ))}
            {merchants.length === 0 ? <div className="ops-empty">还没有商家。</div> : null}
          </div>
        </div>
        <div className="ops-card ops-side-card">
          <div className="ops-card-head"><div><p className="eyebrow">Transactions</p><h2>交易概览</h2></div></div>
          <div className="ops-side-metric"><span>订单总数</span><strong>{summary.orderCount}</strong></div>
          <div className="ops-side-metric"><span>已付款订单</span><strong>{summary.paidOrderCount}</strong></div>
          <div className="ops-side-metric"><span>CNY 模拟待结算</span><strong>{money.format(summary.awaitingSettlementCents / 100)}</strong></div>
          <div className="ops-side-metric"><span>CNY 模拟成交额</span><strong>{money.format(summary.grossRevenueCents / 100)}</strong></div>
        </div>
      </section>
    </main>
  );
}
