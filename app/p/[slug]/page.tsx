import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPublishedProductBySlug, getMerchantTradingStatus } from '@/lib/products';
import { getApprovedProductOfferDetails } from '@/lib/product-moderation';
import { getPlatformPrice } from '@/lib/platform-payments';
import { ButtonLink, MorrowUi } from '@/components/morrow-ui';

export const dynamic = 'force-dynamic';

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
  const tradingStatus = await getMerchantTradingStatus(product.merchantId);
  const merchantSuspended = tradingStatus !== 'active';
  const offer = await getApprovedProductOfferDetails(product, product.priceCents);
  const usdPrice = await getPlatformPrice(product.id);
  const money = new Intl.NumberFormat('zh-CN', { style: 'currency', currency: usdPrice ? 'USD' : 'CNY' });
  const priceCents = usdPrice ? Number(usdPrice.usd_cents) : product.priceCents;
  const shippingText = usdPrice
    ? `USD 测试运费 ${money.format(Number(usdPrice.shipping_usd_cents) / 100)}`
    : offer.shippingDescription;

  return (
    <MorrowUi as="div">
      <main className="mui-public-page">
        <header className="mui-public-top">
          <span className="mui-public-logo">MORROW<span>®</span></span>
          <div className="mui-public-top__actions">
            <Link className="mui-link" href="/orders/lookup">查询订单</Link>
            <span className="mui-tiny">独立商品页</span>
          </div>
        </header>

        <div className="mui-public-product">
          <section className="mui-public-product__media" aria-label="商品图片">
            {product.imageUrl ? (
              <img src={product.imageUrl} alt={product.title} />
            ) : (
              <div className="mui-public-product__placeholder">{product.title.slice(0, 1)}</div>
            )}
          </section>

          <section className="mui-public-product__copy">
            <h1 className="mui-public-product__title">{product.title}</h1>
            <p className="mui-muted">{product.description}</p>

            <div className="mui-public-product__price">
              <strong>{money.format(priceCents / 100)}</strong>
              <span className="mui-tiny">{usdPrice ? 'USD 沙箱测试 · 无真实资金' : '含税'}</span>
            </div>
            <p className="mui-tiny">{product.stock > 0 ? `现货 · ${product.stock} 件` : '暂时缺货'}</p>

            {merchantSuspended ? (
              <>
                <button className="mui-btn mui-btn--primary mui-btn--lg" type="button" disabled>
                  暂不可购买
                </button>
                <p className="mui-tiny">该商家已被平台暂停，商品页仍可浏览，但不能下单。</p>
              </>
            ) : product.stock > 0 ? (
              <ButtonLink href={`/checkout/${encodeURIComponent(product.slug)}`} variant="primary" size="lg">
                立即购买
              </ButtonLink>
            ) : (
              <button className="mui-btn mui-btn--primary mui-btn--lg" type="button" disabled>
                暂时缺货
              </button>
            )}
            {!merchantSuspended ? <p className="mui-tiny">无需注册即可下单。下单后可通过手机号或邮箱查询订单。</p> : null}

            <div className="mui-metrics mui-public-product__facts" aria-label="配送与售后">
              <div className="mui-panel">
                <div className="mui-panel__body">
                  <span className="mui-tiny">配送</span>
                  <p className="mui-identity__title">{offer.shippingTemplate.name}</p>
                  <p className="mui-muted">{shippingText}</p>
                </div>
              </div>
              <div className="mui-panel">
                <div className="mui-panel__body">
                  <span className="mui-tiny">售后</span>
                  <p className="mui-identity__title">
                    {offer.refundPolicy.returnWindowDays === null
                      ? '退款政策'
                      : `${offer.refundPolicy.returnWindowDays} 天退货`}
                  </p>
                  <p className="mui-muted">{offer.refundPolicy.title}</p>
                </div>
              </div>
              <div className="mui-panel">
                <div className="mui-panel__body">
                  <span className="mui-tiny">客服</span>
                  <p className="mui-identity__title">客服支持</p>
                  <p className="mui-muted">hello@morrow.example</p>
                </div>
              </div>
            </div>

            <section className="mui-panel">
              <div className="mui-panel__head">
                <h2 className="mui-identity__title">商品信息</h2>
              </div>
              <div className="mui-panel__body">
                <p>{product.description}</p>
              </div>
            </section>

            <section className="mui-panel">
              <div className="mui-panel__head">
                <h2 className="mui-identity__title">{offer.refundPolicy.title}</h2>
                <span className="mui-tiny">
                  {offer.refundPolicy.returnWindowDays === null
                    ? '按商家政策处理'
                    : `退货期限 ${offer.refundPolicy.returnWindowDays} 天`}
                </span>
              </div>
              <div className="mui-panel__body">
                <details className="mui-collapse">
                  <summary>查看政策全文</summary>
                  <div className="mui-collapse__body">
                    <p>{offer.refundPolicy.content}</p>
                  </div>
                </details>
              </div>
            </section>
          </section>
        </div>
      </main>
    </MorrowUi>
  );
}
