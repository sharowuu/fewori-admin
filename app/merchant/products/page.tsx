import Link from 'next/link';
import { Package, Plus } from 'lucide-react';
import { MerchantShell } from '@/app/merchant/merchant-shell';
import { ProductRowActions } from '@/app/merchant/products/product-row-actions';
import { Notice,
  ButtonLink,
  DataTableRow,
  EmptyState,
  MetricCard,
  PageHeader,
  StatusBadge
} from '@/components/morrow-ui';
import { requireMerchant } from '@/lib/auth';
import {
  getMerchantKycEligibility,
  getProductKycGateMessage,
  KYC_ELIGIBILITY_LABELS
} from '@/lib/kyc';
import {
  getProductCounts,
  getProductLifecycleLabel,
  getProductLifecycleStatus,
  listProducts,
  type Product
} from '@/lib/products';
import { getUnreadNotificationCount } from '@/lib/product-moderation';
import { getProductStatusTone } from '@/lib/ui-status';
import { listPlatformPricesByMerchant, platformPaymentsEnabled } from '@/lib/platform-payments';

export const dynamic = 'force-dynamic';

function formatProductPrice(cents: number, currency: 'CNY' | 'USD') {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2
  }).format(cents / 100);
}

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

const productFilters = [
  { value: 'all', label: '全部' },
  { value: 'draft', label: '草稿' },
  { value: 'pending_review', label: '待审核' },
  { value: 'rejected', label: '已驳回' },
  { value: 'published', label: '已发布' },
  { value: 'offline', label: '已下架' },
  { value: 'blocked', label: '平台封禁' }
] as const;

type ProductFilter = (typeof productFilters)[number]['value'];

function matchesFilter(product: Product, filter: ProductFilter) {
  if (filter === 'all') return true;
  return getProductLifecycleStatus(product) === filter;
}

