import Link from 'next/link';
import { notFound } from 'next/navigation';
import { confirmOrderReceiptAction, mockPayOrderAction } from '@/app/actions/orders';
import { getOrderByToken } from '@/lib/orders';
import { getPlatformOrder } from '@/lib/platform-payments';
import { getMerchantDirectOrder, reconcileMerchantDirectPayment } from '@/lib/merchant-direct-payments';
import { logStripeSandboxError } from '@/lib/stripe-sandbox';
import { merchantDirectEnabled } from '@/lib/merchant-direct-config';
import { platformCheckoutAction, buyerPaymentRefreshAction } from '@/app/actions/platform-payments';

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

export default async function OrderConfirmationPage({
  params,
  searchParams
}: {
  params: { token: string };
  searchParams?: { paid?: string; confirmed?: string; error?: string; checkout?: string };
}) {
  let order = await getOrderByToken(params.token);
  if (!order) notFound();
  const [platform, direct] = await Promise.all([getPlatformOrder(order.id), getMerchantDirectOrder(order.id)]);
  const returned = searchParams?.checkout === 'returned';
  let verifyFailed = false;
  if (returned && direct?.session_id && order.status === 'awaiting_payment') {
    try { await reconcileMerchantDirectPayment(params.token); }
    catch (error) { verifyFailed = true; logStripeSandboxError('buyer_direct_payment_return', error); }
    order = await getOrderByToken(params.token) ?? order;
  }
  const stripeOrder = Boolean(platform || direct);
  const paymentPaused = stripeOrder && Boolean(direct) !== merchantDirectEnabled();
  const money=new Intl.NumberFormat('zh-CN',{style:'currency',currency:order.currency});
  const days=platform?20:30;

  const paid = order.status === 'paid';
  const shipped = order.fulfillmentStatus === 'fulfilled';
  const completed = Boolean(order.confirmedAt);
  const checking = stripeOrder && returned && order.status === 'awaiting_payment';
  const statusText = completed ? '已完成' : shipped ? '已发货' : paid ? '已付款' : order.status === 'cancelled' ? '已取消' : order.status === 'refunded' ? '已退款' : checking ? '待核验' : '待付款';

  return (
    <main className="order-page">
      <header className="checkout-nav">
        <span className="public-logo">MORROW<span>®</span></span>
        <div className="checkout-nav-right">
          <span>订单确认</span>
          <Link href="/orders/lookup">通过手机号查询订单</Link>
        </div>
      </header>

      <div className="order-success">
        <div className={`order-success-mark ${paid ? 'paid' : ''}`}>{completed ? '✓' : paid ? '✓' : '◷'}</div>
        <p className="eyebrow">{completed ? 'Order completed' : shipped ? 'Order shipped' : paid ? 'Payment complete' : checking ? 'Checking payment' : order.status === 'cancelled' ? 'Order closed' : 'Order created'}</p>
        <h1>{completed ? '订单已经完成' : shipped ? '订单已经发货' : paid ? '付款成功' : checking ? '正在核验付款' : order.status === 'cancelled' ? '订单已关闭' : '订单已经创建'}</h1>
        <p className="order-success-copy">{completed ? (direct ? '感谢你的购买，订单已完成。' : `感谢你的购买，订单已完成。商家结算以买家确认收货为起点，账期 ${days} 天。`) : shipped ? '商家已经发货，确认收到商品后可以完成订单。' : paid ? (direct ? 'Stripe 沙箱付款已核验，测试款记在商家子账户。' : platform ? 'Stripe 沙箱付款已核验，货款由 Morrow 代收。' : '模拟支付已完成，商品库存已经扣减。') : order.status === 'cancelled' ? '订单已关闭。如仍需购买，请从商品页重新下单。' : checking ? '尚未核验到付款结果，请不要重复付款。' : paymentPaused ? '此订单的付款方式已暂停。' : stripeOrder ? '使用 Stripe 测试收银台付款，不扣真实资金。' : '订单当前为待付款状态。'}</p>
        <div className="order-number">订单号 <strong>{order.orderNumber}</strong></div>
      </div>

      <div className="order-card">
        <div className="order-card-head">
          <div><span>下单时间</span><strong>{dateFormatter.format(new Date(order.createdAt))}</strong></div>
          <span className={`order-status ${completed ? 'completed' : shipped ? 'shipped' : paid ? 'paid' : ''}`}><i />{statusText}</span>
        </div>

        <div className="order-item">
          {order.productImageUrl ? <img src={order.productImageUrl} alt={order.productTitle} /> : <div className="checkout-product-placeholder">{order.productTitle.slice(0, 1)}</div>}
          <div><strong>{order.productTitle}</strong><span>数量 {order.quantity}</span></div>
          <b>{money.format(order.unitPriceCents / 100)}</b>
        </div>

        <div className="order-summary">
          <div><span>商品小计</span><strong>{money.format(order.subtotalCents / 100)}</strong></div>
          <div><span>运费{order.shippingTemplateName ? ` · ${order.shippingTemplateName}` : ''}</span><strong>{money.format(order.shippingCents / 100)}</strong></div>
          <div><span>{paid && stripeOrder ? '已付合计' : '应付合计'}</span><strong>{money.format(order.totalCents / 100)}</strong></div>
        </div>

        {searchParams?.error ? <div className="order-error">{searchParams.error}</div> : null}

        {shipped ? (
          <div className="public-shipping-card">
            <span className="public-shipping-icon">↗</span>
            <div><span>物流公司</span><strong>{order.carrier}</strong></div>
            <div><span>物流单号</span><strong>{order.trackingNumber}</strong></div>
            <div><span>发货时间</span><strong>{order.shippedAt ? dateFormatter.format(new Date(order.shippedAt)) : '—'}</strong></div>
          </div>
        ) : paid ? (
          <div className="mock-paid-notice"><span>✓</span><div><strong>{stripeOrder ? 'Stripe 沙箱付款成功' : '模拟支付成功'}</strong><p>订单已标记为已付款，库存已同步扣减。</p></div></div>
        ) : order.status === 'awaiting_payment' && !paymentPaused && (order.currency === 'CNY' || stripeOrder) ? (
          <div className="mock-payment-panel">
            {checking ? <div role="status">
              <h2>{verifyFailed ? '暂时无法核验付款' : '等待 Stripe 确认付款'}</h2>
              <p>{verifyFailed ? '请稍后刷新支付状态，不要重复付款。' : '请稍后刷新状态，核验完成前不要重复付款。'}</p>
            </div> : <>
              <div><span className="eyebrow">{stripeOrder ? 'Stripe sandbox' : 'Mock payment'}</span><h2>{stripeOrder ? '进入 Stripe 测试支付' : '完成模拟支付'}</h2><p>{direct ? '测试款记在该商家的 Stripe 子账户，不产生真实扣款。' : platform ? '买家支付进入 Morrow，商家账期后结算；仅测试资金。' : '这是模拟支付，不会产生真实扣款。'}</p></div>
              <form action={stripeOrder ? platformCheckoutAction : mockPayOrderAction}>
                <input type="hidden" name="token" value={order.publicToken} />
                <button className="primary-button" type="submit">{stripeOrder ? 'Stripe 沙箱支付' : '模拟支付'} {money.format(order.totalCents / 100)} <span>→</span></button>
              </form>
            </>}
          </div>
        ) : null}

        {completed ? (
          <div className="receipt-confirmed-panel">
            <span>✓</span>
            <div><strong>已确认收货</strong><p>确认时间：{order.confirmedAt ? dateFormatter.format(new Date(order.confirmedAt)) : '—'}{!direct && order.settlementAvailableAt ? <><br />预计可结算时间：{dateFormatter.format(new Date(order.settlementAvailableAt))}</> : null}</p></div>
          </div>
        ) : shipped ? (
          <div className="receipt-panel">
            <div><span className="eyebrow">Confirm receipt</span><h2>已经收到商品？</h2><p>{direct ? '确认后订单标记为已完成，不触发平台结算。' : `确认后订单标记为已完成，从确认时间开始计算 ${days} 个自然日结算账期；不代表当天银行到账。`}</p></div>
            <form action={confirmOrderReceiptAction}>
              <input type="hidden" name="token" value={order.publicToken} />
              <button className="primary-button" type="submit">确认收货 <span>→</span></button>
            </form>
          </div>
        ) : null}

        {stripeOrder ? <form action={buyerPaymentRefreshAction}><input type="hidden" name="token" value={order.publicToken} />
          {searchParams?.checkout === 'returned' ? <input type="hidden" name="returned" value="1" /> : null}
          <button className="quiet-button">刷新支付核验状态</button></form> : null}
        <div className="order-info-grid">
          <div>
            <span>收货人</span>
            <strong>{order.customerName}</strong>
            <p>{order.customerPhone}<br />{order.customerEmail}</p>
          </div>
          <div>
            <span>收货地址</span>
            <strong>{order.shippingProvince} {order.shippingCity}</strong>
            <p>{order.shippingAddress}<br />{order.shippingPostal || ''} {order.shippingCountry}</p>
          </div>
        </div>
      </div>

      <footer className="order-footer">Morrow · 本地订单原型</footer>
    </main>
  );
}
