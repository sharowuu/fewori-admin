import Link from 'next/link';
import { MerchantSidebar } from '@/app/merchant/merchant-sidebar';
import { requireMerchant } from '@/lib/auth';
import { listOrders, type Order } from '@/lib/orders';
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

const orderFilters = [
  { value: 'all', label: '全部订单' },
  { value: 'awaiting_payment', label: '待付款' },
  { value: 'unshipped', label: '未发货' },
  { value: 'shipped', label: '已发货' },
  { value: 'completed', label: '已完成' },
  { value: 'closed', label: '已取消/退款' }
] as const;

type OrderFilter = (typeof orderFilters)[number]['value'];

function matchesOrderFilter(order: Order, filter: OrderFilter) {
  if (filter === 'all') return true;
  if (filter === 'awaiting_payment') return order.status === 'awaiting_payment';
  if (filter === 'unshipped') return order.status === 'paid' && order.fulfillmentStatus === 'unfulfilled';
  if (filter === 'shipped') return order.status === 'paid' && order.fulfillmentStatus === 'fulfilled';
  if (filter === 'completed') return Boolean(order.confirmedAt);
  return order.status === 'cancelled' || order.status === 'refunded';
}

function orderActionLabel(order: Order) {
  if (order.confirmedAt) return '查看详情';
  if (order.status === 'paid' && order.fulfillmentStatus === 'unfulfilled') return '去发货';
  if (order.status === 'paid' && order.fulfillmentStatus === 'fulfilled') return '查看物流';
  return '查看详情';
}

export default async function OrdersPage({
  searchParams
}: {
  searchParams?: { status?: string | string[] };
}) {
  const merchant = await requireMerchant();
  const [orders, notificationCount] = await Promise.all([
    listOrders(merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId)
  ]);
  const awaitingPayment = orders.filter(order => order.status === 'awaiting_payment').length;
  const pendingShipment = orders.filter(order => order.status === 'paid' && order.fulfillmentStatus === 'unfulfilled').length;
  const shippedOrders = orders.filter(order => order.status === 'paid' && order.fulfillmentStatus === 'fulfilled').length;
  const requestedFilter = Array.isArray(searchParams?.status) ? searchParams.status[0] : searchParams?.status;
  const activeFilter = orderFilters.find(filter => filter.value === requestedFilter) ?? orderFilters[0];
  const visibleOrders = orders.filter(order => matchesOrderFilter(order, activeFilter.value));

  return (
    <div className="app-shell">
      <MerchantSidebar
        merchantName={merchant.name}
        merchantEmail={merchant.email}
        active="orders"
        orderCount={orders.length}
        notificationCount={notificationCount}
      />

      <main className="main">
        <header className="page-header">
          <div>
            <p className="eyebrow">Order desk</p>
            <h1>订单</h1>
            <p className="page-subtitle">处理模拟支付后的订单：填写物流公司和单号，标记已发货。</p>
          </div>
          <Link className="quiet-button" href="/merchant/products">浏览商品</Link>
        </header>

        <section className="stats" aria-label="订单统计">
          <div className="stat"><span>全部订单</span><strong>{orders.length}</strong><small>本地创建的测试订单</small></div>
          <div className="stat"><span>待付款</span><strong>{awaitingPayment}</strong><small>还没有完成模拟支付</small></div>
          <div className="stat"><span>待发货</span><strong>{pendingShipment}</strong><small>已付款但尚未发货</small></div>
          <div className="stat"><span>已发货</span><strong>{shippedOrders}</strong><small>已经填写物流信息</small></div>
        </section>

        <section className="product-panel">
          <div className="panel-head">
            <nav className="tabs" aria-label="订单筛选">
              {orderFilters.map(filter => {
                const count = orders.filter(order => matchesOrderFilter(order, filter.value)).length;
                const active = filter.value === activeFilter.value;
                const href = filter.value === 'all' ? '/merchant/orders' : `/merchant/orders?status=${filter.value}`;

                return (
                  <Link
                    className={`tab${active ? ' active' : ''}`}
                    href={href}
                    key={filter.value}
                    aria-current={active ? 'page' : undefined}
                  >
                    {filter.label} <b>{count}</b>
                  </Link>
                );
              })}
            </nav>
          </div>

          {orders.length === 0 ? (
            <div className="empty-state">
              <div className="empty-art"><span /><span /><i>✦</i></div>
              <p className="eyebrow">Waiting for orders</p>
              <h2>还没有订单</h2>
              <p>打开一个已发布商品页，点击“立即购买”并提交收货信息。</p>
              <Link className="primary-button" href="/merchant/products">查看商品 <span>→</span></Link>
            </div>
          ) : visibleOrders.length === 0 ? (
            <div className="empty-state filter-empty">
              <p className="eyebrow">No matching orders</p>
              <h2>当前筛选下没有订单</h2>
              <p>换一个订单状态，或查看全部订单。</p>
              <Link className="quiet-button" href="/merchant/orders">查看全部订单</Link>
            </div>
          ) : (
            <>
              <div className="table-head order-table-head" aria-hidden="true">
                <span>订单</span><span>商品</span><span>客户</span><span>金额</span><span>状态</span><span>操作</span>
              </div>
              <div className="product-list">
                {visibleOrders.map(order => (
                  <article className="order-row" key={order.id}>
                    <div className="order-number-cell">
                      <strong>{order.orderNumber}</strong>
                      <time dateTime={order.createdAt}>{dateFormatter.format(new Date(order.createdAt))}</time>
                    </div>
                    <div className="order-product-cell">
                      {order.productImageUrl ? <img src={order.productImageUrl} alt={order.productTitle} /> : <div className="order-thumb-placeholder">{order.productTitle.slice(0, 1)}</div>}
                      <span>{order.productTitle}<small>数量 {order.quantity}</small></span>
                    </div>
                    <div className="order-customer-cell"><strong>{order.customerName}</strong><span>{order.customerEmail}</span></div>
                    <strong className="order-total-cell">{new Intl.NumberFormat('zh-CN',{style:'currency',currency:order.currency}).format(order.totalCents / 100)}</strong>
                    <span className={`order-status ${order.confirmedAt ? 'completed' : order.fulfillmentStatus === 'fulfilled' ? 'shipped' : order.status === 'paid' ? 'paid' : ''}`}><i />{order.confirmedAt ? '已完成' : order.fulfillmentStatus === 'fulfilled' ? '已发货' : order.status === 'paid' ? '待发货' : order.status === 'cancelled' ? '已取消' : order.status === 'refunded' ? '已退款' : '待付款'}</span>
                    <Link className="row-action" href={`/merchant/orders/${order.id}`}>{orderActionLabel(order)}</Link>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>

      </main>
    </div>
  );
}
