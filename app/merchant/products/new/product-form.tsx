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
import {
  createProductAction,
  enhanceProductImageAction,
  generateProductIntroAction,
  updateProductAction
} from '@/app/actions/products';
import {
  createEmptyIntroContent,
  DEFAULT_INTRO_TEMPLATE,
  getIntroTemplateLabel,
  getProductDisplayImageUrl,
  hasStructuredIntro,
  normalizeDisplayImageMode,
  normalizeIntroTemplate,
  PRODUCT_INTRO_TEMPLATES,
  sanitizeProductIntro,
  serializeProductIntro,
  type ProductDisplayImageMode,
  type ProductIntroContent,
  type ProductIntroTemplate
} from '@/lib/product-intro';
import type { ProductAiConfigStatus } from '@/lib/product-ai';
import { ProductIntroView } from '@/components/product-intro-view';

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
  introTemplate?: ProductIntroTemplate;
  intro?: ProductIntroContent | null;
  enhancedImageUrl?: string | null;
  displayImageMode?: ProductDisplayImageMode;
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

function cloneIntro(intro: ProductIntroContent | null): ProductIntroContent {
  if (!intro) return createEmptyIntroContent();
  return {
    titleSuggestion: intro.titleSuggestion || '',
    summary: intro.summary || '',
    highlights: intro.highlights.map(item => ({ ...item })),
    detailSections: intro.detailSections.map(item => ({ ...item })),
    useCases: [...intro.useCases],
    specs: intro.specs.map(item => ({ ...item }))
  };
}

