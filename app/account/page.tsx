import Link from 'next/link';
import { AccountShell } from '@/app/account/account-shell';
import { EmptyState, MetricCard, PageHeader, StatusBadge } from '@/components/fewori-ui';
import { requireBuyer } from '@/lib/buyer-auth';
import { listOrdersForBuyer } from '@/lib/orders';
import { listBuyerNotifications, markBuyerNotificationsRead } from '@/lib/merchant-direct-after-sales';
import { getOrderStatusLabel, getOrderStatusTone } from '@/lib/ui-status';

export const dynamic = 'force-dynamic';

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

export default async function AccountPage() {
  const buyer = await requireBuyer();
  const orders = await listOrdersForBuyer(buyer.id);
  const notices = await listBuyerNotifications(buyer.id, 8);
  await markBuyerNotificationsRead(buyer.id);
  const paidCount = orders.filter(order => order.status === 'paid').length;

  return (
    <AccountShell buyerName={buyer.name} buyerEmail={buyer.email} orderCount={orders.length}>
      <PageHeader title={`你好，${buyer.name}`} subtitle="查看你的订单和物流进度。" />
      {notices.length > 0 ? (
        <div className="mui-panel" style={{ marginBottom: 16 }}>
          <div className="mui-panel__head"><h2 className="mui-identity__title">站内通知</h2></div>
          <div className="mui-row-list">
            {notices.map(notice => (
              <Link className="mui-row" href={notice.link || '/account/orders'} key={notice.id}>
                <div>
                  <p className="mui-identity__title">{notice.title}</p>
                  <p className="mui-identity__sub">{notice.body}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      ) : null}
      <section className="mui-metrics" aria-label="账户统计">
        <MetricCard title="全部订单" value={orders.length} />
        <MetricCard title="已付款" value={paidCount} />
        <MetricCard
          title="最近订单"
          value={
            orders[0]
              ? new Intl.NumberFormat('zh-CN', { style: 'currency', currency: orders[0].currency }).format(orders[0].totalCents / 100)
              : '—'
          }
        />
      </section>

      <div className="mui-panel">
        <div className="mui-panel__head">
          <h2 className="mui-identity__title">订单记录</h2>
          <Link className="mui-link" href="/account/orders">查看全部</Link>
        </div>
        {orders.length === 0 ? (
          <EmptyState title="还没有订单。" description="从已发布商品页完成一次购买后，订单会出现在这里。" />
        ) : (
          <div className="mui-row-list">
            {orders.slice(0, 3).map(order => (
              <Link className="mui-row" href={`/order/${order.publicToken}`} key={order.id}>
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
                    <p className="mui-identity__sub">{order.orderNumber}</p>
                  </div>
                </div>
                <time className="mui-tiny">{dateFormatter.format(new Date(order.createdAt))}</time>
                <StatusBadge tone={getOrderStatusTone(order.status, order.fulfillmentStatus, order.confirmedAt)}>
                  {getOrderStatusLabel(order.status, order.fulfillmentStatus, order.confirmedAt)}
                </StatusBadge>
                <strong className="mui-money">
                  {new Intl.NumberFormat('zh-CN', { style: 'currency', currency: order.currency }).format(order.totalCents / 100)}
                </strong>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AccountShell>
  );
}
