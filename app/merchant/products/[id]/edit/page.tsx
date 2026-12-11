import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  submitProductReviewAction,
  takeProductOfflineAction,
  updatePublishedStockAction,
  withdrawProductReviewAction
} from '@/app/actions/products';
import { ConfirmSubmitButton } from '@/app/confirm-submit-button';
import { ProductForm } from '@/app/merchant/products/new/product-form';
import { requireMerchant } from '@/lib/auth';
import {
  getMerchantKycEligibility,
  getProductKycGateMessage,
  KYC_ELIGIBILITY_LABELS
} from '@/lib/kyc';
import {
  getProductById,
  getProductLifecycleLabel,
  getProductLifecycleStatus,
  type Product
} from '@/lib/products';
import { getMerchantRefundPolicies, getMerchantShippingTemplates } from '@/lib/shipping';
import { getPlatformPrice, platformPaymentsEnabled } from '@/lib/platform-payments';
import { platformPriceAction } from '@/app/actions/platform-payments';

export const dynamic = 'force-dynamic';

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

function lifecycleDescription(product: Product) {
  const lifecycle = getProductLifecycleStatus(product);
  if (lifecycle === 'draft') return '商品尚未提交审核。完善信息后可以保存草稿或直接提交平台审核。';
  if (lifecycle === 'rejected') return '商品未通过审核，请根据驳回原因修改后重新提交。';
  if (lifecycle === 'pending_review') return '平台正在审核当前提交版本。审核完成前不能修改，你可以撤回后继续编辑。';
  if (lifecycle === 'published') return '商品已通过审核并对外发布。已发布商品只能直接修改库存；修改其他内容需先下架并重新送审。';
  if (lifecycle === 'offline') return '商品当前不对外展示。修改完成后可重新提交平台审核。';
  return '商品已被平台封禁。封禁期间不能编辑或重新提交，请联系平台管理员处理。';
}

function ReadonlyProduct({ product }: { product: Product }) {
  const lifecycle = getProductLifecycleStatus(product);
  return (
    <div className="product-readonly-card">
      <div className="product-readonly-media">
        {product.imageUrl ? (
          <img src={product.imageUrl} alt={product.title} />
        ) : (
          <div>{product.title.slice(0, 1).toUpperCase()}</div>
        )}
      </div>
      <div className="product-readonly-copy">
        <div className="product-readonly-title-row">
          <div>
            <p className="eyebrow">Product snapshot</p>
            <h2>{product.title}</h2>
            <span>/p/{product.slug}</span>
          </div>
          <span className={`status ${lifecycle}`}><i />{getProductLifecycleLabel(lifecycle)}</span>
        </div>
        <div className="product-readonly-price-row">
          <strong>{money.format(product.priceCents / 100)}</strong>
          <span>{product.stock} 件库存</span>
        </div>
        <p className="product-readonly-description">{product.description}</p>
        <div className="product-readonly-meta">
          <div><span>创建时间</span><strong>{dateFormatter.format(new Date(product.createdAt))}</strong></div>
          <div><span>最后更新</span><strong>{dateFormatter.format(new Date(product.updatedAt))}</strong></div>
          {product.submittedAt ? <div><span>提交审核</span><strong>{dateFormatter.format(new Date(product.submittedAt))}</strong></div> : null}
          {product.reviewedAt ? <div><span>审核处理</span><strong>{dateFormatter.format(new Date(product.reviewedAt))}</strong></div> : null}
        </div>
      </div>
    </div>
  );
}

