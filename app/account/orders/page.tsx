import Link from 'next/link';
import { Receipt } from 'lucide-react';
import { AccountShell } from '@/app/account/account-shell';
import { EmptyState, PageHeader, StatusBadge } from '@/components/morrow-ui';
import { requireBuyer } from '@/lib/buyer-auth';
import { listOrdersForBuyer } from '@/lib/orders';
import { getOrderStatusLabel, getOrderStatusTone } from '@/lib/ui-status';

export const dynamic = 'force-dynamic';

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

export default async function BuyerOrdersPage() {
  const buyer = await requireBuyer();
  const orders = await listOrdersForBuyer(buyer.id);

  return (
    <AccountShell buyerName={buyer.name} buyerEmail={buyer.email} orderCount={orders.length}>
      <PageHeader title="我的订单" />
      <div className="mui-panel">
        {orders.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title="还没有订单。"
            description="完成一次购买后，订单会出现在这里。"
          />
        ) : (
          <div className="mui-row-list">
            {orders.map(order => (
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
