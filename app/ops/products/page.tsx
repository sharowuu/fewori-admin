import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-auth';
import { listMerchantSummaries } from '@/lib/ops';
import {
  getModerationCounts,
  listAdminProducts
} from '@/lib/product-moderation';
import {
  getProductLifecycleLabel,
  getProductLifecycleStatus,
  type ProductLifecycleStatus
} from '@/lib/products';

export const dynamic = 'force-dynamic';

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  maximumFractionDigits: 2
});

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

const filters = [
  { value: 'all', label: '全部' },
  { value: 'pending', label: '待审核' },
  { value: 'rejected', label: '审核驳回' },
  { value: 'published', label: '已发布' },
  { value: 'offline', label: '已下架' },
  { value: 'blocked', label: '平台封禁' },
  { value: 'not_submitted', label: '草稿 / 未提交' }
] as const;

type Filter = (typeof filters)[number]['value'];

function lifecycleClass(status: ProductLifecycleStatus) {
  return status;
}

export default async function OpsProductsPage({
  searchParams
}: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  await requireAdmin();
  const q = typeof searchParams?.q === 'string' ? searchParams.q : '';
  const merchantId = typeof searchParams?.merchantId === 'string' ? searchParams.merchantId : '';
  const requestedStatus = typeof searchParams?.status === 'string' ? searchParams.status : 'all';
  const status = filters.find(filter => filter.value === requestedStatus)?.value ?? 'all';
  const [products, counts, merchants] = await Promise.all([
    listAdminProducts({ q, merchantId, status }),
    getModerationCounts(),
    listMerchantSummaries()
  ]);
  const notice = typeof searchParams?.approved === 'string'
    ? '商品审核已通过并自动发布。'
    : typeof searchParams?.rejected === 'string'
      ? '商品审核已驳回，商家会收到通知。'
      : typeof searchParams?.blocked === 'string'
        ? '商品已封禁，商家不能自行恢复。'
        : typeof searchParams?.restored === 'string'
          ? '商品限制已解除，已恢复为“已下架”。'
          : '';
  const error = typeof searchParams?.error === 'string' ? decodeURIComponent(searchParams.error) : '';

  const buildHref = (nextStatus: Filter) => {
    const params = new URLSearchParams();
    if (nextStatus !== 'all') params.set('status', nextStatus);
    if (q) params.set('q', q);
    if (merchantId) params.set('merchantId', merchantId);
    const query = params.toString();
    return query ? `/ops/products?${query}` : '/ops/products';
  };

  return (
    <main className="ops-page">
      <header className="ops-header">
        <div>
          <p className="eyebrow">Product moderation</p>
          <h1>商品审核</h1>
          <p>商品发布前必须同时通过平台人工审核和商家支付资质审核。支付资质无效时，管理员仍可驳回，但不能通过并发布。</p>
        </div>
        <Link className="quiet-button back-navigation-button" href="/ops">返回概览</Link>
      </header>

      {notice ? <div className="notice-banner"><span>✓</span><p>{notice}</p></div> : null}
      {error ? <div className="notice-banner error"><span>!</span><p>{error}</p></div> : null}

      <section className="ops-stats moderation-stats" aria-label="商品审核统计">
        <Link href="/ops/products?status=pending"><span>待审核</span><strong>{counts.pending}</strong><small>需要管理员处理</small></Link>
        <Link href="/ops/products?status=rejected"><span>已驳回</span><strong>{counts.rejected}</strong><small>等待商家修改后重提</small></Link>
        <Link href="/ops/products?status=blocked"><span>平台封禁</span><strong>{counts.blocked}</strong><small>商家不能自行恢复</small></Link>
        <Link href="/ops/products"><span>当前结果</span><strong>{products.length}</strong><small>按当前筛选条件</small></Link>
      </section>

      <section className="ops-card moderation-card">
        <div className="moderation-toolbar">
          <nav className="moderation-tabs" aria-label="商品状态筛选">
            {filters.map(filter => (
              <Link className={filter.value === status ? 'active' : ''} href={buildHref(filter.value)} key={filter.value}>
                {filter.label}
              </Link>
            ))}
          </nav>
          <form className="moderation-filter-form" action="/ops/products">
            {status !== 'all' ? <input type="hidden" name="status" value={status} /> : null}
            <label>
              <span>商家</span>
              <select name="merchantId" defaultValue={merchantId}>
                <option value="">全部商家</option>
                {merchants.map(merchant => <option value={merchant.id} key={merchant.id}>{merchant.name}</option>)}
              </select>
            </label>
            <label className="moderation-search">
              <span>搜索</span>
              <input name="q" type="search" defaultValue={q} placeholder="商品名称、slug、商家或邮箱" />
            </label>
            <button type="submit">筛选</button>
          </form>
        </div>

        <div className="ops-review-table-head" aria-hidden="true">
          <span>商品</span>
          <span>商家</span>
          <span>状态</span>
          <span>售价</span>
          <span>库存</span>
          <span>提交 / 更新时间</span>
          <span>审核记录</span>
          <span />
        </div>

        <div className="ops-review-table">
          {products.map(product => {
            const lifecycle = getProductLifecycleStatus(product);
            const timestamp = product.submittedAt || product.updatedAt;
            return (
              <Link className="ops-review-row" href={`/ops/products/${encodeURIComponent(product.id)}`} key={product.id}>
                <div className="ops-review-product">
                  {product.imageUrl
                    ? <img src={product.imageUrl} alt="" />
                    : <span>{product.title.slice(0, 1).toUpperCase()}</span>}
                  <div><strong>{product.title}</strong><small>/p/{product.slug}</small></div>
                </div>
                <div className="ops-review-merchant"><strong>{product.merchantName}</strong><span>{product.merchantEmail || '—'}</span></div>
                <span className={`status ${lifecycleClass(lifecycle)}`}><i />{getProductLifecycleLabel(lifecycle)}</span>
                <span className="ops-review-amount">{money.format(product.priceCents / 100)}</span>
                <span className="ops-review-stock">{product.stock} 件</span>
                <time dateTime={timestamp}>{dateFormatter.format(new Date(timestamp))}</time>
                <span className="ops-review-count"><b>{product.reviewCount}</b> 次 · 驳回 {product.rejectionCount} 次</span>
                <span className="ops-chevron">→</span>
              </Link>
            );
          })}
          {products.length === 0 ? (
            <div className="ops-empty">没有符合当前条件的商品。</div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
