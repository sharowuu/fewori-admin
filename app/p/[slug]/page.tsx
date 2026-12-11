import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPublishedProductBySlug } from '@/lib/products';
import { getApprovedProductOfferDetails } from '@/lib/product-moderation';
import { getPlatformPrice } from '@/lib/platform-payments';

export const dynamic = 'force-dynamic';

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  maximumFractionDigits: 2
});

export async function generateMetadata({
  params
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const product = await getPublishedProductBySlug(decodeURIComponent(params.slug));
  if (!product) return { title: '商品页不可用 — Morrow' };

  return {
    title: `${product.title} — Morrow`,
    description: product.description.slice(0, 150)
  };
}

export default async function PublicProductPage({
  params
}: {
  params: { slug: string };
}) {
  const product = await getPublishedProductBySlug(decodeURIComponent(params.slug));
  if (!product) notFound();
  const offer = await getApprovedProductOfferDetails(product, product.priceCents);
  const usdPrice=await getPlatformPrice(product.id);
  const money=new Intl.NumberFormat('zh-CN',{style:'currency',currency:usdPrice?'USD':'CNY'});

  return (
    <main className="public-product-page">
      <header className="public-nav">
        <span className="public-logo">MORROW<span>®</span></span>
        <div className="public-nav-actions">
          <Link href="/orders/lookup">查询订单</Link>
          <span className="public-nav-note"><i /> 独立商品页</span>
        </div>
      </header>

      <div className="public-product-grid">
        <section className="public-product-image">
          {product.imageUrl ? (
            <img src={product.imageUrl} alt={product.title} />
          ) : (
            <div className="public-image-placeholder">{product.title.slice(0, 1)}</div>
          )}
        </section>

        <section className="public-product-copy">
          <p className="eyebrow">Morrow Studio · Product</p>
          <h1>{product.title}</h1>
          <p className="public-product-description">{product.description}</p>
          <div className="public-price-line">
            <strong>{money.format((usdPrice?Number(usdPrice.usd_cents):product.priceCents) / 100)}</strong>
            <span>{usdPrice?'USD 沙箱测试 · 无真实资金':'含税'}</span>
          </div>
          <p className="public-stock"><i className={product.stock === 0 ? 'empty' : ''} />{product.stock > 0 ? `现货 · ${product.stock} 件` : '暂时缺货'}</p>

          {product.stock > 0 ? (
            <Link className="public-buy-button" href={`/checkout/${encodeURIComponent(product.slug)}`}>立即购买 <span>→</span></Link>
          ) : (
            <button className="public-buy-button" type="button" disabled>暂时缺货 <span>—</span></button>
          )}
          <p className="public-checkout-note">无需注册即可下单。下单后可通过手机号查询订单。</p>

          <div className="public-trust">
            <div><span>01</span><strong>{offer.shippingTemplate.name}</strong><p>{usdPrice?`USD 测试运费 ${money.format(Number(usdPrice.shipping_usd_cents)/100)}`:offer.shippingDescription}</p></div>
            <div><span>02</span><strong>{offer.refundPolicy.returnWindowDays === null ? '退款政策' : `${offer.refundPolicy.returnWindowDays} 天退货`}</strong><p>{offer.refundPolicy.title}</p></div>
            <div><span>03</span><strong>客服支持</strong><p>hello@morrow.example</p></div>
          </div>

          <div className="public-details">
            <div className="public-details-head"><span>商品信息</span><span>Details</span></div>
            <p>{product.description}</p>
          </div>

          <div className="public-policy-block">
            <div className="public-policy-head">
              <span>{offer.refundPolicy.title}</span>
              <span>{offer.refundPolicy.returnWindowDays === null ? '按商家政策处理' : `退货期限 ${offer.refundPolicy.returnWindowDays} 天`}</span>
            </div>
            <p>{offer.refundPolicy.content}</p>
          </div>

          <div className="public-policies">
            <span>配送 · {offer.shippingTemplate.name}</span>
            <span>{usdPrice?`USD 测试运费 ${money.format(Number(usdPrice.shipping_usd_cents)/100)}`:offer.shippingDescription}</span>
          </div>
        </section>
      </div>

      <footer className="public-footer">
        <span className="public-logo small">MORROW<span>®</span></span>
        <span>Everyday objects, made to last.</span>
      </footer>
    </main>
  );
}
