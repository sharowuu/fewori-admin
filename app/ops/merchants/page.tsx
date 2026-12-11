import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-auth';
import { listMerchantSummaries } from '@/lib/ops';

export const dynamic = 'force-dynamic';
const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 2 });
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });

export default async function OpsMerchantsPage({ searchParams }: { searchParams?: { q?: string } }) {
  await requireAdmin();
  const query = searchParams?.q || '';
  const merchants = await listMerchantSummaries(query);
  return (
    <main className="ops-page">
      <header className="ops-header"><div><p className="eyebrow">Merchant registry</p><h1>卖家管理</h1><p>查看卖家基本信息、商品和交易摘要。</p></div><Link className="quiet-button back-navigation-button" href="/ops">返回概览</Link></header>
      <section className="ops-card">
        <div className="ops-toolbar">
          <form className="ops-search" action="/ops/merchants"><input name="q" type="search" defaultValue={query} placeholder="搜索卖家名称或邮箱" /><button type="submit">搜索</button></form>
        </div>
        <div className="ops-table-head" aria-hidden="true"><span>卖家</span><span>状态</span><span>商品</span><span>订单</span><span>CNY 模拟成交额</span><span>注册时间</span><span /></div>
        <div className="ops-table">
          {merchants.map(merchant => (
            <Link className="ops-table-row" href={`/ops/merchants/${merchant.id}`} key={merchant.id}>
              <div className="ops-merchant-cell"><div className="ops-merchant-avatar small">{merchant.name.slice(0, 1).toUpperCase()}</div><div><strong>{merchant.name}</strong><span>{merchant.email}</span></div></div>
              <span className={`ops-status ${merchant.status}`}><i />{merchant.status === 'active' ? '正常' : '已暂停'}</span>
              <span className="ops-number">{merchant.productCount}<small>{merchant.publishedProductCount} 已发布</small></span>
              <span className="ops-number">{merchant.orderCount}<small>{merchant.paidOrderCount} 已付款</small></span>
              <strong className="ops-amount">{money.format(merchant.grossRevenueCents / 100)}</strong>
              <time>{dateFormatter.format(new Date(merchant.createdAt))}</time>
              <span className="ops-chevron">→</span>
            </Link>
          ))}
          {merchants.length === 0 ? <div className="ops-empty">没有找到匹配的卖家。</div> : null}
        </div>
      </section>
    </main>
  );
}
