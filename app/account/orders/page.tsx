import Link from 'next/link';
import { buyerLogoutAction } from '@/app/actions/buyer-auth';
import { requireBuyer } from '@/lib/buyer-auth';
import { listOrdersForBuyer } from '@/lib/orders';

export const dynamic = 'force-dynamic';

const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 2 });
const dateFormatter = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function statusText(status: string, fulfillmentStatus: string, confirmedAt: string | null) {
  if (confirmedAt) return '已完成';
  if (fulfillmentStatus === 'fulfilled') return '已发货';
  if (status === 'paid') return '待发货';
  if (status === 'cancelled') return '已取消';
  if (status === 'refunded') return '已退款';
  return '待付款';
}

export default async function BuyerOrdersPage() {
  const buyer = await requireBuyer();
  const orders = await listOrdersForBuyer(buyer.id);

  return (
    <main className="account-page">
      <header className="account-nav">
        <Link className="public-logo" href="/account">MORROW<span>®</span></Link>
        <div className="account-nav-right"><span>{buyer.email}</span><form action={buyerLogoutAction}><button type="submit">退出</button></form></div>
      </header>
      <div className="account-layout">
        <aside className="account-sidebar">
          <div className="account-avatar">{buyer.name.slice(0, 1).toUpperCase()}</div>
          <h1>{buyer.name}</h1>
          <p>{buyer.email}</p>
          <nav><Link href="/account">账户概览</Link><span className="active">我的订单 <b>{orders.length}</b></span><Link href="/account/claim-orders">关联历史订单</Link></nav>
        </aside>
        <section className="account-content">
          <div className="account-heading"><p className="eyebrow">Order history</p><h2>我的订单</h2><p>所有已绑定到当前买家账号的订单。</p></div>
          <div className="account-panel">
            {orders.length === 0 ? (
              <div className="account-empty"><p>还没有订单。</p><span>完成一次购买后，订单会出现在这里。</span></div>
            ) : (
              <div className="account-order-list">
                {orders.map(order => (
                  <Link className="account-order-row full-row" href={`/order/${order.publicToken}`} key={order.id}>
                    <div className="account-order-product">
                      {order.productImageUrl ? <img src={order.productImageUrl} alt={order.productTitle} /> : <div className="account-order-placeholder">{order.productTitle.slice(0, 1)}</div>}
                      <div><strong>{order.productTitle}</strong><span>{order.orderNumber}</span></div>
                    </div>
                    <time>{dateFormatter.format(new Date(order.createdAt))}</time>
                    <span className="account-order-status"><i />{statusText(order.status, order.fulfillmentStatus, order.confirmedAt)}</span>
                    <strong className="account-order-total">{new Intl.NumberFormat('zh-CN',{style:'currency',currency:order.currency}).format(order.totalCents / 100)}</strong>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
