import Link from 'next/link';
import { Package } from 'lucide-react';
import { MerchantShell } from '@/app/merchant/merchant-shell';
import { EmptyState, PageHeader, StatusBadge } from '@/components/fewori-ui';
import { requireMerchant } from '@/lib/auth';
import { listOrders, type Order } from '@/lib/orders';
import { getUnreadNotificationCount } from '@/lib/product-moderation';

export const dynamic = 'force-dynamic';

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

const orderFilters = [
  { value: 'all', label: '全部订单' },
  { value: 'awaiting_payment', label: '待付款' },
  { value: 'unshipped', label: '待发货' },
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

function orderStatus(order: Order): { label: string; tone: 'success' | 'warning' | 'pending' | 'error' | 'neutral' | 'highlight' } {
  if (order.confirmedAt) return { label: '已完成', tone: 'success' };
  if (order.fulfillmentStatus === 'fulfilled') return { label: '已发货', tone: 'highlight' };
  if (order.status === 'paid') return { label: '待发货', tone: 'warning' };
  if (order.status === 'cancelled') return { label: '已取消', tone: 'neutral' };
  if (order.status === 'refunded') return { label: '已退款', tone: 'error' };
  return { label: '待付款', tone: 'pending' };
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
  const requestedFilter = Array.isArray(searchParams?.status) ? searchParams.status[0] : searchParams?.status;
  const activeFilter = orderFilters.find(filter => filter.value === requestedFilter) ?? orderFilters[0];
  const visibleOrders = orders.filter(order => matchesOrderFilter(order, activeFilter.value));

  return (
    <MerchantShell
      merchantName={merchant.name}
      merchantEmail={merchant.email}
      active="orders"
      orderCount={orders.length}
      notificationCount={notificationCount}
    >
      <PageHeader title="订单" />

      <section className="mui-panel mui-panel--tabs">
        <div className="mui-panel__head">
          <div className="mui-tabs mui-tabs-scroll" role="tablist" aria-label="订单筛选">
            {orderFilters.map(filter => {
              const count = orders.filter(order => matchesOrderFilter(order, filter.value)).length;
              const active = filter.value === activeFilter.value;
              const href = filter.value === 'all' ? '/merchant/orders' : `/merchant/orders?status=${filter.value}`;
              return (
                <Link
                  key={filter.value}
                  className={['mui-tabs__tab', active ? 'mui-tabs__tab--active' : null].filter(Boolean).join(' ')}
                  href={href}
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

        {orders.length === 0 ? (
          <EmptyState
            icon={Package}
            title="还没有订单"
            description="打开一个已发布商品页，点击“立即购买”并提交收货信息。"
          />
        ) : visibleOrders.length === 0 ? (
          <EmptyState
            title="当前筛选下没有订单"
            description="换一个订单状态，或查看全部订单。"
            action={
              <Link className="mui-btn mui-btn--secondary" href="/merchant/orders">
                查看全部订单
              </Link>
            }
          />
        ) : (
          <div className="mui-data-table-wrap">
            <table className="mui-data-table">
              <thead>
                <tr>
                  <th>订单</th>
                  <th>商品</th>
                  <th>客户</th>
                  <th className="mui-money">金额</th>
                  <th>状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {visibleOrders.map(order => {
                  const status = orderStatus(order);
                  return (
                    <tr key={order.id}>
                      <td>
                        <p className="mui-identity__title">{order.orderNumber}</p>
                        <time className="mui-tiny" dateTime={order.createdAt}>
                          {dateFormatter.format(new Date(order.createdAt))}
                        </time>
                      </td>
                      <td>
                        <div className="mui-identity">
                          <div className="mui-identity__media">
                            {order.productImageUrl ? (
                              <img src={order.productImageUrl} alt={order.productTitle} />
                            ) : (
                              order.productTitle.slice(0, 1)
                            )}
                          </div>
                          <div>
                            <p className="mui-identity__title">{order.productTitle}</p>
                            <p className="mui-identity__sub">数量 {order.quantity}</p>
                          </div>
                        </div>
                      </td>
                      <td>
                        <p className="mui-identity__title">{order.customerName}</p>
                        <p className="mui-identity__sub">{order.customerEmail}</p>
                      </td>
                      <td className="mui-money">
                        {new Intl.NumberFormat('zh-CN', {
                          style: 'currency',
                          currency: order.currency
                        }).format(order.totalCents / 100)}
                      </td>
                      <td>
                        <StatusBadge tone={status.tone}>
                          {status.label}
                        </StatusBadge>
                      </td>
                      <td>
                        <Link className="mui-link" href={`/merchant/orders/${order.id}`}>
                          {orderActionLabel(order)}
                        </Link>
                      </td>
                    </tr>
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
