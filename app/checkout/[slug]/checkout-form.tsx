'use client';

import { type FormEvent, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createOrderAction } from '@/app/actions/orders';
import { Button } from '@/components/fewori-ui';

type CheckoutProduct = {
  slug: string;
  title: string;
  priceCents: number;
  currency: string;
  imageUrl: string | null;
  shippingCents: number;
  shippingTemplateName: string;
  shippingDescription: string;
  refundPolicyTitle: string;
};

type CheckoutDefaults = {
  customerName: string;
  customerPhone: string;
  shippingCountry: string;
  shippingProvince: string;
  shippingCity: string;
  shippingAddress: string;
  shippingPostal: string;
} | null;

type CheckoutBuyer = {
  email: string;
  name: string;
} | null;

export function CheckoutForm({ product, buyer, defaults }: { product: CheckoutProduct; buyer: CheckoutBuyer; defaults: CheckoutDefaults }) {
  const router = useRouter();
  const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: product.currency });
  const [error, setError] = useState('');
  const [isPending, startTransition] = useTransition();
  const totalCents = product.priceCents + product.shippingCents;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      const result = await createOrderAction(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }

      router.push(`/order/${result.token}`);
      router.refresh();
    });
  }

  return (
    <form className="checkout-form" onSubmit={handleSubmit}>
      <input className="mui-input" type="hidden" name="productSlug" value={product.slug} />
      {error ? <div className="form-error" role="alert">{error}</div> : null}

      {/* Same-column sticky summary: no dual-column checkout rewrite */}
      <aside className="checkout-summary mui-panel" aria-label="订单摘要">
        <div className="checkout-product">
          {product.imageUrl ? <img src={product.imageUrl} alt={product.title} /> : <div className="checkout-product-placeholder">{product.title.slice(0, 1)}</div>}
          <div><strong>{product.title}</strong><span>数量 1</span></div>
          <b>{money.format(product.priceCents / 100)}</b>
        </div>
        <div className="checkout-totals">
          <div><span>商品小计</span><strong>{money.format(product.priceCents / 100)}</strong></div>
          <div><span>运费 · {product.shippingTemplateName}</span><strong>{money.format(product.shippingCents / 100)}</strong></div>
          <div className="checkout-total"><span>应付合计</span><strong>{money.format(totalCents / 100)}</strong></div>
        </div>
        <p className="checkout-policy-note">配送规则：{product.shippingDescription} · 售后：{product.refundPolicyTitle}</p>
      </aside>

      <section className="checkout-section mui-panel">
        <div className="checkout-section-head mui-panel__head"><span>01</span><div><h2>联系方式</h2></div></div>
        <div className="checkout-fields">
          <label className="mui-field"><span>邮箱</span><input className="mui-input" name="customerEmail" type="email" required defaultValue={buyer?.email || ''} readOnly={Boolean(buyer)} placeholder="you@example.com" autoComplete="email" /></label>
          <label className="mui-field"><span>手机号</span><input className="mui-input" name="customerPhone" type="tel" required maxLength={30} defaultValue={defaults?.customerPhone || ''} placeholder="大陆 11 位，或 + 开头的海外号码" autoComplete="tel" inputMode="tel" /></label>
        </div>
      </section>

      <section className="checkout-section mui-panel">
        <div className="checkout-section-head mui-panel__head"><span>02</span><div><h2>收货地址</h2></div></div>
        <div className="checkout-fields">
          <label className="mui-field"><span>收货人</span><input className="mui-input" name="customerName" type="text" required defaultValue={defaults?.customerName || buyer?.name || ''} placeholder="姓名" autoComplete="name" /></label>
          <label className="mui-field"><span>国家/地区</span><input className="mui-input" name="shippingCountry" type="text" required defaultValue={defaults?.shippingCountry || '中国大陆'} autoComplete="country-name" /></label>
          <label className="mui-field"><span>省/州</span><input className="mui-input" name="shippingProvince" type="text" required defaultValue={defaults?.shippingProvince || ''} placeholder="例如：上海市" autoComplete="address-level1" /></label>
          <label className="mui-field"><span>城市</span><input className="mui-input" name="shippingCity" type="text" required defaultValue={defaults?.shippingCity || ''} placeholder="例如：上海市" autoComplete="address-level2" /></label>
          <label className="mui-field checkout-field-wide"><span>详细地址</span><input className="mui-input" name="shippingAddress" type="text" required defaultValue={defaults?.shippingAddress || ''} placeholder="街道、门牌号、小区和房间号" autoComplete="street-address" /></label>
          <label className="mui-field"><span>邮编</span><input className="mui-input" name="shippingPostal" type="text" defaultValue={defaults?.shippingPostal || ''} placeholder="选填" autoComplete="postal-code" /></label>
        </div>
      </section>

      <div className="checkout-submit-row">
        <Button variant="primary" size="lg" type="submit" loading={isPending} disabled={isPending}>
          {isPending ? '正在创建订单…' : '提交订单'}
        </Button>
        <p>{product.currency === 'USD' ? '下单后可进入 Stripe 测试收银台，不会真实扣款。' : '本次为模拟订单，不会真实扣款。'}你也可以<Link href="/orders/lookup">通过手机号或邮箱查询订单</Link>。</p>
      </div>
    </form>
  );
}