function ProductPagePreview({
  template,
  title,
  description,
  price,
  stock,
  imageUrl,
  shippingTemplate,
  refundPolicy,
  sandboxUsd,
  shippingUsd,
  intro
}: {
  template: ProductIntroTemplate;
  title: string;
  description: string;
  price: string;
  stock: string;
  imageUrl: string;
  shippingTemplate?: ProductShippingTemplate;
  refundPolicy?: ProductRefundPolicy;
  sandboxUsd?: boolean;
  shippingUsd?: string;
  intro: ProductIntroContent | null;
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
  const policyContent = refundPolicy?.content || '该商家暂未配置具体退款政策，下单前请联系商家确认。';

  return (
    <div className="preview-public-shell">
      <header className="preview-public-top">
        <span className="preview-public-logo">MORROW<span>®</span></span>
        <span className="preview-public-tag">{getIntroTemplateLabel(template)}</span>
      </header>

      <ProductIntroView
        template={template}
        title={displayTitle}
        description={displayDescription}
        priceText={previewPrice}
        priceNote={sandboxUsd ? 'USD 沙箱测试 · 无真实资金' : '含税'}
        stockText={stockLabel}
        imageUrl={imageUrl || null}
        shippingDescription={shippingDescription}
        refundPolicyTitle={policyTitle}
        refundPolicyWindow={policyWindow}
        refundPolicyContent={policyContent}
        intro={intro}
        cta={{
          mode: unavailable ? 'disabled' : 'preview',
          label: unavailable ? '暂时缺货' : '立即购买',
          note: '无需注册即可下单。下单后可通过手机号或邮箱查询订单。'
        }}
        compact
      />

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
  sandboxUsd = false,
  aiConfig
}: {
  initial?: ProductFormInitial;
  shippingTemplates: ProductShippingTemplate[];
  refundPolicies: ProductRefundPolicy[];
  statusLabel?: string;
  statusTone?: 'new' | 'draft' | 'pending_review' | 'rejected' | 'published' | 'offline' | 'blocked';
  reviewMessage?: string;
  kyc: ProductKycGate;
  sandboxUsd?: boolean;
  aiConfig?: ProductAiConfigStatus;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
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

  // Template, structured intro (confirmed vs unconfirmed draft), and conservative image enhancement
  const [introTemplate, setIntroTemplate] = useState<ProductIntroTemplate>(
    normalizeIntroTemplate(initial?.introTemplate ?? DEFAULT_INTRO_TEMPLATE)
  );
  const [confirmedIntro, setConfirmedIntro] = useState<ProductIntroContent | null>(
    initial?.intro ? sanitizeProductIntro(initial.intro) : null
  );
  const [draftIntro, setDraftIntro] = useState<ProductIntroContent | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [aiNotice, setAiNotice] = useState<{ tone: 'info' | 'warning' | 'error'; text: string } | null>(null);
  const [imageAiNotice, setImageAiNotice] = useState<{ tone: 'info' | 'warning' | 'error'; text: string } | null>(null);
  const [isGeneratingIntro, setIsGeneratingIntro] = useState(false);
  const [isEnhancingImage, setIsEnhancingImage] = useState(false);
  const [enhancedImageUrl, setEnhancedImageUrl] = useState<string | null>(initial?.enhancedImageUrl || null);
  const [displayImageMode, setDisplayImageMode] = useState<ProductDisplayImageMode>(
    initial?.enhancedImageUrl ? normalizeDisplayImageMode(initial?.displayImageMode) : 'original'
  );

  const [isPending, startTransition] = useTransition();
  const submitReviewTooltipId = useId();
  const editing = Boolean(initial);
  const selectedTemplate = shippingTemplates.find(template => template.id === shippingTemplateId);
  const selectedRefundPolicy = refundPolicies.find(policy => policy.id === refundPolicyId);
  const displayedStatusTone = statusTone || (editing ? 'draft' : 'new');
  const displayedStatusLabel = statusLabel || (editing ? '编辑中' : '尚未保存');

  const activePreviewIntro = editorOpen && draftIntro ? sanitizeProductIntro(draftIntro) : confirmedIntro;
  const activePreviewImageUrl = getProductDisplayImageUrl({
    imageUrl: previewUrl || null,
    enhancedImageUrl,
    displayImageMode
  }) || '';
  const serializedConfirmedIntro = serializeProductIntro(confirmedIntro) || '';

  useEffect(() => {
    return () => {
      if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    setError('');
    setImageAiNotice(null);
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
    // Replacing original photo invalidates previous enhanced photo
    setEnhancedImageUrl(null);
    setDisplayImageMode('original');
  }

  async function handleGenerateIntro() {
    setAiNotice(null);
    if (!title.trim() || !description.trim()) {
      setAiNotice({ tone: 'warning', text: '请先填写商品名称和简短说明，再点击「AI 生成」。' });
      return;
    }
    setIsGeneratingIntro(true);
    try {
      const fd = new FormData();
      if (initial?.id) fd.set('productId', initial.id);
      fd.set('title', title.trim());
      fd.set('description', description.trim());
      const file = fileInputRef.current?.files?.[0];
      if (file) fd.set('image', file);

      const res = await generateProductIntroAction(fd);
      if (!res.ok) {
        setAiNotice({
          tone: res.configured ? 'error' : 'warning',
          text: res.error
        });
        return;
      }

      setDraftIntro(cloneIntro(res.intro));
      setEditorOpen(true);
      setAiNotice({
        tone: 'info',
        text: 'AI 已生成介绍草稿（尚未保存，也未覆盖商品名称）。请检查并按需修改后，点击「确认采用此介绍」。'
      });
    } finally {
      setIsGeneratingIntro(false);
    }
  }

  async function handleEnhanceImage() {
    setImageAiNotice(null);
    const file = fileInputRef.current?.files?.[0];
    if (!file && !initial?.imageUrl) {
      setImageAiNotice({ tone: 'warning', text: '请先上传一张商品原图，再进行保守美化。' });
      return;
    }
    setIsEnhancingImage(true);
    try {
      const fd = new FormData();
      if (initial?.id) fd.set('productId', initial.id);
      if (file) fd.set('image', file);

      const res = await enhanceProductImageAction(fd);
      if (!res.ok) {
        setImageAiNotice({
          tone: res.configured ? 'error' : 'warning',
          text: res.error
        });
        return;
      }

      setEnhancedImageUrl(res.enhancedImageUrl);
      setDisplayImageMode('enhanced');
      setImageAiNotice({
        tone: 'info',
        text: '已生成保守美化图。请左右对比原图与美化图后选择展示图；下单和订单记录始终保留原图。'
      });
    } finally {
      setIsEnhancingImage(false);
    }
  }

  function openManualIntroEditor() {
    setDraftIntro(cloneIntro(confirmedIntro));
    setEditorOpen(true);
  }

  function confirmDraftIntro() {
    const cleaned = sanitizeProductIntro(draftIntro);
    setConfirmedIntro(cleaned);
    setDraftIntro(null);
    setEditorOpen(false);
    setAiNotice({
      tone: 'info',
      text: cleaned
        ? '已确认结构化商品介绍，点击下方「保存草稿」或「保存并提交审核」后生效。'
        : '结构化介绍内容为空，公开页将继续展示商品原描述。'
    });
  }

  function discardDraftIntro() {
    setDraftIntro(null);
    setEditorOpen(false);
  }

  function clearConfirmedIntro() {
    setConfirmedIntro(null);
    setDraftIntro(null);
    setEditorOpen(false);
    setAiNotice({ tone: 'info', text: '已清空结构化介绍，公开商品页将显示商品描述。' });
  }

  function updateDraft(updater: (prev: ProductIntroContent) => ProductIntroContent) {
    setDraftIntro(prev => updater(prev || createEmptyIntroContent()));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (editorOpen && draftIntro) {
      setError('当前有未确认的商品介绍草稿，请先点击「确认采用此介绍」或「放弃未确认修改」后再保存。');
      return;
    }

    const formData = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    formData.set('intent', submitter?.value === 'submit' ? 'submit' : 'draft');
    formData.set('introTemplate', introTemplate);
    formData.set('introJson', serializedConfirmedIntro);
    formData.set('enhancedImageUrl', enhancedImageUrl || '');
    formData.set('displayImageMode', enhancedImageUrl ? displayImageMode : 'original');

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
          <input type="hidden" name="introTemplate" value={introTemplate} />
          <input type="hidden" name="introJson" value={serializedConfirmedIntro} />
          <input type="hidden" name="enhancedImageUrl" value={enhancedImageUrl || ''} />
          <input type="hidden" name="displayImageMode" value={enhancedImageUrl ? displayImageMode : 'original'} />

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
              ref={fileInputRef}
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

          {/* 图片保守美化与左右对比 */}
          <div className="ai-intro-studio">
            <div className="ai-intro-studio__head">
              <div>
                <h3>商品主图保守美化（可选）</h3>
                <p>仅做保守处理：背景更干净、光线和构图更自然，不改变商品本身颜色、形状与标志。原图始终保留，下单与订单记录继续使用真实原图。</p>
              </div>
              <button
                type="button"
                className="mui-btn mui-btn--secondary"
                onClick={handleEnhanceImage}
                disabled={isEnhancingImage || isPending || !previewUrl}
              >
                {isEnhancingImage ? '正在美化…' : 'AI 保守美化图片'}
              </button>
            </div>

            {aiConfig && !aiConfig.imageEnhanceConfigured ? (
              <Notice tone="warning" role="status">
                <p>
                  <strong>AI 图片美化服务未配置：</strong>缺少环境变量 {aiConfig.missingImageEnv.join('、')}。当前将继续使用商品原图，不会用滤镜冒充 AI 美化。
                </p>
              </Notice>
            ) : null}

            {imageAiNotice ? (
              <Notice tone={imageAiNotice.tone === 'error' ? 'error' : imageAiNotice.tone === 'warning' ? 'warning' : 'info'} role="status">
                <p>{imageAiNotice.text}</p>
              </Notice>
            ) : null}

            {previewUrl && enhancedImageUrl ? (
              <div className="ai-image-compare-grid" role="radiogroup" aria-label="选择公开商品页展示图">
                <label className={`ai-image-choice ${displayImageMode === 'original' ? 'is-selected' : ''}`}>
                  <span className="ai-image-choice__label">
                    <input
                      type="radio"
                      name="displayImageChoice"
                      checked={displayImageMode === 'original'}
                      onChange={() => setDisplayImageMode('original')}
                    />
                    选用商品原图
                  </span>
                  <img src={previewUrl} alt="商品原图" />
                  <small className="mui-tiny">真实商品图，订单记录始终使用此图。</small>
                </label>

                <label className={`ai-image-choice ${displayImageMode === 'enhanced' ? 'is-selected' : ''}`}>
                  <span className="ai-image-choice__label">
                    <input
                      type="radio"
                      name="displayImageChoice"
                      checked={displayImageMode === 'enhanced'}
                      onChange={() => setDisplayImageMode('enhanced')}
                    />
                    选用 AI 美化图
                  </span>
                  <img src={enhancedImageUrl} alt="AI 保守美化图" />
                  <small className="mui-tiny">仅用于商品介绍页展示，不替换订单记录原图。</small>
                </label>
              </div>
            ) : null}
          </div>

          <label className="mui-field">
            <span>商品名称</span>
            <input
              className="mui-input"
              name="title"
              type="text"
              maxLength={80}
              required
              value={title}
              onChange={event => setTitle(event.target.value)}
              placeholder="例如：Morrow Carryall 01"
              autoFocus
            />
            <small>页面标题和商品列表都会使用这个名称。AI 标题建议不会在您确认前覆盖此处内容。</small>
          </label>

          <label className="mui-field">
            <span>商品描述（简短说明）</span>
            <textarea
              className="mui-input"
              name="description"
              rows={5}
              maxLength={5000}
              required
              value={description}
              onChange={event => setDescription(event.target.value)}
              placeholder="材质、尺寸、使用方式和适合谁……"
            />
          </label>

          {/* AI 商品介绍与三套固定模板 */}
          <div className="ai-intro-studio">
            <div className="ai-intro-studio__head">
              <div>
                <h3>商品介绍页模板与 AI 介绍</h3>
                <p>三套固定模板共用同一份介绍内容，切换模板不会重新生成。选中的模板与介绍将一起提交平台审核。</p>
              </div>
              <StatusBadge tone={editorOpen ? 'warning' : hasStructuredIntro(confirmedIntro) ? 'success' : 'neutral'}>
                {editorOpen ? '待确认草稿' : hasStructuredIntro(confirmedIntro) ? '已确认介绍' : '默认描述'}
              </StatusBadge>
            </div>

            <div className="ai-template-grid" role="radiogroup" aria-label="选择商品介绍页模板">
              {PRODUCT_INTRO_TEMPLATES.map(tpl => (
                <button
                  key={tpl.id}
                  type="button"
                  role="radio"
                  aria-checked={introTemplate === tpl.id}
                  className={`ai-template-card ${introTemplate === tpl.id ? 'is-selected' : ''}`}
                  onClick={() => setIntroTemplate(tpl.id)}
                >
                  <strong>{tpl.shortLabel}</strong>
                  <span>{tpl.description}</span>
                </button>
              ))}
            </div>

            {aiConfig && !aiConfig.introConfigured ? (
              <Notice tone="warning" role="status">
                <p>
                  <strong>AI 介绍生成服务未配置：</strong>缺少环境变量 {aiConfig.missingIntroEnv.join('、')}。无法调用 AI 自动生成（不会用写死示例冒充），您仍可手动编辑结构化介绍并预览三套模板。
                </p>
              </Notice>
            ) : null}

            <div className="ai-action-row">
              <button
                type="button"
                className="mui-btn mui-btn--secondary"
                onClick={handleGenerateIntro}
                disabled={isGeneratingIntro || isPending}
              >
                {isGeneratingIntro ? '正在生成…' : 'AI 生成介绍'}
              </button>
              <button
                type="button"
                className="mui-btn mui-btn--secondary"
                onClick={openManualIntroEditor}
                disabled={isPending}
              >
                {hasStructuredIntro(confirmedIntro) ? '编辑已确认介绍' : '手动编辑结构化介绍'}
              </button>
              {hasStructuredIntro(confirmedIntro) && !editorOpen ? (
                <button
                  type="button"
                  className="mui-btn mui-btn--secondary"
                  onClick={clearConfirmedIntro}
                  disabled={isPending}
                >
                  清空结构化介绍
                </button>
              ) : null}
            </div>

            {aiNotice ? (
              <Notice tone={aiNotice.tone === 'error' ? 'error' : aiNotice.tone === 'warning' ? 'warning' : 'info'} role="status">
                <p>{aiNotice.text}</p>
              </Notice>
            ) : null}

            {editorOpen && draftIntro ? (
              <div className="ai-editor-box">
                <div className="ai-editor-banner">
                  <strong>编辑结构化介绍（确认后才保存）</strong>
                  <div className="ai-action-row">
                    <button type="button" className="mui-btn mui-btn--secondary" onClick={discardDraftIntro}>
                      放弃未确认修改
                    </button>
                    <button type="button" className="mui-btn mui-btn--primary" onClick={confirmDraftIntro}>
                      确认采用此介绍
                    </button>
                  </div>
                </div>

                {draftIntro.titleSuggestion ? (
                  <div className="ai-title-suggestion">
                    <div>
                      <span className="mui-tiny">AI 标题建议（不会自动覆盖商品名称）</span>
                      <p style={{ margin: '4px 0 0', fontWeight: 600 }}>{draftIntro.titleSuggestion}</p>
                    </div>
                    <button
                      type="button"
                      className="mui-btn mui-btn--secondary"
                      onClick={() => {
                        if (draftIntro.titleSuggestion) setTitle(draftIntro.titleSuggestion);
                      }}
                    >
                      采用为商品名称
                    </button>
                  </div>
                ) : null}

                <label className="mui-field">
                  <span>简短导语（可选）</span>
                  <input
                    className="mui-input"
                    type="text"
                    maxLength={500}
                    value={draftIntro.summary || ''}
                    onChange={e => updateDraft(prev => ({ ...prev, summary: e.target.value }))}
                    placeholder="一句话概括商品核心特点，留空则显示商品描述"
                  />
                </label>

                <div className="ai-list-group">
                  <div className="ai-list-group__head">
                    <strong>核心卖点（{draftIntro.highlights.length}）</strong>
                    <button
                      type="button"
                      className="mui-btn mui-btn--secondary"
                      onClick={() => updateDraft(prev => ({
                        ...prev,
                        highlights: [...prev.highlights, { title: '', body: '' }]
                      }))}
                    >
                      ＋ 添加卖点
                    </button>
                  </div>
                  {draftIntro.highlights.map((hl, idx) => (
                    <div className="ai-list-row" key={`hl-${idx}`}>
                      <div className="ai-list-row__fields">
                        <input
                          className="mui-input"
                          type="text"
                          maxLength={80}
                          placeholder="卖点标题"
                          value={hl.title}
                          onChange={e => updateDraft(prev => {
                            const next = [...prev.highlights];
                            next[idx] = { ...next[idx], title: e.target.value };
                            return { ...prev, highlights: next };
                          })}
                        />
                        <textarea
                          className="mui-input"
                          rows={2}
                          maxLength={600}
                          placeholder="卖点说明（只写已有事实，不编造材质/尺寸/功效）"
                          value={hl.body}
                          onChange={e => updateDraft(prev => {
                            const next = [...prev.highlights];
                            next[idx] = { ...next[idx], body: e.target.value };
                            return { ...prev, highlights: next };
                          })}
                        />
                      </div>
                      <button
                        type="button"
                        className="mui-btn mui-btn--secondary"
                        onClick={() => updateDraft(prev => ({
                          ...prev,
                          highlights: prev.highlights.filter((_, i) => i !== idx)
                        }))}
                      >
                        删除
                      </button>
                    </div>
                  ))}
                </div>

                <div className="ai-list-group">
                  <div className="ai-list-group__head">
                    <strong>详情分段（{draftIntro.detailSections.length}）</strong>
                    <button
                      type="button"
                      className="mui-btn mui-btn--secondary"
                      onClick={() => updateDraft(prev => ({
                        ...prev,
                        detailSections: [...prev.detailSections, { heading: '', body: '' }]
                      }))}
                    >
                      ＋ 添加分段
                    </button>
                  </div>
                  {draftIntro.detailSections.map((sec, idx) => (
                    <div className="ai-list-row" key={`sec-${idx}`}>
                      <div className="ai-list-row__fields">
                        <input
                          className="mui-input"
                          type="text"
                          maxLength={80}
                          placeholder="分段小标题"
                          value={sec.heading}
                          onChange={e => updateDraft(prev => {
                            const next = [...prev.detailSections];
                            next[idx] = { ...next[idx], heading: e.target.value };
                            return { ...prev, detailSections: next };
                          })}
                        />
                        <textarea
                          className="mui-input"
                          rows={3}
                          maxLength={2000}
                          placeholder="分段详情正文"
                          value={sec.body}
                          onChange={e => updateDraft(prev => {
                            const next = [...prev.detailSections];
                            next[idx] = { ...next[idx], body: e.target.value };
                            return { ...prev, detailSections: next };
                          })}
                        />
                      </div>
                      <button
                        type="button"
                        className="mui-btn mui-btn--secondary"
                        onClick={() => updateDraft(prev => ({
                          ...prev,
                          detailSections: prev.detailSections.filter((_, i) => i !== idx)
                        }))}
                      >
                        删除
                      </button>
                    </div>
                  ))}
                </div>

                <div className="ai-list-group">
                  <div className="ai-list-group__head">
                    <strong>适用场景（{draftIntro.useCases.length}）</strong>
                    <button
                      type="button"
                      className="mui-btn mui-btn--secondary"
                      onClick={() => updateDraft(prev => ({
                        ...prev,
                        useCases: [...prev.useCases, '']
                      }))}
                    >
                      ＋ 添加场景
                    </button>
                  </div>
                  {draftIntro.useCases.map((uc, idx) => (
                    <div className="ai-list-row" key={`uc-${idx}`}>
                      <input
                        className="mui-input"
                        type="text"
                        maxLength={120}
                        placeholder="例如：日常通勤、短途出差"
                        value={uc}
                        onChange={e => updateDraft(prev => {
                          const next = [...prev.useCases];
                          next[idx] = e.target.value;
                          return { ...prev, useCases: next };
                        })}
                      />
                      <button
                        type="button"
                        className="mui-btn mui-btn--secondary"
                        onClick={() => updateDraft(prev => ({
                          ...prev,
                          useCases: prev.useCases.filter((_, i) => i !== idx)
                        }))}
                      >
                        删除
                      </button>
                    </div>
                  ))}
                </div>

                <div className="ai-list-group">
                  <div className="ai-list-group__head">
                    <strong>规格参数表（{draftIntro.specs.length}，仅填商家真实信息，空则不显示）</strong>
                    <button
                      type="button"
                      className="mui-btn mui-btn--secondary"
                      onClick={() => updateDraft(prev => ({
                        ...prev,
                        specs: [...prev.specs, { label: '', value: '' }]
                      }))}
                    >
                      ＋ 添加规格
                    </button>
                  </div>
                  {draftIntro.specs.map((spec, idx) => (
                    <div className="ai-list-row" key={`spec-${idx}`}>
                      <div className="ai-list-row__spec-fields">
                        <input
                          className="mui-input"
                          type="text"
                          maxLength={60}
                          placeholder="参数名（如：材质）"
                          value={spec.label}
                          onChange={e => updateDraft(prev => {
                            const next = [...prev.specs];
                            next[idx] = { ...next[idx], label: e.target.value };
                            return { ...prev, specs: next };
                          })}
                        />
                        <input
                          className="mui-input"
                          type="text"
                          maxLength={200}
                          placeholder="参数值（如：头层牛皮）"
                          value={spec.value}
                          onChange={e => updateDraft(prev => {
                            const next = [...prev.specs];
                            next[idx] = { ...next[idx], value: e.target.value };
                            return { ...prev, specs: next };
                          })}
                        />
                      </div>
                      <button
                        type="button"
                        className="mui-btn mui-btn--secondary"
                        onClick={() => updateDraft(prev => ({
                          ...prev,
                          specs: prev.specs.filter((_, i) => i !== idx)
                        }))}
                      >
                        删除
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : hasStructuredIntro(confirmedIntro) && confirmedIntro ? (
              <p className="mui-tiny" style={{ margin: 0 }}>
                已确认结构化介绍：{confirmedIntro.highlights.length} 条卖点 · {confirmedIntro.detailSections.length} 段详情 · {confirmedIntro.useCases.length} 个场景 · {confirmedIntro.specs.length} 项规格。右侧已实时按「{getIntroTemplateLabel(introTemplate)}」预览。
              </p>
            ) : null}
          </div>

          <div className="field-grid mui-field-grid">
            <label className="mui-field">
              <span>{sandboxUsd ? '售价（USD）' : '售价'}</span>
              <div className="input-with-prefix">
                <b>{sandboxUsd ? '$' : '¥'}</b>
                <input
                  className="mui-input"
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
                  <input
                    className="mui-input"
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
                <input
                  className="mui-input"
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
          <span><i />商品页预览 · {getIntroTemplateLabel(introTemplate)}</span>
          <small>{editorOpen ? '预览待确认草稿' : '随表单实时更新'}</small>
        </div>
        <div className="product-preview-scroll">
          <ProductPagePreview
            template={introTemplate}
            title={title}
            description={description}
            price={price}
            stock={stock}
            imageUrl={activePreviewImageUrl}
            shippingTemplate={selectedTemplate}
            refundPolicy={selectedRefundPolicy}
            sandboxUsd={sandboxUsd}
            shippingUsd={shippingUsd}
            intro={activePreviewIntro}
          />
        </div>
      </aside>
    </div>
  );
}
