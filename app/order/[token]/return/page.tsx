import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getOrderByToken } from '@/lib/orders';
import { getMerchantDirectOrder } from '@/lib/merchant-direct-payments';
import { getOpenAfterSale } from '@/lib/merchant-direct-after-sales';
import { FeworiUi, Notice } from '@/components/fewori-ui';
import { ReturnRequestForm } from './return-request-form';

export const dynamic = 'force-dynamic';

export default async function OrderReturnRequestPage({
  params,
  searchParams
}: {
  params: { token: string };
  searchParams?: { error?: string };
}) {
  const order = await getOrderByToken(params.token);
  if (!order) notFound();

  const direct = await getMerchantDirectOrder(order.id);
  if (!direct) {
    redirect('/order/' + encodeURIComponent(order.publicToken) + '?error=' + encodeURIComponent('当前订单不支持在线售后申请'));
  }
  if (order.status !== 'paid') {
    redirect('/order/' + encodeURIComponent(order.publicToken) + '?error=' + encodeURIComponent('只有已付款订单可以申请售后'));
  }

  const openAfterSale = await getOpenAfterSale(order.id);
  if (openAfterSale) {
    redirect('/order/' + encodeURIComponent(order.publicToken) + '?error=' + encodeURIComponent('已有进行中的售后申请'));
  }

  const refundedCents = Number(direct.refunded_cents || 0);
  const amountCents = Number(direct.amount_cents);
  const remainingCents = Math.max(0, amountCents - refundedCents);
  if (remainingCents <= 0) {
    redirect('/order/' + encodeURIComponent(order.publicToken) + '?error=' + encodeURIComponent('没有可申请的退款金额'));
  }

  const shipped = order.fulfillmentStatus === 'fulfilled';
  const kind = shipped ? 'return' : 'refund';
  const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: order.currency });
  const backHref = '/order/' + encodeURIComponent(order.publicToken);

  return (
    <FeworiUi as="div">
      <main className="mui-public-page mui-order-page mui-order-return-page">
        <header className="mui-public-top">
          <span className="mui-public-logo">FEWORI<span>®</span></span>
          <div className="mui-public-top__actions">
            <Link className="mui-link" href={backHref}>返回订单</Link>
          </div>
        </header>

        <section className="mui-order-header">
          <div className="mui-order-header__meta">
            <h1 className="mui-order-header__title">申请退货</h1>
            <p className="mui-muted">订单 {order.orderNumber}</p>
          </div>
        </section>

        {searchParams?.error ? <Notice tone="error"><p>{searchParams.error}</p></Notice> : null}

        <ReturnRequestForm
              orderId={order.id}
              token={order.publicToken}
              kind={kind}
              productTitle={order.productTitle}
              productImageUrl={order.productImageUrl}
              quantity={order.quantity}
              unitPriceLabel={money.format(order.unitPriceCents / 100)}
              cancelHref={backHref}
            />
      </main>
    </FeworiUi>
  );
}
