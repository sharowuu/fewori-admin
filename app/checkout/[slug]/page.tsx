import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCurrentBuyer } from '@/lib/buyer-auth';
import { getBuyerCheckoutDefaults } from '@/lib/orders';
import { getPublishedProductBySlug } from '@/lib/products';
import { getApprovedProductOfferDetails } from '@/lib/product-moderation';
import { CheckoutForm } from './checkout-form';
import { getPlatformPrice, platformPaymentsEnabled } from '@/lib/platform-payments';
import { merchantDirectEnabled } from '@/lib/merchant-direct-config';
import { merchantDirectAvailability } from '@/lib/merchant-direct-payments';

export const dynamic = 'force-dynamic';

export default async function CheckoutPage({
  params
}: {
  params: { slug: string };
}) {
  const product = await getPublishedProductBySlug(decodeURIComponent(params.slug));
  if (!product) notFound();
  const buyer = await getCurrentBuyer();
  const defaults = buyer ? await getBuyerCheckoutDefaults(buyer.id) : null;
  const offer = await getApprovedProductOfferDetails(product, product.priceCents);
  const usdPrice=await getPlatformPrice(product.id);
  const direct = merchantDirectEnabled();
  const blocked = direct && usdPrice && product.stock > 0 ? await merchantDirectAvailability(product.merchantId) : null;

  return (
    <main className="checkout-page">
      <header className="checkout-nav">
        <Link className="public-logo" href={`/p/${encodeURIComponent(product.slug)}`}>MORROW<span>®</span></Link>
        <div className="checkout-nav-right">
          {buyer ? <span>已登录 · {buyer.email}</span> : <span><Link href="/buyer/login">买家登录</Link> · 游客结算</span>}
          <Link href="/orders/lookup">查询订单</Link>
        </div>
      </header>

      <div className="checkout-layout">
        <section className="checkout-main">
          <div className="checkout-heading">
            <p className="eyebrow">Checkout</p>
            <h1>填写收货信息</h1>
            <p>{usdPrice ? (direct ? 'Stripe 沙箱 · 由商家测试子账户收款，不产生真实扣款。' : 'USD 沙箱订单由 Morrow 代收，不产生真实扣款。') : '沙箱商品需配置 USD 测试售价。'}</p>
          </div>
          {product.stock <= 0 ? (
            <div className="form-error">商品暂时缺货，无法创建订单。</div>
          ) : platformPaymentsEnabled() && !usdPrice ? (
            <div className="form-error">商品尚未配置 USD 沙箱售价，暂不可下单。</div>
          ) : blocked ? (
            <div className="form-error" role="status">{blocked}</div>
          ) : (
            <CheckoutForm
              product={{
                slug: product.slug,
                title: product.title,
                priceCents: usdPrice?Number(usdPrice.usd_cents):product.priceCents,
                currency: usdPrice?'USD':'CNY',
                imageUrl: product.imageUrl,
                shippingCents: usdPrice?Number(usdPrice.shipping_usd_cents):offer.shippingCents,
                shippingTemplateName: usdPrice ? 'USD 沙箱运费' : offer.shippingTemplate.name,
                shippingDescription: usdPrice?'独立 USD 沙箱运费，非人民币换算':offer.shippingDescription,
                refundPolicyTitle: offer.refundPolicy.title
              }}
              buyer={buyer ? { email: buyer.email, name: buyer.name } : null}
              defaults={defaults}
            />
          )}
        </section>
      </div>
    </main>
  );
}
