'use client';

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
import { FormSelect } from '@/app/form-select';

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
};

export type ProductKycGate = {
  approved: boolean;
  statusLabel: string;
  message: string;
  href: string;
};

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  maximumFractionDigits: 2
});

function describeTemplate(template: ProductShippingTemplate | undefined) {
  if (!template) return '请选择一个运费模板';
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
  refundPolicy
}: {
  title: string;
  description: string;
  price: string;
  stock: string;
  imageUrl: string;
  shippingTemplate?: ProductShippingTemplate;
  refundPolicy?: ProductRefundPolicy;
}) {
  const displayTitle = title.trim() || '商品名称';
  const displayDescription = description.trim() || '填写商品描述后，买家会在这里看到商品详情。';
  const parsedPrice = Number.parseFloat(price);
  const hasPrice = price.trim() !== '' && Number.isFinite(parsedPrice);
  const previewPrice = hasPrice ? money.format(Math.max(0, parsedPrice)) : '¥—';
  const parsedStock = stock.trim() === '' ? null : Number.parseInt(stock, 10);
  const stockCount = parsedStock === null || Number.isNaN(parsedStock) ? null : Math.max(0, parsedStock);
  const unavailable = stockCount === null || stockCount === 0;
  const stockLabel = stockCount === null
    ? '库存待填写'
    : stockCount > 0
      ? `现货 · ${stockCount} 件`
      : '暂时缺货';
  const shippingDescription = describeTemplate(shippingTemplate);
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
          <p className="preview-eyebrow">Morrow Studio · Product</p>
          <h2>{displayTitle}</h2>
          <p className="preview-description">{displayDescription}</p>

          <div className="preview-price-line">
            <strong>{previewPrice}</strong>
            <span>含税</span>
          </div>
          <p className="preview-stock"><i className={stockCount === 0 ? 'empty' : ''} />{stockLabel}</p>

          <span className={`preview-buy-button${unavailable ? ' disabled' : ''}`}>
            {stockCount === null ? '库存待填写' : stockCount === 0 ? '暂时缺货' : '立即购买'} <span>{unavailable ? '—' : '→'}</span>
          </span>
          <p className="preview-checkout-note">无需注册即可下单。下单后可通过手机号查询订单。</p>

          <div className="preview-trust">
            <div>
              <span>01</span>
              <strong>{shippingTemplate?.name || '运费模板'}</strong>
              <p>{shippingDescription}</p>
            </div>
            <div>
              <span>02</span>
              <strong>{refundPolicy?.returnWindowDays === null || refundPolicy?.returnWindowDays === undefined ? '退款政策' : `${refundPolicy.returnWindowDays} 天退货`}</strong>
              <p>{policyTitle}</p>
            </div>
            <div>
              <span>03</span>
              <strong>客服支持</strong>
              <p>hello@morrow.example</p>
            </div>
          </div>

          <div className="preview-details">
            <div className="preview-details-head"><span>商品信息</span><span>Details</span></div>
            <p>{displayDescription}</p>
          </div>

          <div className="preview-policy-block">
            <div className="preview-policy-head">
              <span>{policyTitle}</span>
              <span>{policyWindow}</span>
            </div>
            <p>{policyContent}</p>
          </div>

          <div className="preview-policies">
            <span>配送 · {shippingTemplate?.name || '运费模板'}</span>
            <span>{shippingDescription}</span>
          </div>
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
  kyc
}: {
  initial?: ProductFormInitial;
  shippingTemplates: ProductShippingTemplate[];
  refundPolicies: ProductRefundPolicy[];
  statusLabel?: string;
  statusTone?: 'new' | 'draft' | 'pending_review' | 'rejected' | 'published' | 'offline' | 'blocked';
  reviewMessage?: string;
  kyc: ProductKycGate;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState('');
  const [previewUrl, setPreviewUrl] = useState(initial?.imageUrl || '');
  const [title, setTitle] = useState(initial?.title || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [price, setPrice] = useState(initial ? (initial.priceCents / 100).toFixed(2) : '');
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
        <div className="product-editor-panel-head">
          <div>
            <p className="eyebrow">{editing ? 'Product editor' : 'New product'}</p>
            <h1>{editing ? '编辑商品' : '新建商品'}</h1>
            <p>在左侧配置商品内容，右侧会同步展示买家最终看到的商品页。</p>
          </div>
          <span className={`product-editor-status ${displayedStatusTone}`}>
            <i />{displayedStatusLabel}
          </span>
        </div>

        <form ref={formRef} className="product-form" onSubmit={handleSubmit}>
          {initial ? <input type="hidden" name="productId" value={initial.id} /> : null}
          {reviewMessage ? <div className="review-message-banner" role="status"><span>!</span><p>{reviewMessage}</p></div> : null}
          {error ? <div className="form-error" role="alert">{error}</div> : null}
          {!kyc.approved ? (
            <div className="notice-banner warning product-kyc-gate" role="status">
              <span>!</span>
              <p>
                <strong>支付资质{kyc.statusLabel}：</strong>{kyc.message}{' '}
                <Link href={kyc.href}>去完成支付资质 →</Link>
              </p>
            </div>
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

          <label className="field">
            <span>商品名称</span>
            <input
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

          <label className="field">
            <span>商品描述</span>
            <textarea
              name="description"
              rows={6}
              maxLength={5000}
              required
              value={description}
              onChange={event => setDescription(event.target.value)}
              placeholder="材质、尺寸、使用方式和适合谁……"
            />
          </label>

          <div className="field-grid">
            <label className="field">
              <span>售价</span>
              <div className="input-with-prefix">
                <b>¥</b>
                <input
                  name="price"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  required
                  value={price}
                  onChange={event => setPrice(event.target.value)}
                  placeholder="0.00"
                />
              </div>
            </label>
            <label className="field">
              <span>库存</span>
              <div className="input-with-suffix">
                <input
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
            <label className="field">
              <span>运费模板</span>
              <FormSelect
                name="shippingTemplateId"
                required
                value={shippingTemplateId}
                onChange={setShippingTemplateId}
                options={shippingTemplates.map(template => ({
                  value: template.id,
                  label: `${template.name}${template.isDefault ? '（默认）' : ''}`
                }))}
              />
            </label>
            <div className="shipping-choice-summary">
              <div>
                <span>买家看到的配送规则</span>
                <strong>{describeTemplate(selectedTemplate)}</strong>
              </div>
              <Link href="/merchant/settings/shipping" target="_blank">管理运费模板</Link>
            </div>
          </div>

          <div className="shipping-choice-field">
            <label className="field">
              <span>退款政策</span>
              <FormSelect
                name="refundPolicyId"
                value={refundPolicyId}
                onChange={setRefundPolicyId}
                options={refundPolicies.length > 0
                  ? refundPolicies.flatMap(policy => policy.id ? [{
                      value: policy.id,
                      label: `${policy.title}${policy.isDefault ? '（默认）' : ''}`
                    }] : [])
                  : [{ value: '', label: '安全默认文案（尚未配置具体政策）' }]}
              />
            </label>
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

          <div className="form-note">
            <span className="note-dot" />
            <p>{editing ? '不选择新图片时会保留当前封面。保存草稿不会送审；提交审核前必须已通过支付资质审核，送审后在管理员处理前不能继续修改。' : '商品和封面图会先保存为草稿。你可以继续编辑；支付资质审核通过后，才能提交平台人工审核。'}</p>
          </div>

          <div className="form-actions product-review-actions">
            <button className="quiet-button product-review-cancel" type="button" onClick={() => router.push('/merchant/products')} disabled={isPending}>取消</button>
            <div className="product-review-submit-group">
              <button className="quiet-button product-review-save-draft" type="submit" name="intent" value="draft" disabled={isPending}>
                {isPending ? '正在保存…' : '保存草稿'}
              </button>
              <span
                className={`submit-review-tooltip${!kyc.approved ? ' is-blocked' : ''}`}
                tabIndex={!kyc.approved ? 0 : undefined}
                aria-label={!kyc.approved ? '保存并提交审核不可用：请先完成支付资质审核' : undefined}
                aria-describedby={!kyc.approved ? submitReviewTooltipId : undefined}
              >
                <button
                  className="primary-button product-review-submit"
                  type="submit"
                  name="intent"
                  value="submit"
                  disabled={isPending || !kyc.approved}
                >
                  {isPending ? '处理中…' : '保存并提交审核'} <span>→</span>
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
          />
        </div>
      </aside>
    </div>
  );
}
