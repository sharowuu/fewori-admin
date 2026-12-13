'use client';

import { Notice, Select, StatusBadge } from '@/components/morrow-ui';
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createProductAction, updateProductAction } from '@/app/actions/products';

export type ProductShippingTemplate = {
  id: string;
  name: string;
  rateType: 'flat' | 'free' | 'free_over';
  feeCents: number;
  freeOverCents: number | null;
  isDefault: boolean;
};

export type ProductRefundPolicy = {
  id: string | null;
  title: string;
  content: string;
  returnWindowDays: number | null;
  isDefault: boolean;
};

export type ProductFormInitial = {
  id: string;
  title: string;
  description: string;
  priceCents: number;
  stock: number;
  imageUrl: string | null;
  shippingTemplateId: string | null;
  refundPolicyId: string | null;
  shippingUsdCents?: number | null;
};

export type ProductKycGate = {
  approved: boolean;
  statusLabel: string;
  message: string;
  href: string;
};

function moneyFormatter(currency: 'CNY' | 'USD') {
  return new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2
  });
}

function describeTemplate(template: ProductShippingTemplate | undefined, currency: 'CNY' | 'USD' = 'CNY') {
  const money = moneyFormatter(currency);
  if (!template) return '请选择一个运费模板';
  if (currency === 'USD') return '沙箱结账使用下方独立 USD 运费，不按人民币模板换算';
  if (template.rateType === 'free') return '本商品包邮';
  if (template.rateType === 'free_over') {
    return template.freeOverCents === null
      ? `固定运费 ${money.format(template.feeCents / 100)}`
      : `满 ${money.format(template.freeOverCents / 100)} 包邮，否则 ${money.format(template.feeCents / 100)}`;
  }
  return `每单运费 ${money.format(template.feeCents / 100)}`;
}

function ProductPagePreview({
  title,
  description,
  price,
  stock,
  imageUrl,
  shippingTemplate,
  refundPolicy,
  sandboxUsd,
  shippingUsd
}: {
  title: string;
  description: string;
  price: string;
  stock: string;
  imageUrl: string;
  shippingTemplate?: ProductShippingTemplate;
  refundPolicy?: ProductRefundPolicy;
  sandboxUsd?: boolean;
  shippingUsd?: string;
}) {
  const currency = sandboxUsd ? 'USD' : 'CNY';
  const money = moneyFormatter(currency);
  const displayTitle = title.trim() || '商品名称';
  const displayDescription = description.trim() || '填写商品描述后，买家会在这里看到商品详情。';
  const parsedPrice = Number.parseFloat(price);
  const hasPrice = price.trim() !== '' && Number.isFinite(parsedPrice);
  const previewPrice = hasPrice ? money.format(Math.max(0, parsedPrice)) : (sandboxUsd ? '$—' : '¥—');
  const parsedStock = stock.trim() === '' ? null : Number.parseInt(stock, 10);
  const stockCount = parsedStock === null || Number.isNaN(parsedStock) ? null : Math.max(0, parsedStock);
  const unavailable = stockCount === null || stockCount === 0;
  const stockLabel = stockCount === null
    ? '库存待填写'
    : stockCount > 0
      ? `现货 · ${stockCount} 件`
      : '暂时缺货';
  const parsedShippingUsd = Number.parseFloat(shippingUsd || '');
  const shippingDescription = sandboxUsd
    ? (shippingUsd && shippingUsd.trim() !== '' && Number.isFinite(parsedShippingUsd)
      ? `USD 测试运费 ${money.format(Math.max(0, parsedShippingUsd))}`
      : '请填写 USD 测试运费')
    : describeTemplate(shippingTemplate);
  const policyTitle = refundPolicy?.title || '退款政策';
  const policyWindow = refundPolicy?.returnWindowDays === null || refundPolicy?.returnWindowDays === undefined
    ? '按商家政策处理'
    : `退货期限 ${refundPolicy.returnWindowDays} 天`;
  const policyContent = refundPolicy?.content || '商家暂未配置退款政策，买家将看到安全默认文案。';

  return (
    <div className="product-page-preview">
      <header className="preview-public-nav">
        <span className="preview-public-logo">MORROW<span>®</span></span>
        <div className="preview-public-nav-actions">
          <span>查询订单</span>
          <small><i />独立商品页</small>
        </div>
      </header>

      <div className="preview-product-grid">
        <section className="preview-product-image">
          {imageUrl ? (
            <img src={imageUrl} alt="商品页封面预览" />
          ) : (
            <div className="preview-image-placeholder">{displayTitle.slice(0, 1)}</div>
          )}
        </section>

        <section className="preview-product-copy">
          
          <h2>{displayTitle}</h2>
          <p className="preview-description">{displayDescription}</p>

          <div className="preview-price-line">
            <strong>{previewPrice}</strong>
            <span>{sandboxUsd ? 'USD 沙箱测试 · 无真实资金' : '含税'}</span>
          </div>
          <p className="preview-stock"><i className={stockCount === 0 ? 'empty' : ''} />{stockLabel}</p>

          <span className={`preview-buy-button${unavailable ? ' disabled' : ''}`}>
            {stockCount === null ? '库存待填写' : stockCount === 0 ? '暂时缺货' : '立即购买'}
          </span>
          <p className="preview-checkout-note">无需注册即可下单。下单后可通过手机号或邮箱查询订单。</p>

          <div className="mui-metrics mui-public-product__facts preview-product-facts" aria-label="配送与售后">
            <div className="mui-panel">
              <div className="mui-panel__body">
                <span className="mui-tiny">配送</span>
                <p className="mui-identity__title">{shippingTemplate?.name || '运费模板'}</p>
                <p className="mui-muted">{shippingDescription}</p>
              </div>
            </div>
            <div className="mui-panel">
              <div className="mui-panel__body">
                <span className="mui-tiny">售后</span>
                <p className="mui-identity__title">
                  {refundPolicy?.returnWindowDays === null || refundPolicy?.returnWindowDays === undefined
                    ? '退款政策'
                    : `${refundPolicy.returnWindowDays} 天退货`}
                </p>
                <p className="mui-muted">{policyTitle}</p>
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
              <h3 className="mui-identity__title">商品信息</h3>
            </div>
            <div className="mui-panel__body">
              <p>{displayDescription}</p>
            </div>
          </section>

          <section className="mui-panel">
            <div className="mui-panel__head">
              <h3 className="mui-identity__title">{policyTitle}</h3>
              <span className="mui-tiny">{policyWindow}</span>
            </div>
            <div className="mui-panel__body">
              <details className="mui-collapse">
                <summary>查看政策全文</summary>
                <div className="mui-collapse__body">
                  <p>{policyContent}</p>
                </div>
              </details>
            </div>
          </section>
        </section>
      </div>

      <footer className="preview-public-footer">
        <span className="preview-public-logo small">MORROW<span>®</span></span>
        <span>Everyday objects, made to last.</span>
      </footer>
    </div>
  );
}

