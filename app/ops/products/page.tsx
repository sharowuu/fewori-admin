import Link from 'next/link';
import { EmptyState, MetricCard, PageHeader, StatusBadge, DataTableRow, EphemeralToast } from '@/components/morrow-ui';
import { MerchantFilterSelect } from './merchant-filter-select';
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
import { getProductStatusTone } from '@/lib/ui-status';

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
  { value: 'rejected', label: '已驳回' },
  { value: 'published', label: '已发布' },
  { value: 'offline', label: '已下架' },
  { value: 'blocked', label: '平台封禁' },
  { value: 'not_submitted', label: '草稿 / 未提交' }
] as const;

type Filter = (typeof filters)[number]['value'];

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

  // 与支付资质审核页一致：tab 计数统计管理员可见的全部商品，不随商家筛选或搜索变化。
  const tabCounts: Record<Filter, number> = {
    all: counts.total,
    pending: counts.pending,
    rejected: counts.rejected,
    published: counts.published,
    offline: counts.offline,
    blocked: counts.blocked,
    not_submitted: counts.notSubmitted
  };

  const buildHref = (nextStatus: Filter) => {
    const params = new URLSearchParams();
    if (nextStatus !== 'all') params.set('status', nextStatus);
    if (q) params.set('q', q);
    if (merchantId) params.set('merchantId', merchantId);
    const query = params.toString();
    return query ? `/ops/products?${query}` : '/ops/products';
  };

  return (
    <>
      <PageHeader title="商品审核" />

      {notice ? <EphemeralToast message={notice} tone="success" /> : null}
      {error ? <EphemeralToast message={error} tone="error" /> : null}

      <section className="mui-metrics" aria-label="商品审核统计">
        <MetricCard title="待审核" value={counts.pending} />
        <MetricCard title="已驳回" value={counts.rejected} />
        <MetricCard title="平台封禁" value={counts.blocked} />
        <MetricCard title="当前结果" value={products.length} />
      </section>

      <section className="mui-panel mui-panel--tabs">
        <div className="mui-panel__head">
          <div className="mui-tabs mui-tabs-scroll" role="tablist" aria-label="商品状态筛选">
            {filters.map(filter => (
              <Link
                key={filter.value}
                className={['mui-tabs__tab', filter.value === status ? 'mui-tabs__tab--active' : null].filter(Boolean).join(' ')}
                href={buildHref(filter.value)}
                role="tab"
                aria-selected={filter.value === status}
              >
                {filter.label}
                <span className="mui-tabs__count">{tabCounts[filter.value]}</span>
              </Link>
            ))}
          </div>
        </div>
        <div className="mui-panel__body">
          <form className="moderation-filter-form ops-products-filter" action="/ops/products">
            {status !== 'all' ? <input type="hidden" name="status" value={status} /> : null}
            <div className="ops-products-filter__merchant">
              <MerchantFilterSelect
                defaultValue={merchantId}
                options={[{ value: '', label: '全部商家' }, ...merchants.map(merchant => ({ value: merchant.id, label: merchant.name }))]}
              />
            </div>
            <input className="mui-input ops-products-filter__search" name="q" type="search" defaultValue={q} placeholder="商品名称、slug、商家或邮箱" />
            <button type="submit" className="mui-btn mui-btn--secondary">筛选</button>
          </form>
        </div>
        {products.length === 0 ? (
          <EmptyState title="没有符合当前条件的商品。" />
        ) : (
          <div className="mui-data-table-wrap">
            <table className="mui-data-table">
              <thead>
                <tr>
                  <th>商品</th>
                  <th>商家</th>
                  <th>状态</th>
                  <th className="mui-money">售价</th>
                  <th>库存</th>
                  <th>提交 / 更新</th>
                  <th>审核记录</th>
                </tr>
              </thead>
              <tbody>
                {products.map(product => {
                  const lifecycle = getProductLifecycleStatus(product);
                  const timestamp = product.submittedAt || product.updatedAt;
                  return (
                    <DataTableRow key={product.id} href={`/ops/products/${encodeURIComponent(product.id)}`}>
                      <td>
                        <Link className="mui-link-plain" href={`/ops/products/${encodeURIComponent(product.id)}`}>
                          <div className="mui-identity">
                            <div className="mui-identity__media">
                              {product.imageUrl ? <img src={product.imageUrl} alt="" /> : product.title.slice(0, 1).toUpperCase()}
                            </div>
                            <div>
                              <p className="mui-identity__title">{product.title}</p>
                              <p className="mui-identity__sub">/p/{product.slug}</p>
                            </div>
                          </div>
                        </Link>
                      </td>
                      <td>
                        <p className="mui-identity__title">{product.merchantName}</p>
                        <p className="mui-identity__sub">{product.merchantEmail || '—'}</p>
                      </td>
                      <td>
                        <StatusBadge tone={getProductStatusTone(lifecycle)}>
                          {getProductLifecycleLabel(lifecycle)}
                        </StatusBadge>
                      </td>
                      <td className="mui-money">{money.format(product.priceCents / 100)}</td>
                      <td>{product.stock}</td>
                      <td className="mui-tiny">{dateFormatter.format(new Date(timestamp))}</td>
                      <td className="mui-tiny">{product.reviewCount} 次 · 驳回 {product.rejectionCount}</td>
                    </DataTableRow>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
