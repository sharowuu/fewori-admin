import Link from 'next/link';
import { buyerLogoutAction } from '@/app/actions/buyer-auth';
import { requireBuyer } from '@/lib/buyer-auth';
import { listOrdersForBuyer } from '@/lib/orders';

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

function statusText(status: string, fulfillmentStatus: string, confirmedAt: string | null) {
  if (confirmedAt) return '已完成';
  if (fulfillmentStatus === 'fulfilled') return '已发货';
  if (status === 'paid') return '待发货';
  if (status === 'cancelled') return '已取消';
  if (status === 'refunded') return '已退款';
  return '待付款';
}

export default async function AccountPage() {
  const buyer = await requireBuyer();
  const orders = await listOrdersForBuyer(buyer.id);
  const paidCount = orders.filter(order => order.status === 'paid').length;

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
          <nav><span className="active">账户概览</span><Link href="/account/orders">我的订单 <b>{orders.length}</b></Link><Link href="/account/claim-orders">关联历史订单</Link></nav>
        </aside>

        <section className="account-content">
          <div className="account-heading"><p className="eyebrow">My account</p><h2>你好，{buyer.name}</h2><p>查看你的订单和物流进度。</p></div>
          <div className="account-stats">
            <div><span>全部订单</span><strong>{orders.length}</strong></div>
            <div><span>已付款</span><strong>{paidCount}</strong></div>
            <div><span>最近订单</span><strong>{orders[0] ? new Intl.NumberFormat('zh-CN',{style:'currency',currency:orders[0].currency}).format(orders[0].totalCents / 100) : '—'}</strong></div>
          </div>

          <div className="account-panel">
            <div className="account-panel-head"><div><span>最近订单</span><h3>订单记录</h3></div><Link href="/account/orders">查看全部 →</Link></div>
            {orders.length === 0 ? (
              <div className="account-empty"><p>还没有订单。</p><span>从已发布商品页完成一次购买后，订单会出现在这里。</span></div>
            ) : (
              <div className="account-order-list">
                {orders.slice(0, 3).map(order => (
                  <Link className="account-order-row" href={`/order/${order.publicToken}`} key={order.id}>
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
