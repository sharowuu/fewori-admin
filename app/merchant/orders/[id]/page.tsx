import Link from 'next/link';
import { MerchantSidebar } from '@/app/merchant/merchant-sidebar';
import { notFound } from 'next/navigation';
import { shipOrderAction } from '@/app/actions/orders';
import { requireMerchant } from '@/lib/auth';
import { getOrderById } from '@/lib/orders';
import { getUnreadNotificationCount } from '@/lib/product-moderation';
import { PlatformOrderCard } from '@/app/platform-finance-panel';
import { getMerchantDirectOrder } from '@/lib/merchant-direct-payments';

export const dynamic = 'force-dynamic';

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  maximumFractionDigits: 2
});

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

export default async function MerchantOrderDetailPage({
  params,
  searchParams
}: {
  params: { id: string };
  searchParams?: { shipped?: string; error?: string };
}) {
  const merchant = await requireMerchant();
  const [order, notificationCount] = await Promise.all([
    getOrderById(params.id, merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId)
  ]);
  if (!order) notFound();
  const direct = await getMerchantDirectOrder(order.id, merchant.merchantId);

  const money = new Intl.NumberFormat('zh-CN',{style:'currency',currency:order.currency});
  const paid = order.status === 'paid';
  const shipped = order.fulfillmentStatus === 'fulfilled';
  const completed = Boolean(order.confirmedAt);

  return (
    <div className="app-shell">
      <MerchantSidebar
        merchantName={merchant.name}
        merchantEmail={merchant.email}
        active="orders"
        notificationCount={notificationCount}
      />

      <main className="main">
        <header className="order-detail-header">
          <div>
            <Link className="back-link" href="/merchant/orders">← 返回订单</Link>
            <p className="eyebrow">Order detail</p>
            <h1>{order.orderNumber}</h1>
            <p className="page-subtitle">创建于 {dateFormatter.format(new Date(order.createdAt))}</p>
          </div>
          <div className="order-detail-actions">
            <span className={`order-status ${completed ? 'completed' : shipped ? 'shipped' : paid ? 'paid' : ''}`}><i />{completed ? '已完成' : shipped ? '已发货' : paid ? '待发货' : order.status === 'cancelled' ? '已取消' : order.status === 'refunded' ? '已退款' : '待付款'}</span>
            <Link className="quiet-button" href={`/order/${order.publicToken}`} target="_blank">消费者视图</Link>
          </div>
        </header>

        {searchParams?.shipped ? <div className="notice-banner"><span>✓</span><p>订单已标记为已发货，消费者订单页已同步更新。</p></div> : null}
        {searchParams?.error ? <div className="order-error detail-error">{searchParams.error}</div> : null}

        {direct ? <section className="ops-card platform-finance">
          <h2>Stripe 沙箱 · 商家直收</h2>
          <p className="platform-description">{paid ? '已核验 Stripe 付款。' : '尚未核验到付款。'} 测试货款归属你的 Stripe 子账户，不进入 Morrow 结算或模拟余额；不代表银行到账。</p>
        </section> : <PlatformOrderCard orderId={order.id} merchantId={merchant.merchantId} />}
        <div className="merchant-order-grid">
          <section className="order-card detail-card">
            <div className="order-card-head">
              <div><span>订单商品</span><strong>{order.productTitle}</strong></div>
              <strong>{money.format(order.totalCents / 100)}</strong>
            </div>
            <div className="order-item">
              {order.productImageUrl ? <img src={order.productImageUrl} alt={order.productTitle} /> : <div className="checkout-product-placeholder">{order.productTitle.slice(0, 1)}</div>}
              <div><strong>{order.productTitle}</strong><span>数量 {order.quantity} · 单价 {money.format(order.unitPriceCents / 100)}</span></div>
              <b>{money.format(order.subtotalCents / 100)}</b>
            </div>
            <div className="order-summary">
              <div><span>商品小计</span><strong>{money.format(order.subtotalCents / 100)}</strong></div>
              <div><span>运费{order.shippingTemplateName ? ` · ${order.shippingTemplateName}` : ''}</span><strong>{money.format(order.shippingCents / 100)}</strong></div>
              <div><span>订单合计</span><strong>{money.format(order.totalCents / 100)}</strong></div>
            </div>
            <div className="order-info-grid">
              <div><span>收货人</span><strong>{order.customerName}</strong><p>{order.customerPhone}<br />{order.customerEmail}</p></div>
              <div><span>收货地址</span><strong>{order.shippingProvince} {order.shippingCity}</strong><p>{order.shippingAddress}<br />{order.shippingPostal || ''} {order.shippingCountry}</p></div>
            </div>
          </section>

          <section className="shipping-card">
            <p className="eyebrow">Fulfillment</p>
            <h2>{shipped ? '物流信息' : '填写发货信息'}</h2>
            {!paid ? (
              <p className="shipping-muted">订单尚未付款，暂时不能发货。</p>
            ) : shipped ? (
              <div className="shipping-summary">
                <div><span>物流公司</span><strong>{order.carrier}</strong></div>
                <div><span>物流单号</span><strong>{order.trackingNumber}</strong></div>
                <div><span>发货时间</span><strong>{order.shippedAt ? dateFormatter.format(new Date(order.shippedAt)) : '—'}</strong></div>
                {completed ? <div><span>确认收货</span><strong>{order.confirmedAt ? dateFormatter.format(new Date(order.confirmedAt)) : '—'}</strong></div> : null}
                {completed && !direct ? <div><span>预计可结算</span><strong>{order.settlementAvailableAt ? dateFormatter.format(new Date(order.settlementAvailableAt)) : '—'}</strong></div> : null}
                <Link className="quiet-button" href={`/order/${order.publicToken}`} target="_blank">查看消费者页面</Link>
              </div>
            ) : (
              <form className="shipping-form" action={shipOrderAction}>
                <input type="hidden" name="orderId" value={order.id} />
                <label className="field"><span>物流公司</span><input name="carrier" type="text" required placeholder="例如：顺丰速运" /></label>
                <label className="field"><span>物流单号</span><input name="trackingNumber" type="text" required placeholder="填写快递单号" /></label>
                <button className="primary-button" type="submit">确认发货 <span>→</span></button>
                <p>当前只记录物流公司和单号，不接自动物流轨迹。</p>
              </form>
            )}
          </section>
        </div>

        <footer className="footer"><span>Morrow · 发货切片</span><span>当前商家：{merchant.name}</span></footer>
      </main>
    </div>
  );
}
