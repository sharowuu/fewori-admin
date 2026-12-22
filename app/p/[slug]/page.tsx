import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPublishedProductBySlug, getMerchantTradingStatus } from '@/lib/products';
import { getApprovedProductOfferDetails } from '@/lib/product-moderation';
import { getPlatformPrice } from '@/lib/platform-payments';
import { getProductDisplayImageUrl } from '@/lib/product-intro';
import { MorrowUi } from '@/components/morrow-ui';
import { ProductIntroView } from '@/components/product-intro-view';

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
    description: (product.intro?.summary || product.description).slice(0, 150)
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
  const refundPolicyWindow = offer.refundPolicy.returnWindowDays === null
    ? '按商家政策处理'
    : `退货期限 ${offer.refundPolicy.returnWindowDays} 天`;
  const displayImageUrl = getProductDisplayImageUrl(product);

  const cta = merchantSuspended
    ? {
        mode: 'disabled' as const,
        label: '暂不可购买',
        suspendedNotice: '该商家已被平台暂停，商品页仍可浏览，但不能下单。'
      }
    : product.stock > 0
      ? {
          mode: 'link' as const,
          label: '立即购买',
          href: `/checkout/${encodeURIComponent(product.slug)}`,
          note: '无需注册即可下单。下单后可通过手机号或邮箱查询订单。'
        }
      : {
          mode: 'disabled' as const,
          label: '暂时缺货',
          note: '无需注册即可下单。下单后可通过手机号或邮箱查询订单。'
        };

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

        <ProductIntroView
          template={product.introTemplate}
          title={product.title}
          description={product.description}
          priceText={money.format(priceCents / 100)}
          priceNote={usdPrice ? 'USD 沙箱测试 · 无真实资金' : '含税'}
          stockText={product.stock > 0 ? `现货 · ${product.stock} 件` : '暂时缺货'}
          imageUrl={displayImageUrl}
          shippingDescription={shippingText}
          refundPolicyTitle={offer.refundPolicy.title}
          refundPolicyWindow={refundPolicyWindow}
          refundPolicyContent={offer.refundPolicy.content}
          intro={product.intro}
          cta={cta}
        />
      </main>
    </MorrowUi>
  );
}