export function ProductForm({
  initial,
  shippingTemplates,
  refundPolicies,
  statusLabel,
  statusTone,
  reviewMessage,
  kyc,
  sandboxUsd = false
}: {
  initial?: ProductFormInitial;
  shippingTemplates: ProductShippingTemplate[];
  refundPolicies: ProductRefundPolicy[];
  statusLabel?: string;
  statusTone?: 'new' | 'draft' | 'pending_review' | 'rejected' | 'published' | 'offline' | 'blocked';
  reviewMessage?: string;
  kyc: ProductKycGate;
  sandboxUsd?: boolean;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState(initial?.imageUrl || '');
  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [price, setPrice] = useState(initial && initial.priceCents > 0 ? (initial.priceCents / 100).toFixed(2) : '');
  const [shippingUsd, setShippingUsd] = useState(
    initial?.shippingUsdCents != null ? (initial.shippingUsdCents / 100).toFixed(2) : (sandboxUsd ? '0.00' : '')
  );
  const [stock, setStock] = useState(initial ? String(initial.stock) : '');
  const [shippingTemplateId, setShippingTemplateId] = useState(
    initial?.shippingTemplateId || shippingTemplates.find(template => template.isDefault)?.id || shippingTemplates[0]?.id || ''
  );
  const [refundPolicyId, setRefundPolicyId] = useState(
    initial?.refundPolicyId || refundPolicies.find(policy => policy.isDefault)?.id || refundPolicies[0]?.id || ''
  );
  const [isPending, startTransition] = useTransition();
  const submitReviewTooltipId = useId();
  const editing = Boolean(initial);
  const selectedTemplate = shippingTemplates.find(template => template.id === shippingTemplateId);
  const selectedRefundPolicy = refundPolicies.find(policy => policy.id === refundPolicyId);
  const displayedStatusTone = statusTone || (editing ? 'draft' : 'new');
  const displayedStatusLabel = statusLabel || (editing ? '编辑中' : '尚未保存');

  useEffect(() => {
    return () => {
      if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    setError('');
    const file = event.target.files?.[0];

    if (!file) {
      setPreviewUrl(initial?.imageUrl || '');
      return;
    }

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('图片仅支持 JPG、PNG 或 WEBP 格式');
      event.target.value = '';
      setPreviewUrl(initial?.imageUrl || '');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('图片不能超过 5MB');
      event.target.value = '';
      setPreviewUrl(initial?.imageUrl || '');
      return;
    }

    setPreviewUrl(URL.createObjectURL(file));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const formData = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    formData.set('intent', submitter?.value === 'submit' ? 'submit' : 'draft');
    if (formData.get('intent') === 'submit' && !kyc.approved) {
      setError(`支付资质${kyc.statusLabel}，请先完成支付资质审核后再提交商品审核。`);
      return;
    }
    if (sandboxUsd) {
      const parsedPrice = Number.parseFloat(price);
      const parsedShipping = Number.parseFloat(shippingUsd);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0.5 || parsedPrice > 10000) {
        setError('请填写 0.50–10000 之间的 USD 售价');
        return;
      }
      if (!Number.isFinite(parsedShipping) || parsedShipping < 0 || parsedShipping > 10000) {
        setError('请填写 0–10000 之间的 USD 运费');
        return;
      }
    }

    startTransition(async () => {
      const result = initial
        ? await updateProductAction(formData)
        : await createProductAction(formData);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      const params = new URLSearchParams();
      params.set(editing ? 'updated' : 'created', '1');
      if (result.submitted) params.set('submitted', '1');
      if (result.warning) params.set('warning', result.warning);
      router.push(`/merchant/products?${params.toString()}`);
      router.refresh();
    });
  }

  return (
    <div className="product-editor-layout">
      <section className="product-editor-form-panel">
        <div style={{ marginBottom: 12 }}>
          <StatusBadge tone={
            displayedStatusTone === 'rejected' || displayedStatusTone === 'blocked'
              ? 'error'
              : displayedStatusTone === 'pending_review'
                ? 'warning'
                : displayedStatusTone === 'offline'
                  ? 'neutral'
                  : 'pending'
          }>
            {displayedStatusLabel}
          </StatusBadge>
        </div>

        <form ref={formRef} className="product-form" onSubmit={handleSubmit}>
          {initial ? <input className="mui-input" type="hidden" name="productId" value={initial.id} /> : null}
          {reviewMessage ? <Notice tone="warning" role="status"><p>{reviewMessage}</p></Notice> : null}
          {error ? <div className="form-error" role="alert">{error}</div> : null}
          {!kyc.approved ? (
            <Notice tone="warning" role="status" className="product-kyc-gate">
<p>
                <strong>支付资质{kyc.statusLabel}：</strong>{kyc.message}{' '}
                <Link href={kyc.href}>去完成支付资质</Link>
              </p>
</Notice>
          ) : null}

          <label className="image-upload-field">
            <input
              className="image-input"
              name="image"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              required={!initial?.imageUrl}
              onChange={handleImageChange}
            />
            <span className={`image-upload-box ${previewUrl ? 'has-image' : ''}`}>
              {previewUrl ? (
                <>
                  <img src={previewUrl} alt="商品封面预览" />
                  <span className="image-replace">更换图片</span>
                </>
              ) : (
                <>
                  <span className="upload-symbol">＋</span>
                  <strong>上传商品封面图</strong>
                  <small>点击选择 JPG、PNG 或 WEBP，最大 5MB</small>
                </>
              )}
            </span>
          </label>

          <label className="mui-field">
            <span>商品名称</span>
            <input className="mui-input"
              name="title"
              type="text"
              maxLength={80}
              required
              value={title}
              onChange={event => setTitle(event.target.value)}
              placeholder="例如：Morrow Carryall 01"
              autoFocus
            />
            <small>页面标题和商品列表都会使用这个名称。</small>
          </label>

          <label className="mui-field">
            <span>商品描述</span>
            <textarea className="mui-input"
              name="description"
              rows={6}
              maxLength={5000}
              required
              value={description}
              onChange={event => setDescription(event.target.value)}
              placeholder="材质、尺寸、使用方式和适合谁……"
            />
          </label>

          <div className="field-grid mui-field-grid">
            <label className="mui-field">
              <span>{sandboxUsd ? '售价（USD）' : '售价'}</span>
              <div className="input-with-prefix">
                <b>{sandboxUsd ? '$' : '¥'}</b>
                <input className="mui-input"
                  name="price"
                  type="number"
                  inputMode="decimal"
                  min={sandboxUsd ? '0.50' : '0.01'}
                  max={sandboxUsd ? '10000' : undefined}
                  step="0.01"
                  required
                  value={price}
                  onChange={event => setPrice(event.target.value)}
                  placeholder="0.00"
                />
              </div>
              {sandboxUsd ? <small>沙箱直收美元售价，最低 0.50，最高 10000，不从人民币换算。</small> : null}
            </label>
            {sandboxUsd ? (
              <label className="mui-field">
                <span>运费（USD）</span>
                <div className="input-with-prefix">
                  <b>$</b>
                  <input className="mui-input"
                    name="shippingUsd"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    max="10000"
                    step="0.01"
                    required
                    value={shippingUsd}
                    onChange={event => setShippingUsd(event.target.value)}
                    placeholder="0.00"
                  />
                </div>
                <small>可以为 0，最高 10000。结账使用这笔独立 USD 运费。</small>
              </label>
            ) : null}
            <label className="mui-field">
              <span>库存</span>
              <div className="input-with-suffix">
                <input className="mui-input"
                  name="stock"
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  required
                  value={stock}
                  onChange={event => setStock(event.target.value)}
                  placeholder="0"
                />
                <b>件</b>
              </div>
            </label>
          </div>

          <div className="shipping-choice-field">
            <Select
              name="shippingTemplateId"
              label="运费模板"
              required
              value={shippingTemplateId}
              onChange={event => setShippingTemplateId(event.target.value)}
              options={shippingTemplates.map(template => ({
                value: template.id,
                label: `${template.name}${template.isDefault ? '（默认）' : ''}`
              }))}
            />
            <div className="shipping-choice-summary">
              <div>
                <span>买家看到的配送规则</span>
                <strong>{describeTemplate(selectedTemplate, sandboxUsd ? 'USD' : 'CNY')}</strong>
              </div>
              <Link href="/merchant/settings/shipping" target="_blank">管理运费模板</Link>
            </div>
          </div>

          <div className="shipping-choice-field">
            <Select
              name="refundPolicyId"
              label="退款政策"
              value={refundPolicyId}
              onChange={event => setRefundPolicyId(event.target.value)}
              options={refundPolicies.length > 0
                ? refundPolicies.flatMap(policy => policy.id ? [{
                    value: policy.id,
                    label: `${policy.title}${policy.isDefault ? '（默认）' : ''}`
                  }] : [])
                : [{ value: '', label: '安全默认文案（尚未配置具体政策）' }]}
            />
            <div className="shipping-choice-summary">
              <div>
                <span>买家看到的售后政策</span>
                <strong>
                  {selectedRefundPolicy
                    ? `${selectedRefundPolicy.title}${selectedRefundPolicy.returnWindowDays === null ? '' : ` · ${selectedRefundPolicy.returnWindowDays} 天退货`}`
                    : '该商家暂未配置退款政策，将展示安全默认提示。'}
                </strong>
              </div>
              <Link href="/merchant/settings/shipping" target="_blank">管理退款政策</Link>
            </div>
          </div>

          <p className="mui-tiny" style={{ marginBottom: 12 }}>
            {sandboxUsd
              ? (editing
                ? '不选新图则保留封面。沙箱保存草稿也需填写 USD 售价和运费；提交审核需已通过支付资质。'
                : '沙箱需直接填写 USD 售价和运费；支付资质通过后才能提交审核。')
              : (editing
                ? '不选新图则保留封面。保存草稿不送审；提交审核需已通过支付资质。'
                : '先保存为草稿；支付资质通过后才能提交审核。')}
          </p>

          <div className="form-actions product-review-actions">
            <button className="mui-btn mui-btn--secondary product-review-cancel" type="button" onClick={() => router.push('/merchant/products')} disabled={isPending}>取消</button>
            <div className="product-review-submit-group">
              <button className="mui-btn mui-btn--secondary product-review-save-draft" type="submit" name="intent" value="draft" disabled={isPending}>
                {isPending ? '正在保存…' : '保存草稿'}
              </button>
              <span
                className={`submit-review-tooltip${!kyc.approved ? ' is-blocked' : ''}`}
                tabIndex={!kyc.approved ? 0 : undefined}
                aria-label={!kyc.approved ? '保存并提交审核不可用：请先完成支付资质审核' : undefined}
                aria-describedby={!kyc.approved ? submitReviewTooltipId : undefined}
              >
                <button
                  className="mui-btn mui-btn--primary product-review-submit"
                  type="submit"
                  name="intent"
                  value="submit"
                  disabled={isPending || !kyc.approved}
                >
                  {isPending ? '处理中…' : '保存并提交审核'}
                </button>
                {!kyc.approved ? (
                  <span id={submitReviewTooltipId} className="submit-review-tooltip-text" role="tooltip">
                    请先完成支付资质审核，通过后才能提交商品审核。
                  </span>
                ) : null}
              </span>
            </div>
          </div>
        </form>
      </section>

      <aside className="product-preview-panel" aria-label="商品页实时预览">
        <div className="product-preview-panel-head">
          <span><i />商品页预览</span>
          <small>随表单实时更新</small>
        </div>
        <div className="product-preview-scroll">
          <ProductPagePreview
            title={title}
            description={description}
            price={price}
            stock={stock}
            imageUrl={previewUrl}
            shippingTemplate={selectedTemplate}
            refundPolicy={selectedRefundPolicy}
            sandboxUsd={sandboxUsd}
            shippingUsd={shippingUsd}
          />
        </div>
      </aside>
    </div>
  );
}