export default async function EditProductPage({
  params,
  searchParams
}: {
  params: { id: string };
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const merchant = await requireMerchant();
  const [product, shippingTemplates, refundPolicies, kyc] = await Promise.all([
    getProductById(params.id, merchant.merchantId),
    getMerchantShippingTemplates(merchant.merchantId),
    getMerchantRefundPolicies(merchant.merchantId),
    getMerchantKycEligibility(merchant.merchantId)
  ]);
  if (!product) notFound();
  const usdPrice=await getPlatformPrice(product.id);

  const lifecycle = getProductLifecycleStatus(product);
  const editable = lifecycle === 'draft' || lifecycle === 'rejected' || lifecycle === 'offline';
  const notice = typeof searchParams?.stock === 'string'
    ? '库存已更新，商品页会立即显示最新库存。'
    : typeof searchParams?.offline === 'string'
      ? '商品已下架，现在可以编辑完整信息并重新提交审核。'
      : '';
  const error = typeof searchParams?.error === 'string'
    ? searchParams.error === 'stock'
      ? '库存更新失败，请刷新页面后重试。'
      : decodeURIComponent(searchParams.error)
    : '';
  const reviewMessage = lifecycle === 'rejected' && product.rejectionReason
    ? `审核驳回原因：${product.rejectionReason}`
    : undefined;

  return (
    <main className="form-page product-editor-page">
      <header className="form-topbar">
        <Link className="brand" href="/merchant/products">
          <span className="brand-mark">m</span>
          <span>morrow</span>
        </Link>
        <div className="breadcrumbs">
          <Link href="/merchant/products">商品</Link>
          <span>/</span>
          <span>{editable ? '编辑商品' : '商品状态'}</span>
        </div>
        <Link className="quiet-button back-navigation-button" href="/merchant/products">返回列表</Link>
      </header>

      {notice ? <div className="notice-banner"><span>✓</span><p>{notice}</p></div> : null}
      {error ? <div className="notice-banner error"><span>!</span><p>{error}</p></div> : null}

      {platformPaymentsEnabled()?<section className="ops-card platform-finance"><h2>USD 沙箱支付售价</h2><p className="platform-description">显式设置美元测试金额，不从人民币换算。先保存测试售价，再提交商品审核。通过后原购买页可使用这版报价；历史订单不变。已发布或待审时，请先下架或撤回审核。</p><form action={platformPriceAction} className="platform-config"><input type="hidden" name="productId" value={product.id}/><label>商品售价（USD）<input name="price" type="number" min="0.50" max="10000" step="0.01" defaultValue={usdPrice?Number(usdPrice.usd_cents)/100:''} required/></label><label>运费（USD）<input name="shipping" type="number" min="0" max="10000" step="0.01" defaultValue={usdPrice?Number(usdPrice.shipping_usd_cents)/100:0} required/></label><button className="primary-button" disabled={!editable}>保存 USD 测试价格</button></form>{searchParams?.usdSaved?<p role="status">USD 价格已保存。</p>:null}</section>:null}
      {editable ? (
        <ProductForm
          shippingTemplates={shippingTemplates}
          refundPolicies={refundPolicies}
          statusLabel={getProductLifecycleLabel(lifecycle)}
          statusTone={lifecycle}
          reviewMessage={reviewMessage}
          kyc={{
            approved: kyc.approved,
            statusLabel: KYC_ELIGIBILITY_LABELS[kyc.status],
            message: getProductKycGateMessage(kyc),
            href: '/merchant/settings/stripe/kyc'
          }}
          initial={{
            id: product.id,
            title: product.title,
            description: product.description,
            priceCents: product.priceCents,
            stock: product.stock,
            imageUrl: product.imageUrl,
            shippingTemplateId: product.shippingTemplateId,
            refundPolicyId: product.refundPolicyId
          }}
        />
      ) : (
        <div className="product-state-page">
          <header className="product-state-header">
            <div>
              <p className="eyebrow">Product status</p>
              <h1>{getProductLifecycleLabel(lifecycle)}</h1>
              <p>{lifecycleDescription(product)}</p>
            </div>
            <span className={`product-editor-status ${lifecycle}`}><i />{getProductLifecycleLabel(lifecycle)}</span>
          </header>

          {lifecycle === 'blocked' && product.blockedReason ? (
            <div className="notice-banner error"><span>!</span><p>封禁原因：{product.blockedReason}</p></div>
          ) : null}

          <ReadonlyProduct product={product} />

          <section className="product-state-actions">
            {lifecycle === 'pending_review' ? (
              <form action={withdrawProductReviewAction}>
                <input type="hidden" name="id" value={product.id} />
                <ConfirmSubmitButton
                  className="quiet-button"
                  title="撤回这次审核？"
                  description="撤回后商品会恢复为可编辑状态，本轮审核记录会保留为“已撤回”。"
                  confirmLabel="确认撤回"
                >
                  撤回审核并继续编辑
                </ConfirmSubmitButton>
              </form>
            ) : null}

            {lifecycle === 'published' ? (
              <>
                <form className="published-stock-form" action={updatePublishedStockAction}>
                  <input type="hidden" name="id" value={product.id} />
                  <label>
                    <span>当前库存</span>
                    <input name="stock" type="number" min="0" step="1" defaultValue={product.stock} required />
                  </label>
                  <button className="primary-button" type="submit">更新库存</button>
                </form>
                <div className="product-state-action-row">
                  <Link className="quiet-button" href={`/p/${encodeURIComponent(product.slug)}`} target="_blank">打开商品页</Link>
                  <form action={takeProductOfflineAction}>
                    <input type="hidden" name="id" value={product.id} />
                    <ConfirmSubmitButton
                      className="quiet-button"
                      title="下架并编辑商品？"
                      description="下架后买家将无法访问商品页。修改完成后必须重新提交平台审核，通过后才会再次发布。"
                      warning="历史订单中的商品、运费和退款政策快照不会改变。"
                      confirmLabel="确认下架"
                    >
                      下架并编辑
                    </ConfirmSubmitButton>
                  </form>
                </div>
              </>
            ) : null}

            {lifecycle === 'blocked' ? (
              <p className="product-state-help">平台封禁期间不提供商家自助恢复。请通过平台支持渠道联系管理员。</p>
            ) : null}
          </section>
        </div>
      )}
    </main>
  );
}