export default async function ProductsPage({
  searchParams
}: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const merchant = await requireMerchant();
  // 先同步支付资质状态，再读取商品，确保资质过期时列表不会短暂显示为已发布。
  const kyc = await getMerchantKycEligibility(merchant.merchantId);
  const sandboxUsd = platformPaymentsEnabled();
  const [products, counts, notificationCount, usdPrices] = await Promise.all([
    listProducts(merchant.merchantId),
    getProductCounts(merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId),
    listPlatformPricesByMerchant(merchant.merchantId)
  ]);
  const kycMessage = getProductKycGateMessage(kyc);
  const requestedFilter = typeof searchParams?.status === 'string' ? searchParams.status : 'all';
  const activeFilter = productFilters.find(filter => filter.value === requestedFilter)?.value ?? 'all';
  const visibleProducts = products.filter(product => matchesFilter(product, activeFilter));
  const canCreateProduct = activeFilter === 'all' || activeFilter === 'draft';

  const error = typeof searchParams?.error === 'string' ? searchParams.error : '';
  const warning = typeof searchParams?.warning === 'string' ? searchParams.warning : '';
  const notice = typeof searchParams?.deleted === 'string'
    ? '商品已删除。'
    : typeof searchParams?.withdrawn === 'string'
      ? '审核已撤回，商品已回到可编辑状态。'
      : typeof searchParams?.submitted === 'string'
        ? '商品已提交平台审核，审核通过后会自动发布。'
        : typeof searchParams?.offline === 'string'
          ? '商品已下架，可以在编辑后重新提交审核。'
          : typeof searchParams?.created === 'string'
            ? '商品已保存为草稿。'
            : typeof searchParams?.updated === 'string'
              ? '商品信息已保存。'
              : '';

  return (
    <MerchantShell
      merchantName={merchant.name}
      merchantEmail={merchant.email}
      active="products"
      productCount={counts.total}
      notificationCount={notificationCount}
    >
      <PageHeader
        title="商品"
        actions={
          canCreateProduct ? (
            <ButtonLink href="/merchant/products/new" variant="primary" icon={Plus}>
              新建商品
            </ButtonLink>
          ) : null
        }
      />

      {error ? <Notice tone="error"><p>{decodeURIComponent(error)}</p></Notice> : null}
      {warning ? <Notice tone="warning"><p>{decodeURIComponent(warning)}</p></Notice> : null}
      {notice ? <Notice tone="success"><p>{notice}</p></Notice> : null}
      {!kyc.approved ? (
        <Notice tone="warning">
<p>
            <strong>支付资质{KYC_ELIGIBILITY_LABELS[kyc.status]}：</strong>{kycMessage}{' '}
            <Link className="mui-link" href="/merchant/settings/stripe/kyc">去完成支付资质</Link>
          </p>
</Notice>
      ) : null}

      <section className="mui-metrics" aria-label="商品统计">
        <MetricCard title="全部商品" value={counts.total} />
        <MetricCard title="待审核" value={counts.pending} />
        <MetricCard title="已发布" value={counts.published} />
        <MetricCard title="已驳回" value={counts.rejected} />
      </section>

      <section className="mui-panel mui-panel--tabs">
        <div className="mui-panel__head">
          <div className="mui-tabs mui-tabs-scroll" role="tablist" aria-label="商品状态筛选">
            {productFilters.map(filter => {
              const count = products.filter(product => matchesFilter(product, filter.value)).length;
              const active = filter.value === activeFilter;
              return (
                <Link
                  key={filter.value}
                  className={['mui-tabs__tab', active ? 'mui-tabs__tab--active' : null].filter(Boolean).join(' ')}
                  href={filter.value === 'all' ? '/merchant/products' : `/merchant/products?status=${filter.value}`}
                  role="tab"
                  aria-selected={active}
                  aria-current={active ? 'page' : undefined}
                >
                  {filter.label}
                  <span className="mui-tabs__count">{count}</span>
                </Link>
              );
            })}
          </div>
        </div>

        {visibleProducts.length === 0 ? (
          <EmptyState
            icon={Package}
            title={products.length === 0 ? '还没有商品' : '这个状态下没有商品'}
            description={
              products.length === 0
                ? '创建商品并提交审核，通过后即可生成公开商品页。'
                : canCreateProduct
                  ? '可以切换其他状态筛选，或继续创建新商品。'
                  : '可以切换其他状态筛选查看现有商品。'
            }
            action={
              canCreateProduct ? (
                <ButtonLink href="/merchant/products/new" variant="primary" icon={Plus}>
                  {products.length === 0 ? '创建第一个商品' : '新建商品'}
                </ButtonLink>
              ) : null
            }
          />
        ) : (
          <div className="mui-data-table-wrap">
            <table className="mui-data-table">
              <thead>
                <tr>
                  <th>商品</th>
                  <th>状态</th>
                  <th className="mui-money">价格</th>
                  <th>库存</th>
                  <th>更新</th>
                  <th className="mui-col-actions">操作</th>
                </tr>
              </thead>
              <tbody>
                {visibleProducts.map(product => {
                  const lifecycle = getProductLifecycleStatus(product);
                  const reason = lifecycle === 'blocked' ? product.blockedReason : lifecycle === 'rejected' ? product.rejectionReason : '';
                  const usd = usdPrices.get(product.id);
                  const priceLabel = sandboxUsd
                    ? (usd ? formatProductPrice(usd.usdCents, 'USD') : '未设 USD')
                    : formatProductPrice(product.priceCents, 'CNY');
                  return (
                    <DataTableRow key={product.id} href={`/merchant/products/${encodeURIComponent(product.id)}/edit`}>
                      <td>
                        <div className="mui-identity">
                          <div className="mui-identity__media">
                            {product.imageUrl ? (
                              <img src={product.imageUrl} alt={product.title} />
                            ) : (
                              product.title.slice(0, 1).toUpperCase()
                            )}
                          </div>
                          <div>
                            <p className="mui-identity__title">{product.title}</p>
                            <p className="mui-identity__sub">/p/{product.slug}</p>
                            {reason ? <p className="mui-tiny">{reason}</p> : null}
                          </div>
                        </div>
                      </td>
                      <td>
                        <StatusBadge tone={getProductStatusTone(lifecycle)}>
                          {getProductLifecycleLabel(lifecycle)}
                        </StatusBadge>
                      </td>
                      <td className="mui-money">{priceLabel}</td>
                      <td>{product.stock}</td>
                      <td>
                        <time className="mui-tiny" dateTime={product.updatedAt}>
                          {dateFormatter.format(new Date(product.updatedAt))}
                        </time>
                      </td>
                      <td className="mui-col-actions" data-row-ignore-click>
                        <ProductRowActions
                          productId={product.id}
                          productTitle={product.title}
                          productSlug={product.slug}
                          lifecycle={lifecycle}
                          kycApproved={kyc.approved}
                        />
                      </td>
                    </DataTableRow>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </MerchantShell>
  );
}
