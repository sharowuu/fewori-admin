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
import { Notice, MorrowUi, StatusBadge } from '@/components/morrow-ui';
import { CopyTrackingButton } from './copy-tracking';
import { RefundRequestModal } from './refund-request-modal';

export const dynamic = 'force-dynamic';

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

type ProgressStepId = 'placed' | 'paid' | 'shipped' | 'completed';

function statusTone(completed: boolean, shipped: boolean, paid: boolean, status: string) {
  if (completed) return 'success' as const;
  if (shipped) return 'highlight' as const;
  if (paid) return 'success' as const;
  if (status === 'cancelled' || status === 'refunded') return 'error' as const;
  return 'warning' as const;
}

function progressSteps(args: {
  paid: boolean;
  shipped: boolean;
  completed: boolean;
  cancelled: boolean;
  refunded: boolean;
}): { id: ProgressStepId; label: string; done: boolean; current: boolean }[] {
  const { paid, shipped, completed, cancelled, refunded } = args;
  const terminal = cancelled || refunded;
  const currentId: ProgressStepId = completed
    ? 'completed'
    : shipped
      ? 'shipped'
      : paid
        ? 'paid'
        : 'placed';

  const defs: { id: ProgressStepId; label: string; reached: boolean }[] = [
    { id: 'placed', label: '已下单', reached: true },
    { id: 'paid', label: '已付款', reached: paid || shipped || completed },
    { id: 'shipped', label: '已发货', reached: shipped || completed },
    { id: 'completed', label: '已完成', reached: completed }
  ];

  return defs.map(step => ({
    id: step.id,
    label: step.label,
    done: step.reached && !terminal,
    current: !terminal && step.id === currentId
  }));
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
  const [platform, direct, admin] = await Promise.all([
    getPlatformOrder(order.id),
    getMerchantDirectOrder(order.id),
    getCurrentAdmin()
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
  const checking = stripeOrder && returned && order.status === 'awaiting_payment';
  const awaitingReview = Boolean(
    direct
    && order.status === 'awaiting_payment'
    && String(direct.inventory_state) === 'reserved'
    && !direct.session_id
    && Number(direct.expires_at) - Math.floor(Date.now() / 1000) < 1800
  );
  const justPaid = paid && (searchParams?.paid === '1' || returned);
  const isTestPayment = stripeOrder;
  const statusText = completed
    ? '已完成'
    : shipped
      ? '已发货'
      : paid
        ? '已付款'
        : cancelled
          ? '已取消'
          : refunded
            ? '已退款'
            : checking
              ? '待核验'
              : awaitingReview
                ? '待核对'
                : '待付款';

  const steps = progressSteps({ paid, shipped, completed, cancelled, refunded });
  const carrierMatch = matchCarrierTracking(order.carrier, order.trackingNumber);

  let title: string;
  let subtitle: string | null;
  if (justPaid) {
    title = '谢谢，你的订单已确认';
    subtitle = null;
  } else if (completed) {
    title = '订单已完成';
    subtitle = '感谢你的购买。';
  } else if (shipped) {
    title = '商家已发货';
    subtitle = '确认收到商品后可以完成订单。';
  } else if (paid) {
    title = '已付款，等待发货';
    subtitle = '商家正在准备你的订单。';
  } else if (cancelled) {
    title = '订单已关闭';
    subtitle = '如仍需购买，请从商品页重新下单。';
  } else if (refunded) {
    title = '订单已退款';
    subtitle = '退款已处理完成。';
  } else if (checking) {
    title = '正在确认付款';
    subtitle = '请不要重复付款。';
  } else if (checkoutCancelled) {
    title = '付款未完成';
    subtitle = '你可以继续支付当前订单，无需重新下单。';
  } else {
    title = '订单已创建';
    subtitle = paymentPaused
      ? '此订单的付款方式已暂停。'
      : stripeOrder
        ? '请完成付款以锁定库存。'
        : '订单当前为待付款状态。';
  }

  return (
    <MorrowUi as="div">
      <main className="mui-public-page mui-order-page">
        <header className="mui-public-top">
          <span className="mui-public-logo">MORROW<span>®</span></span>
          <div className="mui-public-top__actions">
            <span className="mui-tiny">订单状态</span>
            <Link className="mui-link" href="/orders/lookup">通过手机号或邮箱查询订单</Link>
          </div>
        </header>

        <section className="mui-order-hero">
          <div className="mui-order-hero__title-row">
            <h1 className="mui-public-product__title">{title}</h1>
            {isTestPayment ? <span className="mui-order-test-tag">测试</span> : null}
          </div>
          {subtitle ? <p className="mui-muted">{subtitle}</p> : null}
          <p className="mui-tiny">订单号 <strong>{order.orderNumber}</strong></p>
        </section>

        {searchParams?.error ? <Notice tone="error"><p>{searchParams.error}</p></Notice> : null}
        {searchParams?.cancelled ? <Notice tone="success"><p>未付款订单已取消。</p></Notice> : null}
        {searchParams?.reconciled && searchParams.note ? <Notice tone="info"><p>{searchParams.note}</p></Notice> : null}

        <div className="mui-order-layout">
          <div className="mui-order-layout__main mui-stack">
            {/* Progress */}
            <section className="mui-panel">
              <div className="mui-panel__head">
                <h2 className="mui-identity__title">订单进度</h2>
                <StatusBadge tone={statusTone(completed, shipped, paid, order.status)}>{statusText}</StatusBadge>
              </div>
              <div className="mui-panel__body">
                {cancelled || refunded ? (
                  <Notice tone="error">
                    <p><strong>{cancelled ? '已取消' : '已退款'}</strong> · 这是订单的结束状态。</p>
                  </Notice>
                ) : (
                  <ol className="mui-order-progress" aria-label="订单进度">
                    {steps.map((step, index) => (
                      <li
                        key={step.id}
                        className={[
                          'mui-order-progress__item',
                          step.done ? 'mui-order-progress__item--done' : null,
                          step.current ? 'mui-order-progress__item--current' : null
                        ].filter(Boolean).join(' ')}
                      >
                        {index > 0 ? <span className="mui-order-progress__connector" aria-hidden="true" /> : null}
                        <span className="mui-order-progress__dot" aria-hidden="true">
                          {step.done && !step.current ? '✓' : index + 1}
                        </span>
                        <span className="mui-order-progress__label">{step.label}</span>
                      </li>
                    ))}
                  </ol>
                )}
                <p className="mui-tiny" style={{ marginTop: 12 }}>
                  下单时间 {dateFormatter.format(new Date(order.createdAt))}
                </p>
              </div>
            </section>

            {/* Logistics — primary after progress */}
            {(paid || shipped || completed) && !cancelled ? (
              <section className="mui-panel">
                <div className="mui-panel__head">
                  <h2 className="mui-identity__title">物流</h2>
                </div>
                <div className="mui-panel__body mui-stack">
                  {shipped ? (
                    <>
                      <div>
                        <span className="mui-tiny">物流公司</span>
                        <p className="mui-identity__title">{order.carrier || '—'}</p>
                      </div>
                      <div>
                        <span className="mui-tiny">物流单号</span>
                        <div className="mui-order-tracking-row">
                          <p className="mui-identity__title">{order.trackingNumber || '—'}</p>
                          {order.trackingNumber ? (
                            <CopyTrackingButton trackingNumber={order.trackingNumber} />
                          ) : null}
                        </div>
                      </div>
                      <div>
                        <span className="mui-tiny">发货时间</span>
                        <p className="mui-identity__title">
                          {order.shippedAt ? dateFormatter.format(new Date(order.shippedAt)) : '—'}
                        </p>
                      </div>
                      {carrierMatch ? (
                        <p>
                          <a
                            className="mui-link"
                            href={carrierMatch.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            到{carrierMatch.label}网站查看
                          </a>
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p className="mui-muted">商家尚未发货</p>
                  )}
                </div>
              </section>
            ) : null}

            {/* Confirm receipt — keep existing rules */}
            {completed ? (
              <Notice tone="success">
                <p>
                  <strong>已确认收货</strong>
                  {' · '}确认时间：{order.confirmedAt ? dateFormatter.format(new Date(order.confirmedAt)) : '—'}
                </p>
              </Notice>
            ) : shipped ? (
              <section className="mui-panel">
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
                    <button className="mui-btn mui-btn--primary" type="submit">确认收货</button>
                  </form>
                </div>
              </section>
            ) : null}

            {/* After-sales — secondary, below logistics */}
            {direct && (order.status === 'paid' || order.status === 'refunded') ? (
              <section className="mui-panel mui-order-secondary">
                <div className="mui-panel__head">
                  <h2 className="mui-identity__title">售后</h2>
                </div>
                <div className="mui-panel__body mui-stack">
                  {searchParams?.aftersale ? <Notice tone="success"><p>售后申请已更新。</p></Notice> : null}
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
                            Number(direct.refunded_cents || 0),
                            Number(direct.amount_cents)
                          )}
                        </strong>
                        {' · '}{item.kind === 'return' ? '退货' : '退款'} {(item.amountCents / 100).toFixed(2)} USD
                        <br />原因：{item.reason}
                        {item.status === 'rejected' && item.decisionReason ? (
                          <><br />拒绝原因：{item.decisionReason}</>
                        ) : null}
                      </p>
                    </Notice>
                  ))}
                  {Number(direct.refunded_cents || 0) > 0 && order.status !== 'refunded' ? (
                    <Notice tone="info">
                      <p>已登记退款 {(Number(direct.refunded_cents) / 100).toFixed(2)} USD（累计），尚未全额退款。</p>
                    </Notice>
                  ) : null}

                  {order.status === 'paid' && !openAfterSale && order.fulfillmentStatus !== 'fulfilled' ? (
                    <RefundRequestModal
                      orderId={order.id}
                      token={order.publicToken}
                      kind="refund"
                      maxAmountDollars={Math.max(0, Number(direct.amount_cents) - Number(direct.refunded_cents || 0)) / 100}
                      defaultAmountDollars={(Math.max(0, Number(direct.amount_cents) - Number(direct.refunded_cents || 0)) / 100).toFixed(2)}
                    />
                  ) : null}

                  {order.status === 'paid' && !openAfterSale && order.fulfillmentStatus === 'fulfilled' ? (
                    <RefundRequestModal
                      orderId={order.id}
                      token={order.publicToken}
                      kind="return"
                      maxAmountDollars={Math.max(0, Number(direct.amount_cents) - Number(direct.refunded_cents || 0)) / 100}
                    />
                  ) : null}

                  {shipped && !completed ? (
                    <p className="mui-tiny">
                      若买家未确认收货，发货 {DIRECT_AUTO_CONFIRM_DAYS} 天后打开本页会自动确认。
                    </p>
                  ) : null}
                </div>
              </section>
            ) : null}

            {/* Admin tools — keep, but secondary so they don't overshadow buyer view */}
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

          {/* Sidebar: product, amounts, shipping address — Shopify-like */}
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
                  <div><span className="mui-tiny">商品小计</span><strong className="mui-money">{money.format(order.subtotalCents / 100)}</strong></div>
                  <div>
                    <span className="mui-tiny">运费{order.shippingTemplateName ? ` · ${order.shippingTemplateName}` : ''}</span>
                    <strong className="mui-money">{money.format(order.shippingCents / 100)}</strong>
                  </div>
                  <div>
                    <span className="mui-tiny">{paid && stripeOrder ? '已付合计' : '应付合计'}</span>
                    <strong className="mui-money">{money.format(order.totalCents / 100)}</strong>
                  </div>
                </div>
              </div>
            </section>

            <section className="mui-panel">
              <div className="mui-panel__head">
                <h2 className="mui-identity__title">收货信息</h2>
              </div>
              <div className="mui-panel__body mui-stack">
                <div>
                  <span className="mui-tiny">收货人</span>
                  <p className="mui-identity__title">{order.customerName}</p>
                  <p className="mui-muted">{order.customerPhone}<br />{order.customerEmail}</p>
                </div>
                <div>
                  <span className="mui-tiny">收货地址</span>
                  <p className="mui-identity__title">{order.shippingProvince} {order.shippingCity}</p>
                  <p className="mui-muted">{order.shippingAddress}<br />{order.shippingPostal || ''} {order.shippingCountry}</p>
                </div>
              </div>
            </section>
          </aside>
        </div>

        {/* Round6 #8: payment actions at page bottom, after shipping address */}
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
              {stripeOrder ? <span className="mui-order-test-tag">测试</span> : null}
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
                {!checking && !awaitingReview && direct ? (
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
      </main>
    </MorrowUi>
  );
}
