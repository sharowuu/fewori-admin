import Link from 'next/link';
import { MerchantSidebar } from '@/app/merchant/merchant-sidebar';
import {
  deleteProductAction,
  submitProductReviewAction,
  takeProductOfflineAction,
  withdrawProductReviewAction
} from '@/app/actions/products';
import { ConfirmSubmitButton } from '@/app/confirm-submit-button';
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
  type Product,
  type ProductLifecycleStatus
} from '@/lib/products';
import { getUnreadNotificationCount } from '@/lib/product-moderation';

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

const productFilters = [
  { value: 'all', label: '全部' },
  { value: 'draft', label: '草稿' },
  { value: 'pending_review', label: '待审核' },
  { value: 'rejected', label: '审核驳回' },
  { value: 'published', label: '已发布' },
  { value: 'offline', label: '已下架' },
  { value: 'blocked', label: '平台封禁' }
] as const;

type ProductFilter = (typeof productFilters)[number]['value'];

function matchesFilter(product: Product, filter: ProductFilter) {
  if (filter === 'all') return true;
  return getProductLifecycleStatus(product) === filter;
}

function lifecycleDescription(status: ProductLifecycleStatus) {
  if (status === 'pending_review') return '管理员审核中，暂不可编辑';
  if (status === 'rejected') return '请根据驳回原因修改后重新提交';
  if (status === 'offline') return '商品当前不对外展示，可修改后重新送审';
  if (status === 'blocked') return '平台已限制该商品，商家不能自行恢复';
  return null;
}

