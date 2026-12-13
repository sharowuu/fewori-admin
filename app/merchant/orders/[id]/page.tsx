import Link from 'next/link';
import { MerchantShell } from '@/app/merchant/merchant-shell';
import { notFound } from 'next/navigation';
import {
  merchantDecideAfterSaleAction,
  merchantReconcileDirectPaymentAction,
  merchantRefreshDirectRefundAction,
  shipOrderAction,
  updateShippingAction
} from '@/app/actions/orders';
import { Notice, ButtonLink, PageHeader, StatusBadge } from '@/components/morrow-ui';
import { requireMerchant } from '@/lib/auth';
import { getOrderById } from '@/lib/orders';
import { getUnreadNotificationCount } from '@/lib/product-moderation';
import { PlatformOrderCard } from '@/app/platform-finance-panel';
import { getMerchantDirectOrder } from '@/lib/merchant-direct-payments';
import {
  afterSaleStatusLabel,
  getOpenAfterSale,
  listAfterSalesForOrder,
  listShippingEdits,
  maybeAutoConfirmDirectOrder
} from '@/lib/merchant-direct-after-sales';

export const dynamic = 'force-dynamic';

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
  searchParams?: { shipped?: string; error?: string; reconciled?: string; note?: string; aftersale?: string };
}) {
  const merchant = await requireMerchant();
  const [initialOrder, notificationCount] = await Promise.all([
    getOrderById(params.id, merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId)
  ]);
  if (!initialOrder) notFound();
  if (initialOrder.publicToken) await maybeAutoConfirmDirectOrder(initialOrder.publicToken);
  const order = (await getOrderById(params.id, merchant.merchantId)) || initialOrder;
  const direct = await getMerchantDirectOrder(order.id, merchant.merchantId);
  const afterSales = direct ? await listAfterSalesForOrder(order.id) : [];
  const openAfterSale = direct ? await getOpenAfterSale(order.id) : null;
  const shippingEdits = direct ? await listShippingEdits(order.id) : [];

  const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: order.currency });
  const paid = order.status === 'paid';
  const shipped = order.fulfillmentStatus === 'fulfilled';
  const completed = Boolean(order.confirmedAt);
  const statusLabel = completed ? '已完成' : shipped ? '已发货' : paid ? '待发货' : order.status === 'cancelled' ? '已取消' : order.status === 'refunded' ? '已退款' : '待付款';
  const statusTone = completed || paid ? 'success' as const : shipped ? 'highlight' as const : order.status === 'cancelled' || order.status === 'refunded' ? 'error' as const : 'warning' as const;

  return (
    <MerchantShell
      merchantName={merchant.name}
      merchantEmail={merchant.email}
      active="orders"
      notificationCount={notificationCount}
    >
      <div className="mui-breadcrumbs" style={{ marginBottom: 12 }}>
        <Link href="/merchant/orders">订单</Link>
        <span>/</span>
        <span>{order.orderNumber}</span>
      </div>
      <PageHeader
        title={order.orderNumber}
        actions={
          <>
            <StatusBadge tone={statusTone}>{statusLabel}</StatusBadge>
            <ButtonLink href={`/order/${order.publicToken}`} variant="secondary">
              消费者视图
            </ButtonLink>
          </>
        }
      />
      <p className="mui-muted" style={{ marginTop: 0, marginBottom: 16 }}>
        创建于 {dateFormatter.format(new Date(order.createdAt))}
      </p>

      {searchParams?.shipped ? (
        <Notice tone="success"><p>订单已标记为已发货，消费者订单页已同步更新。</p></Notice>
      ) : null}
      {searchParams?.error ? (
        <Notice tone="error"><p>{searchParams.error}</p></Notice>
      ) : null}
      {searchParams?.reconciled && searchParams.note ? (
        <Notice tone="info"><p>{searchParams.note}</p></Notice>
      ) : null}
      {searchParams?.aftersale ? (
        <Notice tone="success"><p>售后处理已更新。</p></Notice>
      ) : null}

      {direct ? (
        <section className="mui-panel" style={{ marginBottom: 24 }}>
          <div className="mui-panel__head"><h2 className="mui-identity__title">Stripe 沙箱 · 商家直收</h2></div>
          <div className="mui-panel__body mui-stack">
            <p className="mui-muted">{paid || order.status === 'refunded' ? '已核验 Stripe 付款。' : '尚未核验到付款。'} 测试货款归属你的 Stripe 子账户，不进入 Morrow 结算或模拟余额。</p>
            <p className="mui-tiny">
              实付 {(Number(direct.amount_cents) / 100).toFixed(2)} USD
              · 手续费 {direct.processing_fee_cents == null ? '待核对' : `${(Number(direct.processing_fee_cents) / 100).toFixed(2)} USD`}
              · 已退 {(Number(direct.refunded_cents || 0) / 100).toFixed(2)} USD
              · 净额 {direct.net_cents == null ? '待核对' : `${(Number(direct.net_cents) / 100).toFixed(2)} USD`}
            </p>
            {!paid && order.status === 'awaiting_payment' ? (
              <form action={merchantReconcileDirectPaymentAction}>
                <input type="hidden" name="orderId" value={order.id} />
                <button className="mui-btn mui-btn--secondary" type="submit">手动补查付款状态</button>
                <p className="mui-tiny">只读取本订单已绑定的 Stripe Session，不会接受浏览器传入的支付标识。</p>
              </form>
            ) : null}
            {(paid || order.status === 'refunded') ? (
              <form action={merchantRefreshDirectRefundAction}>
                <input type="hidden" name="orderId" value={order.id} />
                <button className="mui-btn mui-btn--secondary" type="submit">刷新退款状态</button>
                <p className="mui-tiny">方案 A：请在 Stripe 后台退款后点此读回。点按钮不会把订单直接改成已退款。</p>
              </form>
            ) : null}
          </div>
        </section>
      ) : (
        <PlatformOrderCard orderId={order.id} merchantId={merchant.merchantId} />
      )}

      <section className="mui-split">
        <section className="mui-panel">
          <div className="mui-panel__head">
            <h2 className="mui-identity__title">订单商品</h2>
            <span className="mui-money">{money.format(order.totalCents / 100)}</span>
          </div>
          <div className="mui-panel__body mui-stack">
            <div className="mui-identity">
              <div className="mui-identity__media">
                {order.productImageUrl ? <img src={order.productImageUrl} alt={order.productTitle} /> : order.productTitle.slice(0, 1)}
              </div>
              <div>
                <p className="mui-identity__title">{order.productTitle}</p>
                <p className="mui-identity__sub">数量 {order.quantity} · 单价 {money.format(order.unitPriceCents / 100)}</p>
              </div>
            </div>
            <div className="mui-stack">
              <div className="mui-row" style={{ padding: 0 }}><span className="mui-tiny">商品小计</span><span className="mui-money">{money.format(order.subtotalCents / 100)}</span></div>
              <div className="mui-row" style={{ padding: 0 }}><span className="mui-tiny">运费{order.shippingTemplateName ? ` · ${order.shippingTemplateName}` : ''}</span><span className="mui-money">{money.format(order.shippingCents / 100)}</span></div>
              <div className="mui-row" style={{ padding: 0 }}><span className="mui-tiny">订单合计</span><span className="mui-money">{money.format(order.totalCents / 100)}</span></div>
            </div>
            <div className="mui-split" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div>
                <span className="mui-tiny">收货人</span>
                <p className="mui-identity__title">{order.customerName}</p>
                <p className="mui-identity__sub">{order.customerPhone}<br />{order.customerEmail}</p>
              </div>
              <div>
                <span className="mui-tiny">收货地址</span>
                <p className="mui-identity__title">{order.shippingProvince} {order.shippingCity}</p>
                <p className="mui-identity__sub">{order.shippingAddress}<br />{order.shippingPostal || ''} {order.shippingCountry}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="mui-panel">
          <div className="mui-panel__head">
            <h2 className="mui-identity__title">{shipped ? '物流信息' : '填写发货信息'}</h2>
          </div>
          <div className="mui-panel__body">
            {!paid ? (
              <p className="mui-muted">订单尚未付款，暂时不能发货。</p>
            ) : shipped ? (
              <div className="mui-stack">
                <div><span className="mui-tiny">物流公司</span><p className="mui-identity__title">{order.carrier}</p></div>
                <div><span className="mui-tiny">物流单号</span><p className="mui-identity__title">{order.trackingNumber}</p></div>
                <div><span className="mui-tiny">发货时间</span><p className="mui-identity__title">{order.shippedAt ? dateFormatter.format(new Date(order.shippedAt)) : '—'}</p></div>
                {completed ? <div><span className="mui-tiny">确认收货</span><p className="mui-identity__title">{order.confirmedAt ? dateFormatter.format(new Date(order.confirmedAt)) : '—'}</p></div> : null}
                {direct && !completed ? (
                  <form className="mui-stack" action={updateShippingAction}>
                    <input type="hidden" name="orderId" value={order.id} />
                    <label className="mui-field">
                      <span>修改物流公司</span>
                      <input className="mui-input" name="carrier" type="text" required defaultValue={order.carrier || ''} />
                    </label>
                    <label className="mui-field">
                      <span>修改运单号</span>
                      <input className="mui-input" name="trackingNumber" type="text" required defaultValue={order.trackingNumber || ''} />
                    </label>
                    <button className="mui-btn mui-btn--secondary" type="submit">保存物流修改</button>
                    <p className="mui-tiny">确认收货前可修改，修改记录会保留。</p>
                  </form>
                ) : null}
                {shippingEdits.length > 0 ? (
                  <div className="mui-stack">
                    <span className="mui-tiny">修改记录</span>
                    {shippingEdits.map(edit => (
                      <p className="mui-muted" key={edit.id}>
                        {dateFormatter.format(new Date(edit.editedAt))}：
                        {edit.previousCarrier || '—'} / {edit.previousTracking || '—'}
                        {' → '}
                        {edit.newCarrier} / {edit.newTracking}
                      </p>
                    ))}
                  </div>
                ) : null}
                <ButtonLink href={`/order/${order.publicToken}`} variant="secondary">查看消费者页面</ButtonLink>
              </div>
            ) : (
              <form className="mui-stack" action={shipOrderAction}>
                <input type="hidden" name="orderId" value={order.id} />
                <label className="mui-field">
                  <span>物流公司</span>
                  <input className="mui-input" name="carrier" type="text" required placeholder="例如：顺丰速运" />
                </label>
                <label className="mui-field">
                  <span>物流单号</span>
                  <input className="mui-input" name="trackingNumber" type="text" required placeholder="填写快递单号" />
                </label>
                <button className="mui-btn mui-btn--primary" type="submit">确认发货</button>
                <p className="mui-muted">当前只记录物流公司和单号，不接自动物流轨迹。</p>
              </form>
            )}
          </div>
        </section>
      </section>
      {direct && (paid || order.status === 'refunded' || afterSales.length > 0) ? (
        <section className="mui-panel" style={{ marginTop: 16 }}>
          <div className="mui-panel__head"><h2 className="mui-identity__title">售后处理</h2></div>
          <div className="mui-panel__body mui-stack">
            {afterSales.length === 0 ? (
              <p className="mui-muted">暂无买家售后申请。若你已在 Stripe 后台退款，请点上方「刷新退款状态」。</p>
            ) : (
              afterSales.map(item => (
                <div className="mui-stack" key={item.id}>
                  <Notice tone={item.status === 'rejected' ? 'error' : item.status === 'approved_waiting_stripe' ? 'warning' : 'info'}>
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
                      <br />买家原因：{item.reason}
                      {item.status === 'rejected' && item.decisionReason ? (
                        <><br />拒绝原因：{item.decisionReason}</>
                      ) : null}
                    </p>
                  </Notice>
                  {openAfterSale && openAfterSale.id === item.id && item.status === 'requested' ? (
                    <div className="mui-stack">
                      <form action={merchantDecideAfterSaleAction}>
                        <input type="hidden" name="requestId" value={item.id} />
                        <input type="hidden" name="orderId" value={order.id} />
                        <input type="hidden" name="approve" value="1" />
                        <button className="mui-btn mui-btn--primary" type="submit">同意（随后请到 Stripe 后台退款）</button>
                      </form>
                      <form className="mui-stack" action={merchantDecideAfterSaleAction}>
                        <input type="hidden" name="requestId" value={item.id} />
                        <input type="hidden" name="orderId" value={order.id} />
                        <input type="hidden" name="approve" value="0" />
                        <label className="mui-field">
                          <span>拒绝原因</span>
                          <input className="mui-input" name="reason" required placeholder="请填写拒绝原因" />
                        </label>
                        <button className="mui-btn mui-btn--secondary" type="submit">拒绝</button>
                      </form>
                    </div>
                  ) : null}
                  {item.status === 'approved_waiting_stripe' ? (
                    <p className="mui-muted">请到 Stripe 后台完成退款，再点「刷新退款状态」。在 Stripe 确认前，订单不会显示为已退款。</p>
                  ) : null}
                </div>
              ))
            )}
          </div>
        </section>
      ) : null}
    </MerchantShell>
  );
}