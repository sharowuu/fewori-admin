import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  adminDecideAfterSaleAction,
  adminReconcileDirectPaymentAction,
  adminRefreshDirectRefundAction,
  cancelOrderAction,
  confirmOrderReceiptAction,
  mockPayOrderAction
} from '@/app/actions/orders';
import { getCurrentAdmin } from '@/lib/admin-auth';
import { getOrderByToken } from '@/lib/orders';
import { getProductById } from '@/lib/products';
import { getPlatformOrder } from '@/lib/platform-payments';
import { getMerchantDirectOrder, reconcileMerchantDirectPayment } from '@/lib/merchant-direct-payments';
import {
  afterSaleStatusLabel,
  DIRECT_AUTO_CONFIRM_DAYS,
  getOpenAfterSale,
  listAfterSalesForOrder,
  maybeAutoConfirmDirectOrder
} from '@/lib/merchant-direct-after-sales';
import { logStripeSandboxError } from '@/lib/stripe-sandbox';
import { merchantDirectEnabled } from '@/lib/merchant-direct-config';
import { platformCheckoutAction, buyerPaymentRefreshAction } from '@/app/actions/platform-payments';
import { matchCarrierTracking } from '@/lib/carrier-tracking';
import { Notice, FeworiUi, ButtonLink } from '@/components/fewori-ui';
import { CopyTrackingButton } from './copy-tracking';

export const dynamic = 'force-dynamic';

const dateTimeFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

const shortDateFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric'
});

function formatShortDate(iso: string | null | undefined) {
  if (!iso) return null;
  try {
    return shortDateFormatter.format(new Date(iso));
  } catch {
    return null;
  }
}

