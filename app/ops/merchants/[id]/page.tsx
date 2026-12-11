import Link from 'next/link';
import { notFound } from 'next/navigation';
import { setMerchantStatusAction } from '@/app/ops/actions';
import { requireAdmin } from '@/lib/admin-auth';
import { getMerchantDetail } from '@/lib/ops';
import { getMerchantKycEligibility, KYC_ELIGIBILITY_LABELS } from '@/lib/kyc';
import { getProductLifecycleLabel, getProductLifecycleStatus } from '@/lib/products';
import { getMerchantRate, platformPaymentsEnabled, listPlatformAudits } from '@/lib/platform-payments';
import { platformRateAction } from '@/app/actions/platform-payments';
import { merchantDirectEnabled } from '@/lib/merchant-direct-config';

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

export default async function OpsMerchantDetailPage({ params, searchParams }: { params: { id: string }; searchParams?: { updated?: string; rateUpdated?:string; error?:string } }) {
  await requireAdmin();
  const merchant = await getMerchantDetail(params.id);
  if (!merchant) notFound();
  const kyc = await getMerchantKycEligibility(merchant.id);
  const rate=await getMerchantRate(merchant.id);
  const rateLogs=platformPaymentsEnabled()?await listPlatformAudits(merchant.id):[];
  return (
    <main className="ops-page">
      <header className="ops-header detail"><div><Link className="back-link" href="/ops/merchants">← 返回卖家列表</Link><p className="eyebrow">Merchant detail</p><h1>{merchant.name}</h1><p>{merchant.email} · 注册于 {dateFormatter.format(new Date(merchant.createdAt))}</p></div><span className={`ops-status large ${merchant.status}`}><i />{merchant.status === 'active' ? '正常' : '已暂停'}</span></header>
      {searchParams?.updated ? <div className="notice-banner"><span>✓</span><p>卖家账号状态已更新。</p></div> : null}
      {searchParams?.rateUpdated?<div className="notice-banner">服务费率已更新；只影响之后新建的 USD 订单。</div>:null}
      {searchParams?.error?<div className="notice-banner error" role="alert">{searchParams.error}</div>:null}
      {platformPaymentsEnabled() && !merchantDirectEnabled() ? <section className="ops-card platform-finance"><h2>USD 支付服务费配置</h2><p className="platform-description">平台代收；实际支付处理费另扣，确认收货后20个自然日结算。历史订单使用不可变费率快照。</p><form action={platformRateAction} className="platform-config"><input type="hidden" name="merchantId" value={merchant.id}/><label>服务费率（%）<input name="rate" type="number" step="0.01" min="0" max="100" defaultValue={rate/100} required/></label><label>修改原因<input name="reason" required minLength={2} maxLength={300}/></label><button className="primary-button">保存新订单费率</button></form><details><summary>费率和结算操作记录</summary>{rateLogs.map(log=><p className="platform-description" key={String(log.id)}>{String(log.action)} · {String(log.reason)} · {String(log.before_value||'—')} → {String(log.after_value||'—')}</p>)}</details></section>:null}
      <section className="ops-detail-stats">
        <div><span>商品数</span><strong>{merchant.productCount}</strong><small>{merchant.publishedProductCount} 个已发布</small></div>
        <div><span>订单数</span><strong>{merchant.orderCount}</strong><small>{merchant.paidOrderCount} 笔已付款</small></div>
        <div><span>CNY 模拟成交</span><strong>{money.format(merchant.grossRevenueCents / 100)}</strong><small>已付款订单</small></div>
        <div><span>CNY 模拟待结算</span><strong>{money.format(merchant.awaitingSettlementCents / 100)}</strong><small>冻结期内金额</small></div>
      </section>
      <section className="ops-detail-grid">
        <div className="ops-card">
          <div className="ops-card-head"><div><p className="eyebrow">Products</p><h2>商品</h2></div><span className="ops-muted">{merchant.productCount} 个</span></div>
          <div className="ops-compact-list">
            {merchant.products.slice(0, 8).map(product => {
              const lifecycle = getProductLifecycleStatus(product);
              return (
                <Link className="ops-compact-row" href={`/ops/products/${encodeURIComponent(product.id)}`} key={product.id}>
                  <div><strong>{product.title}</strong><span>/p/{product.slug}</span></div>
                  <span className={`ops-product-status ${lifecycle}`}>{getProductLifecycleLabel(lifecycle)}</span>
                  <b>{money.format(product.priceCents / 100)}</b>
                  <small>{product.stock} 件</small>
                </Link>
              );
            })}
            {merchant.products.length === 0 ? <div className="ops-empty">这个卖家还没有商品。</div> : null}
          </div>
        </div>
        <aside className="ops-side-stack">
          <div className="ops-card">
            <div className="ops-card-head"><div><p className="eyebrow">Account</p><h2>账号信息</h2></div></div>
            <div className="ops-info-list"><div><span>商家名称</span><strong>{merchant.name}</strong></div><div><span>负责人</span><strong>{merchant.ownerName}</strong></div><div><span>登录邮箱</span><strong>{merchant.email}</strong></div><div><span>商家 ID</span><code>{merchant.id}</code></div></div>
            <form action={setMerchantStatusAction} className="ops-action-form"><input type="hidden" name="merchantId" value={merchant.id} /><input type="hidden" name="status" value={merchant.status === 'active' ? 'suspended' : 'active'} /><button className={merchant.status === 'active' ? 'danger' : 'success'} type="submit">{merchant.status === 'active' ? '暂停卖家账号' : '恢复卖家账号'}</button><p>{merchant.status === 'active' ? '暂停后，该卖家将无法再次登录商家后台。' : '恢复后，卖家可以重新登录并使用后台。'}</p></form>
          </div>
          <div className="ops-card">
            <div className="ops-card-head"><div><p className="eyebrow">Onboarding</p><h2>支付资质与开户</h2></div></div>
            <div className="ops-info-list"><div><span>Morrow 平台审核</span><strong>{KYC_ELIGIBILITY_LABELS[kyc.status]}</strong></div></div>
            <div className="stripe-connect-action"><Link className="quiet-button" href={kyc.caseId ? `/ops/kyc/${encodeURIComponent(kyc.caseId)}` : '/ops/kyc'}>查看商家档案与开户状态 →</Link></div>
          </div>
          <div className="ops-card">
            <div className="ops-card-head"><div><p className="eyebrow">Recent orders</p><h2>最近订单</h2></div></div>
            <div className="ops-compact-list">
              {merchant.orders.slice(0, 6).map(order => <Link className="ops-order-row" href={`/ops/merchants/${merchant.id}`} key={order.id}><div><strong>{order.orderNumber}</strong><span>{order.productTitle}</span></div><span>{orderStatus(order.status, order.fulfillmentStatus, order.confirmedAt)}</span><b>{new Intl.NumberFormat('zh-CN', {style:'currency',currency:order.currency}).format(order.totalCents / 100)}</b></Link>)}
              {merchant.orders.length === 0 ? <div className="ops-empty">这个卖家还没有订单。</div> : null}
            </div>
          </div>
        </aside>
      </section>
    </main>
  );
}
