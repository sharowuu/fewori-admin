import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MerchantDetailActions } from '@/app/ops/merchants/merchant-detail-actions';
import { platformRateAction } from '@/app/actions/platform-payments';
import { Notice, MetricCard, PageHeader, StatusBadge } from '@/components/fewori-ui';
import { requireAdmin } from '@/lib/admin-auth';
import { getMerchantKycEligibility, KYC_ELIGIBILITY_LABELS } from '@/lib/kyc';
import { merchantDirectEnabled } from '@/lib/merchant-direct-config';
import { getMerchantDetail } from '@/lib/ops';
import { getProductLifecycleLabel, getProductLifecycleStatus } from '@/lib/products';
import { getMerchantRate, listPlatformAudits, platformPaymentsEnabled } from '@/lib/platform-payments';
import { getProductStatusTone } from '@/lib/ui-status';

export const dynamic = 'force-dynamic';

const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 2 });
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });

function orderStatus(status: string, fulfillment: string, confirmed: string | null) {
  if (confirmed) return '已完成';
  if (fulfillment === 'fulfilled') return '已发货';
  if (status === 'paid') return '待发货';
  if (status === 'cancelled') return '已取消';
  if (status === 'refunded') return '已退款';
  return '待付款';
}

export default async function OpsMerchantDetailPage({
  params,
  searchParams
}: {
  params: { id: string };
  searchParams?: { updated?: string; rateUpdated?: string; error?: string; tab?: string };
}) {
  await requireAdmin();
  const merchant = await getMerchantDetail(params.id);
  if (!merchant) notFound();
  const kyc = await getMerchantKycEligibility(merchant.id);
  const rate = await getMerchantRate(merchant.id);
  const rateLogs = platformPaymentsEnabled() ? await listPlatformAudits(merchant.id) : [];
  const showOrders = searchParams?.tab === 'orders';
  const kycHref = kyc.caseId ? `/ops/kyc/${encodeURIComponent(kyc.caseId)}` : '/ops/kyc';

  return (
    <>
      <div className="mui-breadcrumbs mui-breadcrumbs--spaced">
        <Link href="/ops/merchants">商家管理</Link>
        <span>/</span>
        <span>{merchant.name}</span>
      </div>
      <PageHeader
        title={merchant.name}
        actions={
          <>
            <StatusBadge tone={merchant.status === 'active' ? 'success' : 'error'}>
              {merchant.status === 'active' ? '正常' : '已暂停'}
            </StatusBadge>
            <MerchantDetailActions merchantId={merchant.id} status={merchant.status} kycHref={kycHref} />
          </>
        }
      />
      <p className="mui-muted" style={{ marginTop: 0, marginBottom: 24 }}>
        {merchant.email} · 注册于 {dateFormatter.format(new Date(merchant.createdAt))}
      </p>

      {searchParams?.updated ? (
        <Notice tone="success">
<p>商家账号状态已更新。</p>
</Notice>
      ) : null}
      {searchParams?.rateUpdated ? (
        <Notice tone="success">
<p>服务费率已更新；只影响之后新建的 USD 订单。</p>
</Notice>
      ) : null}
      {searchParams?.error ? (
        <Notice tone="error" role="alert">
<p>{searchParams.error}</p>
</Notice>
      ) : null}

      {platformPaymentsEnabled() && !merchantDirectEnabled() ? (
        <section className="mui-panel" style={{ marginBottom: 16 }}>
          <div className="mui-panel__head">
            <h2 className="mui-identity__title">USD 支付服务费配置</h2>
          </div>
          <div className="mui-panel__body mui-stack">
            <p className="mui-muted">平台代收；实际支付处理费另扣，确认收货后20个自然日结算。历史订单使用不可变费率快照。</p>
            <form action={platformRateAction} className="mui-stack">
              <input type="hidden" name="merchantId" value={merchant.id} />
              <label className="mui-field">
                <span>服务费率（%）</span>
                <input className="mui-input" name="rate" type="number" step="0.01" min="0" max="100" defaultValue={rate / 100} required />
              </label>
              <label className="mui-field">
                <span>修改原因</span>
                <input className="mui-input" name="reason" required minLength={2} maxLength={300} />
              </label>
              <button className="mui-btn mui-btn--primary" type="submit">
                保存新订单费率
              </button>
            </form>
            <details className="mui-collapse">
              <summary>费率和结算操作记录</summary>
              <div className="mui-collapse__body">
                {rateLogs.map(log => (
                  <p key={String(log.id)}>
                    {String(log.action)} · {String(log.reason)} · {String(log.before_value || '—')} → {String(log.after_value || '—')}
                  </p>
                ))}
              </div>
            </details>
          </div>
        </section>
      ) : null}

      <section className="mui-metrics" aria-label="商家统计">
        <MetricCard title="商品数" value={merchant.productCount} />
        <MetricCard title="订单数" value={merchant.orderCount} />
        <MetricCard title="CNY 模拟成交" value={money.format(merchant.grossRevenueCents / 100)} />
        <MetricCard title="CNY 模拟待结算" value={money.format(merchant.awaitingSettlementCents / 100)} />
      </section>

      <section className="mui-split">
        <div className="mui-panel mui-panel--tabs">
          <div className="mui-panel__head">
            <div className="mui-tabs" role="tablist" aria-label="商品和最近订单">
              <Link
                className={['mui-tabs__tab', showOrders ? null : 'mui-tabs__tab--active'].filter(Boolean).join(' ')}
                href={`/ops/merchants/${encodeURIComponent(merchant.id)}`}
                role="tab"
                aria-selected={!showOrders}
              >
                商品
                <span className="mui-tabs__count">{merchant.productCount}</span>
              </Link>
              <Link
                className={['mui-tabs__tab', showOrders ? 'mui-tabs__tab--active' : null].filter(Boolean).join(' ')}
                href={`/ops/merchants/${encodeURIComponent(merchant.id)}?tab=orders`}
                role="tab"
                aria-selected={showOrders}
              >
                最近订单
                <span className="mui-tabs__count">{merchant.orderCount}</span>
              </Link>
            </div>
          </div>
          {showOrders ? (
            <div className="mui-scroll-list--sm">
              {merchant.orders.length === 0 ? (
                <div className="mui-panel__body mui-muted">这个商家还没有订单。</div>
              ) : (
                <div className="mui-row-list">
                  {merchant.orders.slice(0, 6).map(order => (
                    <div className="mui-row ops-recent-orders__row" key={order.id}>
                      <div className="ops-recent-orders__main">
                        <p className="mui-identity__title ops-recent-orders__number">
                          <Link className="mui-link" href={'/order/' + order.publicToken}>
                            {order.orderNumber}
                          </Link>
                        </p>
                        <p className="mui-identity__sub">{order.productTitle}</p>
                        <p className="mui-tiny ops-recent-orders__hint">打开订单页后，管理员可补查商家直收付款状态。</p>
                      </div>
                      <span className="mui-tiny ops-recent-orders__status">{orderStatus(order.status, order.fulfillmentStatus, order.confirmedAt)}</span>
                      <span className="mui-money ops-recent-orders__amount">
                        {new Intl.NumberFormat('zh-CN', { style: 'currency', currency: order.currency }).format(order.totalCents / 100)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
          <div className="mui-scroll-list--table">
            {merchant.products.length === 0 ? (
              <div className="mui-panel__body mui-muted">这个商家还没有商品。</div>
            ) : (
              <div className="mui-row-list">
                {merchant.products.slice(0, 20).map(product => {
                  const lifecycle = getProductLifecycleStatus(product);
                  return (
                    <div className="mui-row" key={product.id}>
                      <Link className="mui-link-plain" href={`/ops/products/${encodeURIComponent(product.id)}`}>
                        <div className="mui-identity">
                          <div>
                            <p className="mui-identity__title">{product.title}</p>
                            <p className="mui-identity__sub">/p/{product.slug}</p>
                          </div>
                        </div>
                      </Link>
                      <StatusBadge className="mui-badge-inline" tone={getProductStatusTone(lifecycle)}>
                        {getProductLifecycleLabel(lifecycle)}
                      </StatusBadge>
                      <span className="mui-money">{money.format(product.priceCents / 100)}</span>
                      <span className="mui-tiny">{product.stock} 件</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          )}
        </div>

        <aside className="mui-stack mui-side-sticky--ops" style={{ position: 'sticky', top: 24, maxHeight: 'calc(100vh - 120px)', overflow: 'auto' }}>
          <div className="mui-panel">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">账号信息</h2>
            </div>
            <div className="mui-panel__body mui-stack">
              <div>
                <span className="mui-tiny">商家名称</span>
                <p className="mui-identity__title">{merchant.name}</p>
              </div>
              <div>
                <span className="mui-tiny">负责人</span>
                <p className="mui-identity__title">{merchant.ownerName}</p>
              </div>
              <div>
                <span className="mui-tiny">登录邮箱</span>
                <p className="mui-identity__title">{merchant.email}</p>
              </div>
              <div>
                <span className="mui-tiny">商家 ID</span>
                <p className="mui-identity__title">{merchant.id}</p>
              </div>
            </div>
          </div>
          <div className="mui-panel">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">支付资质与开户</h2>
            </div>
            <div className="mui-panel__body mui-stack">
              <div>
                <span className="mui-tiny">Fewori 平台审核</span>
                <p className="mui-identity__title">{KYC_ELIGIBILITY_LABELS[kyc.status]}</p>
              </div>
              <Link className="mui-link" href={kycHref}>
                查看商家档案与开户状态
              </Link>
            </div>
          </div>
        </aside>
      </section>
    </>
  );
}