export default async function OrderConfirmationPage({
  params,
  searchParams
}: {
  params: { token: string };
  searchParams?: {
    paid?: string;
    confirmed?: string;
    cancelled?: string;
    error?: string;
    checkout?: string;
    reconciled?: string;
    note?: string;
    aftersale?: string;
  };
}) {
  await maybeAutoConfirmDirectOrder(params.token);
  let order = await getOrderByToken(params.token);
  if (!order) notFound();
  const [platform, direct, admin, product] = await Promise.all([
    getPlatformOrder(order.id),
    getMerchantDirectOrder(order.id),
    getCurrentAdmin(),
    getProductById(order.productId)
  ]);
  const afterSales = direct ? await listAfterSalesForOrder(order.id) : [];
  const openAfterSale = direct ? await getOpenAfterSale(order.id) : null;
  const returned = searchParams?.checkout === 'returned';
  const checkoutCancelled = searchParams?.checkout === 'cancelled';
  let verifyFailed = false;
  if (returned && direct?.session_id && order.status === 'awaiting_payment') {
    try { await reconcileMerchantDirectPayment(params.token); }
    catch (error) { verifyFailed = true; logStripeSandboxError('buyer_direct_payment_return', error); }
    order = await getOrderByToken(params.token) ?? order;
  }
  const stripeOrder = Boolean(platform || direct);
  const paymentPaused = stripeOrder && Boolean(direct) !== merchantDirectEnabled();
  const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: order.currency });
  const days = platform ? 20 : 30;

  const paid = order.status === 'paid';
  const shipped = order.fulfillmentStatus === 'fulfilled';
  const completed = Boolean(order.confirmedAt);
  const cancelled = order.status === 'cancelled';
  const refunded = order.status === 'refunded';
  const refundedCents = direct ? Number(direct.refunded_cents || 0) : 0;
  const amountCents = direct ? Number(direct.amount_cents) : order.totalCents;
  const remainingRefundableCents = Math.max(0, amountCents - refundedCents);
  const fullyRefunded = refunded || (refundedCents > 0 && refundedCents >= amountCents);
  const checking = stripeOrder && returned && order.status === 'awaiting_payment';
  const awaitingReview = Boolean(
    direct
    && order.status === 'awaiting_payment'
    && String(direct.inventory_state) === 'reserved'
    && !direct.session_id
    && Number(direct.expires_at) - Math.floor(Date.now() / 1000) < 1800
  );
  const isTestPayment = stripeOrder;
  const buyAgainHref = product?.slug ? `/p/${encodeURIComponent(product.slug)}` : null;
  const canRequestAfterSale = Boolean(
    direct
    && order.status === 'paid'
    && !openAfterSale
    && remainingRefundableCents > 0
  );
  const afterSaleHref = canRequestAfterSale
    ? `/order/${encodeURIComponent(order.publicToken)}/return`
    : null;
  const carrierMatch = matchCarrierTracking(order.carrier, order.trackingNumber);

  // Status card — one skeleton, content swaps by state (Shopify OSP style)
  let statusTitle: string;
  let statusDate: string | null;
  let statusDescription: string;
  let showTracking = false;

  if (cancelled) {
    statusTitle = '已取消';
    statusDate = formatShortDate(order.updatedAt) || formatShortDate(order.createdAt);
    statusDescription = '订单已取消。';
  } else if (fullyRefunded) {
    statusTitle = '已退款';
    statusDate = formatShortDate(order.updatedAt);
    statusDescription = '退款已处理完成。';
  } else if (completed) {
    statusTitle = '已完成';
    statusDate = formatShortDate(order.confirmedAt);
    statusDescription = '你已确认收货。';
  } else if (shipped) {
    statusTitle = '运输中';
    statusDate = formatShortDate(order.shippedAt) || formatShortDate(order.updatedAt);
    statusDescription = '这票货正在运输中。';
    showTracking = true;
  } else if (paid) {
    statusTitle = '已确认';
    statusDate = formatShortDate(order.paidAt) || formatShortDate(order.createdAt);
    statusDescription = '我们已收到你的订单。';
  } else if (checking) {
    statusTitle = verifyFailed ? '暂时无法确认付款' : '正在确认付款';
    statusDate = formatShortDate(order.updatedAt);
    statusDescription = verifyFailed
      ? '请稍后刷新支付状态，不要重复付款。'
      : '请不要重复付款。';
  } else if (awaitingReview) {
    statusTitle = '待核对';
    statusDate = formatShortDate(order.updatedAt);
    statusDescription = '原收银台状态待核对，请勿重复下单。';
  } else if (checkoutCancelled) {
    statusTitle = '付款未完成';
    statusDate = formatShortDate(order.createdAt);
    statusDescription = '你可以继续支付当前订单，无需重新下单。';
  } else {
    statusTitle = '待付款';
    statusDate = formatShortDate(order.createdAt);
    statusDescription = paymentPaused
      ? '此订单的付款方式已暂停。'
      : stripeOrder
        ? '请完成付款以锁定库存。'
        : '订单当前为待付款状态。';
  }

  const displayTotalCents = fullyRefunded
    ? 0
    : Math.max(0, order.totalCents - refundedCents);

  return (
    <FeworiUi as="div">
      <main className="mui-public-page mui-order-page">
        <header className="mui-public-top">
          <span className="mui-public-logo">FEWORI<span>®</span></span>
          <div className="mui-public-top__actions">
            <span className="mui-tiny">订单状态</span>
            <Link className="mui-link" href="/orders/lookup">通过手机号或邮箱查询订单</Link>
          </div>
        </header>

        <div className="mui-order-shell">
        {/* Top: order number + date + actions (Shopify: Buy again / Request return) */}
        <section className="mui-order-header">
          <div className="mui-order-header__meta">
            <h1 className="mui-order-header__title">
              订单 {order.orderNumber}
              {isTestPayment ? <span className="mui-order-test-tag">测试</span> : null}
            </h1>
            <p className="mui-muted mui-order-header__date">
              {formatShortDate(order.createdAt) || dateTimeFormatter.format(new Date(order.createdAt))}
            </p>
          </div>
          <div className="mui-order-header__actions">
            {afterSaleHref ? (
              <ButtonLink href={afterSaleHref} variant="secondary">
                申请退货
              </ButtonLink>
            ) : null}
            {buyAgainHref ? (
              <ButtonLink href={buyAgainHref} variant="secondary">
                再次购买
              </ButtonLink>
            ) : null}
          </div>
        </section>

        {searchParams?.error ? <Notice tone="error"><p>{searchParams.error}</p></Notice> : null}
        {searchParams?.cancelled ? <Notice tone="success"><p>未付款订单已取消。</p></Notice> : null}
        {searchParams?.reconciled && searchParams.note ? <Notice tone="info"><p>{searchParams.note}</p></Notice> : null}
        {searchParams?.aftersale ? <Notice tone="success"><p>售后申请已提交，等待商家处理。</p></Notice> : null}

        <div className="mui-order-layout">
          <div className="mui-order-layout__main mui-stack">
            {/* Single status card */}
            <section className="mui-panel mui-order-status-card" aria-label="订单状态">
              <div className="mui-panel__body mui-stack">
                <div className="mui-order-status-card__head">
                  <h2 className="mui-order-status-card__title">{statusTitle}</h2>
                  {statusDate ? <p className="mui-muted">{statusDate}</p> : null}
                </div>
                <p className="mui-order-status-card__desc">{statusDescription}</p>

                {showTracking ? (
                  <div className="mui-order-status-card__tracking mui-stack">
                    <div>
                      <span className="mui-tiny">物流公司</span>
                      <p className="mui-identity__title">{order.carrier || '—'}</p>
                    </div>
                    <div>
                      <span className="mui-tiny">物流单号</span>
                      <div className="mui-order-tracking-row">
                        {carrierMatch && order.trackingNumber ? (
                          <p className="mui-identity__title">
                            <a
                              className="mui-link"
                              href={carrierMatch.url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {order.trackingNumber}
                            </a>
                          </p>
                        ) : (
                          <p className="mui-identity__title">{order.trackingNumber || '—'}</p>
                        )}
                        {order.trackingNumber ? (
                          <CopyTrackingButton trackingNumber={order.trackingNumber} />
                        ) : null}
                      </div>
                      {carrierMatch ? (
                        <p className="mui-tiny" style={{ marginTop: 4 }}>
                          <a
                            className="mui-link"
                            href={carrierMatch.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            到{carrierMatch.label}网站查询
                          </a>
                        </p>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            </section>

            {/* After-sale results stay on this page */}
            {direct && (order.status === 'paid' || order.status === 'refunded') && afterSales.length > 0 ? (
              <section className="mui-panel mui-order-secondary" aria-label="售后进度">
                <div className="mui-panel__head">
                  <h2 className="mui-identity__title">售后</h2>
                </div>
                <div className="mui-panel__body mui-stack">
                  {afterSales.map(item => (
                    <Notice
                      key={item.id}
                      tone={item.status === 'rejected' ? 'error' : item.status === 'approved_waiting_stripe' ? 'warning' : 'info'}
                    >
                      <p>
                        <strong>
                          {afterSaleStatusLabel(
                            item,
                            order.status,
                            refundedCents,
                            amountCents
                          )}
                        </strong>
                        {' · '}{item.kind === 'return' ? '退货' : '退款'}
                        <br />原因：{item.reason}
                        {item.status === 'rejected' && item.decisionReason ? (
                          <><br />拒绝原因：{item.decisionReason}</>
                        ) : null}
                      </p>
                    </Notice>
                  ))}
                  {shipped && !completed && !fullyRefunded ? (
                    <p className="mui-tiny">
                      若买家未确认收货，发货 {DIRECT_AUTO_CONFIRM_DAYS} 天后打开本页会自动确认。
                    </p>
                  ) : null}
                </div>
              </section>
            ) : null}

            {/* Confirm receipt — secondary */}
            {completed ? (
              <p className="mui-tiny mui-order-secondary-note">
                确认收货时间：{order.confirmedAt ? dateTimeFormatter.format(new Date(order.confirmedAt)) : '—'}
              </p>
            ) : shipped && !fullyRefunded && !cancelled ? (
              <section className="mui-panel mui-order-secondary">
                <div className="mui-panel__body mui-stack">
                  <div>
                    <h2 className="mui-identity__title">已经收到商品？</h2>
                    <p className="mui-muted">
                      {direct
                        ? '确认后订单标记为已完成。'
                        : `确认后订单标记为已完成，从确认时间开始计算 ${days} 个自然日结算账期；不代表当天银行到账。`}
                    </p>
                  </div>
                  <form action={confirmOrderReceiptAction}>
                    <input type="hidden" name="token" value={order.publicToken} />
                    <button className="mui-btn mui-btn--secondary" type="submit">确认收货</button>
                  </form>
                </div>
              </section>
            ) : null}

            {/* Contact + shipping details */}
            <section className="mui-panel" aria-label="订单详情">
              <div className="mui-panel__head">
                <h2 className="mui-identity__title">详情</h2>
              </div>
              <div className="mui-panel__body mui-order-details">
                <div>
                  <span className="mui-tiny">联系方式</span>
                  <p className="mui-identity__title">{order.customerPhone || '—'}</p>
                  {order.customerEmail ? <p className="mui-muted">{order.customerEmail}</p> : null}
                </div>
                <div>
                  <span className="mui-tiny">收货地址</span>
                  <p className="mui-identity__title">{order.customerName}</p>
                  <p className="mui-muted">
                    {order.shippingAddress}
                    <br />
                    {order.shippingProvince} {order.shippingCity}
                    {order.shippingPostal ? ` ${order.shippingPostal}` : ''}
                    <br />
                    {order.shippingCountry}
                  </p>
                </div>
              </div>
            </section>

            {/* Admin tools — de-emphasized */}
            {admin ? (
              <section className="mui-panel mui-order-admin">
                <div className="mui-panel__head">
                  <h2 className="mui-identity__title">平台核对</h2>
                  <span className="mui-tiny">仅管理员可见</span>
                </div>
                <div className="mui-panel__body mui-stack">
                  {openAfterSale && openAfterSale.status === 'requested' ? (
                    <div className="mui-stack">
                      <p className="mui-muted">可代为同意或拒绝当前售后申请。</p>
                      <form action={adminDecideAfterSaleAction}>
                        <input type="hidden" name="requestId" value={openAfterSale.id} />
                        <input type="hidden" name="orderId" value={order.id} />
                        <input type="hidden" name="token" value={order.publicToken} />
                        <input type="hidden" name="approve" value="1" />
                        <button className="mui-btn mui-btn--primary" type="submit">平台代为同意</button>
                      </form>
                      <form className="mui-stack" action={adminDecideAfterSaleAction}>
                        <input type="hidden" name="requestId" value={openAfterSale.id} />
                        <input type="hidden" name="orderId" value={order.id} />
                        <input type="hidden" name="token" value={order.publicToken} />
                        <input type="hidden" name="approve" value="0" />
                        <label className="mui-field">
                          <span>拒绝原因</span>
                          <input className="mui-input" name="reason" required placeholder="请填写拒绝原因" />
                        </label>
                        <button className="mui-btn mui-btn--secondary" type="submit">平台代为拒绝</button>
                      </form>
                    </div>
                  ) : null}

                  {(order.status === 'paid' || order.status === 'refunded') && direct ? (
                    <form action={adminRefreshDirectRefundAction}>
                      <input type="hidden" name="orderId" value={order.id} />
                      <input type="hidden" name="token" value={order.publicToken} />
                      <button className="mui-btn mui-btn--secondary" type="submit">刷新退款状态（读回 Stripe）</button>
                      <p className="mui-tiny">只读取本订单已绑定的付款，不接受浏览器传入的 Stripe 标识。</p>
                    </form>
                  ) : null}

                  {direct && order.status === 'awaiting_payment' ? (
                    <form action={adminReconcileDirectPaymentAction}>
                      <input type="hidden" name="orderId" value={order.id} />
                      <input type="hidden" name="token" value={order.publicToken} />
                      <input type="hidden" name="mode" value={awaitingReview || !direct.session_id ? 'review_stuck' : 'reconcile'} />
                      <button className="mui-btn mui-btn--secondary" type="submit">
                        {awaitingReview || !direct.session_id ? '平台核对卡住的收银台' : '平台补查付款状态'}
                      </button>
                      <p className="mui-tiny">
                        {awaitingReview || !direct.session_id
                          ? '向 Stripe 按本订单标识查找 Checkout Session；未确认前不改状态、不释放库存。'
                          : '仅读取订单已绑定的 Stripe Session，不会接受浏览器传入的支付标识。'}
                      </p>
                    </form>
                  ) : null}
                </div>
              </section>
            ) : null}
          </div>

          {/* Order summary — right on desktop, below on mobile */}
          <aside className="mui-order-layout__aside mui-stack">
            <section className="mui-panel">
              <div className="mui-panel__head">
                <h2 className="mui-identity__title">订单摘要</h2>
              </div>
              <div className="mui-panel__body mui-stack">
                <div className="mui-order-line">
                  {order.productImageUrl
                    ? <img className="mui-order-line__thumb" src={order.productImageUrl} alt={order.productTitle} />
                    : <div className="mui-order-line__thumb mui-order-line__thumb--empty">{order.productTitle.slice(0, 1)}</div>}
                  <div>
                    <p className="mui-identity__title">{order.productTitle}</p>
                    <p className="mui-tiny">数量 {order.quantity}</p>
                  </div>
                  <strong className="mui-money">{money.format(order.unitPriceCents / 100)}</strong>
                </div>

                <div className="mui-order-totals">
                  <div>
                    <span className="mui-tiny">商品小计</span>
                    <strong className="mui-money">{money.format(order.subtotalCents / 100)}</strong>
                  </div>
                  <div>
                    <span className="mui-tiny">运费{order.shippingTemplateName ? ` · ${order.shippingTemplateName}` : ''}</span>
                    <strong className="mui-money">{money.format(order.shippingCents / 100)}</strong>
                  </div>
                  {refundedCents > 0 ? (
                    <div>
                      <span className="mui-tiny">已退款</span>
                      <strong className="mui-money">−{money.format(refundedCents / 100)}</strong>
                    </div>
                  ) : null}
                  <div>
                    <span className="mui-tiny">
                      {fullyRefunded
                        ? '合计'
                        : paid && stripeOrder
                          ? '已付合计'
                          : paid
                            ? '合计'
                            : '应付合计'}
                    </span>
                    <strong className="mui-money">{money.format(displayTotalCents / 100)}</strong>
                  </div>
                </div>
              </div>
            </section>
          </aside>
        </div>

        {/* Unpaid: pay + cancel, inside this skeleton */}
        {checkoutCancelled && order.status === 'awaiting_payment' ? (
          <Notice tone="warning"><p><strong>付款未完成</strong> · 你可以继续支付原来的订单，不会新建订单。</p></Notice>
        ) : null}
        {awaitingReview ? (
          <Notice tone="warning"><p><strong>原收银台状态待核对</strong> · 在核实完成前，请勿重复下单；库存暂不释放。</p></Notice>
        ) : null}

        {order.status === 'awaiting_payment' && !paymentPaused && (order.currency === 'CNY' || stripeOrder) ? (
          <section className="mui-panel mui-order-payment" aria-label="付款">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">
                {checking
                  ? (verifyFailed ? '暂时无法确认付款' : '等待付款确认')
                  : awaitingReview
                    ? '原收银台状态待核对'
                    : stripeOrder
                      ? (checkoutCancelled ? '继续完成付款' : '完成付款')
                      : '完成模拟支付'}
              </h2>
            </div>
            <div className="mui-panel__body mui-order-payment__body">
              {checking ? (
                <p className="mui-muted">
                  {verifyFailed ? '请稍后刷新支付状态，不要重复付款。' : '请稍后刷新状态，确认完成前不要重复付款。'}
                </p>
              ) : awaitingReview ? (
                <p className="mui-muted">请等待核实后再处理。不要重复付款或重新下单。</p>
              ) : (
                <p className="mui-muted">
                  {stripeOrder
                    ? '使用测试收银台付款，不会产生真实扣款。'
                    : '这是模拟支付，不会产生真实扣款。'}
                </p>
              )}
              <div className="mui-order-payment__actions">
                {!checking && !awaitingReview ? (
                  <form action={stripeOrder ? platformCheckoutAction : mockPayOrderAction}>
                    <input type="hidden" name="token" value={order.publicToken} />
                    <button className="mui-btn mui-btn--primary" type="submit">
                      {stripeOrder
                        ? (checkoutCancelled ? '继续支付' : '去付款')
                        : '模拟支付'}{' '}
                      {money.format(order.totalCents / 100)}
                    </button>
                  </form>
                ) : null}
                {!checking && !awaitingReview && (direct || order.currency === 'CNY') ? (
                  <form action={cancelOrderAction}>
                    <input type="hidden" name="token" value={order.publicToken} />
                    <button className="mui-btn mui-btn--secondary" type="submit">取消未付款订单</button>
                  </form>
                ) : null}
                {checking || awaitingReview ? (
                  <form action={buyerPaymentRefreshAction}>
                    <input type="hidden" name="token" value={order.publicToken} />
                    {returned ? <input type="hidden" name="returned" value="1" /> : null}
                    <button className="mui-btn mui-btn--secondary" type="submit">刷新支付核验状态</button>
                  </form>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}
        </div>
      </main>
    </FeworiUi>
  );
}
