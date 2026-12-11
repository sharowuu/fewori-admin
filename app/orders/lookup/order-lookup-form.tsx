'use client';

import Link from 'next/link';
import { type FormEvent, useState, useTransition } from 'react';
import { lookupOrdersAction } from '@/app/actions/orders';
import type { OrderSummary } from '@/lib/orders';

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  maximumFractionDigits: 2
});

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

function statusText(order: OrderSummary) {
  if (order.fulfillmentStatus === 'fulfilled') return '已发货';
  if (order.status === 'paid') return '待发货';
  if (order.status === 'cancelled') return '已取消';
  if (order.status === 'refunded') return '已退款';
  return '待付款';
}

export function OrderLookupForm({ showTestCode, testCode }: { showTestCode: boolean; testCode: string }) {
  const [error, setError] = useState('');
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [maskedPhone, setMaskedPhone] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setOrders([]);
    setMaskedPhone('');
    setHasSearched(false);
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      const result = await lookupOrdersAction(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setOrders(result.orders);
      setMaskedPhone(result.maskedPhone);
      setHasSearched(true);
    });
  }

  return (
    <section className="checkout-section order-access-card">
      <form className="order-access-form" onSubmit={handleSubmit}>
        {error ? <div className="form-error" role="alert">{error}</div> : null}

        <div className="order-access-fields">
          <label className="field">
            <span>下单手机号</span>
            <input
              name="customerPhone"
              type="tel"
              required
              maxLength={30}
              placeholder="例如：13800138000"
              autoComplete="tel"
              inputMode="tel"
              autoFocus
            />
          </label>
          <label className="field">
            <span>测试验证码</span>
            <input
              name="verificationCode"
              type="text"
              required
              maxLength={16}
              placeholder="输入验证码"
              autoComplete="one-time-code"
              inputMode="numeric"
            />
          </label>
        </div>

        <div className="order-access-submit">
          <button className="primary-button" type="submit" disabled={isPending}>
            {isPending ? '正在查询…' : '查询订单'} <span>→</span>
          </button>
          {showTestCode ? (
            <p>本地测试验证码：<code>{testCode}</code></p>
          ) : (
            <p>验证码由平台配置提供。</p>
          )}
        </div>
      </form>

      {hasSearched ? (
        <div className="order-lookup-results">
          <div className="order-lookup-results-head">
            <div>
              <span>查询结果</span>
              <h2>{orders.length > 0 ? `${orders.length} 笔订单` : '没有找到订单'}</h2>
            </div>
            <p>{maskedPhone}</p>
          </div>

          {orders.length === 0 ? (
            <div className="order-lookup-empty">
              <p>这个手机号下暂无订单。</p>
              <span>请确认手机号与下单时填写的一致，或使用下单后生成的订单链接查看。</span>
            </div>
          ) : (
            <div className="order-lookup-list">
              {orders.map(order => (
                <Link className="order-lookup-row" href={`/order/${order.publicToken}`} key={order.orderNumber}>
                  <div className="order-lookup-product">
                    {order.productImageUrl ? (
                      <img src={order.productImageUrl} alt={order.productTitle} />
                    ) : (
                      <div className="account-order-placeholder">{order.productTitle.slice(0, 1)}</div>
                    )}
                    <div>
                      <strong>{order.productTitle}</strong>
                      <span>{order.orderNumber} · {order.quantity} 件</span>
                    </div>
                  </div>
                  <div className="order-lookup-meta">
                    <time>{dateFormatter.format(new Date(order.createdAt))}</time>
                    <span className="account-order-status"><i />{statusText(order)}</span>
                    {order.trackingNumber ? <small>{order.carrier || '物流'} · {order.trackingNumber}</small> : null}
                  </div>
                  <strong className="order-lookup-total">{new Intl.NumberFormat('zh-CN', { style: 'currency', currency: order.currency }).format(order.totalCents / 100)}</strong>
                  <span className="order-lookup-arrow">→</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
