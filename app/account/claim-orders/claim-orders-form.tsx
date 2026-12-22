'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState, useTransition } from 'react';
import { claimOrdersAction, prepareClaimOrdersAction } from '@/app/actions/orders';
import type { OrderSummary } from '@/lib/orders';
import { Button, Input } from '@/components/fewori-ui';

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

export function ClaimOrdersForm({
  initialPhone,
  showTestCode,
  testCode
}: {
  initialPhone: string;
  showTestCode: boolean;
  testCode: string;
}) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [maskedContact, setMaskedContact] = useState('');
  const [hasPreviewed, setHasPreviewed] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [isClaiming, startClaiming] = useTransition();

  function handlePreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccess('');
    setOrders([]);
    setMaskedContact('');
    setHasPreviewed(false);
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      const result = await prepareClaimOrdersAction(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setOrders(result.orders);
      setMaskedContact(result.maskedContact);
      setHasPreviewed(true);
    });
  }

  function handleClaim() {
    const form = document.querySelector<HTMLFormElement>('#claim-orders-form');
    if (!form) return;

    setError('');
    setSuccess('');
    const formData = new FormData(form);
    startClaiming(async () => {
      const result = await claimOrdersAction(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      setOrders([]);
      setHasPreviewed(false);
      setSuccess(`已将 ${result.claimedCount} 笔订单关联到 ${result.maskedContact}。`);
      router.refresh();
    });
  }

  return (
    <div className="claim-orders-body">
      <form id="claim-orders-form" className="order-access-form claim-orders-form" onSubmit={handlePreview}>
        {error ? <div className="form-error" role="alert">{error}</div> : null}
        {success ? <div className="form-success" role="status">{success}</div> : null}

        <div className="order-access-fields">
          <label className="mui-field">
            <span>下单手机号或邮箱</span>
            <input className="mui-input"
              name="contact"
              type="text"
              required
              maxLength={254}
              defaultValue={initialPhone}
              placeholder="大陆手机号、+ 开头海外号，或与账号一致的邮箱"
              autoComplete="username"
            />
          </label>
          <label className="mui-field">
            <span>测试验证码</span>
            <input className="mui-input"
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
          <Button variant="primary" type="submit" loading={isPending} disabled={isPending || isClaiming}>
            {isPending ? '正在验证…' : '查询可关联订单'}
          </Button>
          {showTestCode ? <p>本地测试验证码：<code>{testCode}</code></p> : <p>验证码由平台配置提供。</p>}
        </div>
      </form>

      {hasPreviewed ? (
        <div className="claim-orders-results">
          <div className="order-lookup-results-head">
            <div>
              <span>可关联订单</span>
              <h3>{orders.length > 0 ? `${orders.length} 笔待关联` : '没有待关联订单'}</h3>
            </div>
            <p>{maskedContact}</p>
          </div>

          {orders.length === 0 ? (
            <div className="order-lookup-empty">
              <p>没有找到可关联的游客订单。</p>
              <span>订单可能已经关联过，或下单时使用的手机号/邮箱不同。</span>
            </div>
          ) : (
            <>
              <div className="order-lookup-list">
                {orders.map(order => (
                  <div className="order-lookup-row claim-order-row" key={order.orderNumber}>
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
                    </div>
                    <strong className="order-lookup-total">{new Intl.NumberFormat('zh-CN', { style: 'currency', currency: order.currency }).format(order.totalCents / 100)}</strong>
                  </div>
                ))}
              </div>
              <div className="claim-orders-actions">
                <p>确认后，以上订单会立即归入当前买家账号。</p>
                <Button variant="primary" type="button" onClick={handleClaim} loading={isClaiming} disabled={isClaiming}>
                  {isClaiming ? '正在关联…' : `关联这 ${orders.length} 笔订单`}
                </Button>
              </div>
            </>
          )}
        </div>
      ) : null}

      {success ? (
        <div className="claim-orders-success-link">
          <Link href="/account/orders">查看我的订单 →</Link>
        </div>
      ) : null}
    </div>
  );
}