export default async function ProductsPage({
  searchParams
}: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const merchant = await requireMerchant();
  // 先同步支付资质状态，再读取商品，确保资质过期时列表不会短暂显示为已发布。
  const kyc = await getMerchantKycEligibility(merchant.merchantId);
  const [products, counts, notificationCount] = await Promise.all([
    listProducts(merchant.merchantId),
    getProductCounts(merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId)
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
    <div className="app-shell">
      <MerchantSidebar
        merchantName={merchant.name}
        merchantEmail={merchant.email}
        active="products"
        productCount={counts.total}
        notificationCount={notificationCount}
      />

      <main className="main">
        <header className="page-header">
          <div>
            <p className="eyebrow">Product library</p>
            <h1>商品</h1>
            <p className="page-subtitle">商品发布前必须同时通过平台人工审核和商家支付资质审核。未通过支付资质前，仍可保存和编辑商品草稿。</p>
          </div>
          {canCreateProduct ? (
            <Link className="primary-button" href="/merchant/products/new">
              <span>＋</span> 新建商品
            </Link>
          ) : null}
        </header>

        {error ? <div className="notice-banner error"><span>!</span><p>{decodeURIComponent(error)}</p></div> : null}
        {warning ? <div className="notice-banner warning"><span>!</span><p>{decodeURIComponent(warning)}</p></div> : null}
        {notice ? <div className="notice-banner"><span>✓</span><p>{notice}</p></div> : null}
        {!kyc.approved ? (
          <div className="notice-banner warning">
            <span>!</span>
            <p>
              <strong>支付资质{KYC_ELIGIBILITY_LABELS[kyc.status]}：</strong>{kycMessage}{' '}
              <Link href="/merchant/settings/stripe/kyc">去完成支付资质 →</Link>
            </p>
          </div>
        ) : null}

        <section className="stats" aria-label="商品统计">
          <div className="stat"><span>全部商品</span><strong>{counts.total}</strong><small>当前商家全部商品</small></div>
          <div className="stat"><span>等待审核</span><strong>{counts.pending}</strong><small>平台管理员待处理</small></div>
          <div className="stat"><span>已发布</span><strong>{counts.published}</strong><small>买家可正常访问</small></div>
          <div className="stat"><span>审核驳回</span><strong>{counts.rejected}</strong><small>修改后可重新提交</small></div>
        </section>

        <section className="product-panel">
          <div className="panel-head">
            <nav className="tabs" aria-label="商品状态筛选">
              {productFilters.map(filter => {
                const count = products.filter(product => matchesFilter(product, filter.value)).length;
                const active = filter.value === activeFilter;
                return (
                  <Link
                    className={`tab${active ? ' active' : ''}`}
                    href={filter.value === 'all' ? '/merchant/products' : `/merchant/products?status=${filter.value}`}
                    key={filter.value}
                    aria-current={active ? 'page' : undefined}
                  >
                    {filter.label} <b>{count}</b>
                  </Link>
                );
              })}
            </nav>
          </div>

          {visibleProducts.length === 0 ? (
            <div className="empty-state product-filter-empty">
              <div className="empty-art"><span /><span /><i>✦</i></div>
              <p className="eyebrow">{products.length === 0 ? 'Your first product' : 'No matching products'}</p>
              <h2>{products.length === 0 ? '还没有商品' : '这个状态下没有商品'}</h2>
              <p>{products.length === 0 ? '创建商品并提交审核，通过后即可生成公开商品页。' : canCreateProduct ? '可以切换其他状态筛选，或继续创建新商品。' : '可以切换其他状态筛选查看现有商品。'}</p>
              {canCreateProduct ? (
                <Link className="primary-button" href="/merchant/products/new">
                  {products.length === 0 ? '创建第一个商品' : '新建商品'} <span>→</span>
                </Link>
              ) : null}
            </div>
          ) : (
            <>
              <div className="table-head product-table-head review-product-table-head" aria-hidden="true">
                <span>商品</span><span>状态</span><span>价格</span><span>库存</span><span>更新</span><span>操作</span>
              </div>
              <div className="product-list">
                {visibleProducts.map(product => {
                  const lifecycle = getProductLifecycleStatus(product);
                  const description = lifecycleDescription(lifecycle);
                  const reason = lifecycle === 'blocked' ? product.blockedReason : lifecycle === 'rejected' ? product.rejectionReason : '';
                  return (
                    <article className="product-row review-product-row" key={product.id}>
                      <div className="product-identity">
                        {product.imageUrl ? (
                          <img className="product-cover" src={product.imageUrl} alt={product.title} />
                        ) : (
                          <div className="product-placeholder">{product.title.slice(0, 1).toUpperCase()}</div>
                        )}
                        <div className="product-copy">
                          <strong>{product.title}</strong>
                          <span>/p/{product.slug}</span>
                          {reason ? <small className={`product-review-reason ${lifecycle}`}>{reason}</small> : null}
                        </div>
                      </div>
                      <div className="product-status-cell">
                        <span className={`status ${lifecycle}`}>
                          <i /> {getProductLifecycleLabel(lifecycle)}
                        </span>
                        {description ? (
                          <span
                            className="product-status-info"
                            tabIndex={0}
                            aria-label={`状态说明：${description}`}
                          >
                            <span aria-hidden="true">i</span>
                            <span className="product-status-tooltip" role="tooltip">{description}</span>
                          </span>
                        ) : null}
                      </div>
                      <span className="price">{money.format(product.priceCents / 100)}</span>
                      <span className={product.stock < 10 ? 'stock low' : 'stock'}>
                        {product.stock}<small>{product.stock < 10 ? '库存偏低' : '件'}</small>
                      </span>
                      <time dateTime={product.updatedAt}>{dateFormatter.format(new Date(product.updatedAt))}</time>
                      <div className="row-actions review-row-actions">
                        <Link className="row-action" href={`/merchant/products/${encodeURIComponent(product.id)}/edit`}>
                          {lifecycle === 'published' ? '库存' : lifecycle === 'pending_review' ? '查看' : lifecycle === 'blocked' ? '查看原因' : '编辑'}
                        </Link>

                        {lifecycle === 'published' ? (
                          <>
                            <Link className="row-action" href={`/p/${encodeURIComponent(product.slug)}`} target="_blank">商品页</Link>
                            <form action={takeProductOfflineAction}>
                              <input type="hidden" name="id" value={product.id} />
                              <ConfirmSubmitButton
                                className="row-action danger"
                                title="下架这个商品？"
                                description="下架后买家将无法继续访问商品页。再次发布前必须修改并重新提交平台审核。"
                                warning="历史订单和买家已购买的商品信息不会受到影响。"
                                confirmLabel="确认下架"
                                danger
                              >
                                下架
                              </ConfirmSubmitButton>
                            </form>
                          </>
                        ) : null}

                        {lifecycle === 'pending_review' ? (
                          <form action={withdrawProductReviewAction}>
                            <input type="hidden" name="id" value={product.id} />
                            <button className="row-action" type="submit">撤回审核</button>
                          </form>
                        ) : null}

                        {lifecycle === 'draft' || lifecycle === 'rejected' || lifecycle === 'offline' ? (
                          <>
                            {kyc.approved ? (
                              <form action={submitProductReviewAction}>
                                <input type="hidden" name="id" value={product.id} />
                                <button className="row-action publish" type="submit">
                                  {lifecycle === 'rejected' ? '重新送审' : '提交审核'}
                                </button>
                              </form>
                            ) : (
                              <Link className="row-action publish" href="/merchant/settings/stripe/kyc">
                                完成支付资质
                              </Link>
                            )}
                            <form action={deleteProductAction}>
                              <input type="hidden" name="id" value={product.id} />
                              <ConfirmSubmitButton
                                className="row-action danger"
                                title={`删除「${product.title}」？`}
                                description="删除后商品资料和审核记录将无法恢复。已有订单或曾经发布过的商品不能删除。"
                                confirmLabel="确认删除"
                                danger
                              >
                                删除
                              </ConfirmSubmitButton>
                            </form>
                          </>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </section>

      </main>
    </div>
  );
}
