'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireMerchant } from '@/lib/auth';
import {
  createProduct,
  deleteProduct,
  getProductById,
  setProductOfflineForEdit,
  updateProduct,
  updatePublishedProductStock
} from '@/lib/products';
import {
  markAllNotificationsRead,
  markNotificationRead,
  submitProductForReview,
  withdrawProductReview
} from '@/lib/product-moderation';
import { getRefundPolicyForMerchant, getShippingTemplateForMerchant } from '@/lib/shipping';
import {
  deleteUploadedImage,
  isUploadedFile,
  readProductImageBuffer,
  saveEnhancedProductImage,
  saveProductImage
} from '@/lib/uploads';
import {
  normalizeDisplayImageMode,
  normalizeIntroTemplate,
  parseProductIntroJson,
  type ProductIntroContent
} from '@/lib/product-intro';
import {
  enhanceProductImageWithAi,
  generateProductIntroWithAi
} from '@/lib/product-ai';
import { platformPaymentsEnabled, savePlatformPrice } from '@/lib/platform-payments';

export type ProductMutationResult =
  | { ok: true; productId: string; submitted: boolean; warning?: string }
  | { ok: false; error: string };

const productInputSchema = z.object({
  title: z.string().trim().min(1, '请填写商品名称').max(80, '商品名称不能超过 80 个字符'),
  description: z.string().trim().min(1, '请填写商品描述').max(5000, '商品描述过长'),
  price: z.coerce.number().positive('售价必须大于 0').max(10_000_000, '售价超出范围'),
  stock: z.coerce.number().int('库存必须是整数').min(0, '库存不能小于 0').max(10_000_000, '库存超出范围'),
  shippingTemplateId: z.string().trim().min(1, '请选择运费模板'),
  refundPolicyId: z.preprocess(
    value => value === '' || value === null ? null : value,
    z.string().trim().min(1, '请选择退款政策').nullable()
  ),
  shippingUsd: z.coerce.number().min(0).max(10000).optional()
});

const sandboxProductInputSchema = productInputSchema.extend({
  price: z.coerce.number().min(0.5, 'USD 售价不能低于 0.50').max(10000, 'USD 售价不能超过 10000'),
  shippingUsd: z.coerce.number().min(0, 'USD 运费不能小于 0').max(10000, 'USD 运费不能超过 10000')
});

function reviewFailureMessage(reason: string) {
  if (reason === 'pending') return '商品已经在审核中';
  if (reason === 'published') return '已发布商品需要先下架才能修改并重新送审';
  if (reason === 'blocked') return '平台封禁中的商品不能提交审核，请等待平台恢复';
  if (reason === 'invalid_product') return '请先补全商品名称、描述、价格和封面图';
  if (reason === 'configuration') return '运费模板或退款政策不可用，请重新选择';
  if (reason === 'kyc_required') return '请先完成支付资质审核，通过后才能提交商品审核';
  if (reason === 'usd_price_required') return '请先填写 USD 沙箱售价和运费后再提交审核';
  if (reason === 'not_found') return '没有找到这个商品';
  return '提交审核失败，请稍后重试';
}


function parseSafeEnhancedImageUrl(value: FormDataEntryValue | null): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^\/media\/products\/enhanced-[a-zA-Z0-9._-]+$/.test(trimmed)) return null;
  return trimmed;
}

function parseProductIntroFields(formData: FormData) {
  const introTemplate = normalizeIntroTemplate(formData.get('introTemplate'));
  const rawIntroJson = formData.get('introJson');
  const intro = typeof rawIntroJson === 'string' ? parseProductIntroJson(rawIntroJson) : null;
  const enhancedImageUrl = parseSafeEnhancedImageUrl(formData.get('enhancedImageUrl'));
  const displayImageMode = enhancedImageUrl
    ? normalizeDisplayImageMode(formData.get('displayImageMode'))
    : 'original';
  return { introTemplate, intro, enhancedImageUrl, displayImageMode };
}

export type GenerateIntroActionResult =
  | { ok: true; intro: ProductIntroContent }
  | { ok: false; configured: boolean; missingEnv?: string[]; error: string };

export type EnhanceImageActionResult =
  | { ok: true; enhancedImageUrl: string }
  | { ok: false; configured: boolean; missingEnv?: string[]; error: string };

export async function generateProductIntroAction(formData: FormData): Promise<GenerateIntroActionResult> {
  const merchant = await requireMerchant();
  const title = String(formData.get('title') || '').trim();
  const description = String(formData.get('description') || '').trim();
  const productId = String(formData.get('productId') || '').trim();

  if (!title) {
    return { ok: false, configured: true, error: '请先填写商品名称再使用 AI 生成' };
  }
  if (!description) {
    return { ok: false, configured: true, error: '请先填写简短商品说明再使用 AI 生成' };
  }

  let existingImageUrl: string | null = null;
  if (productId) {
    const existing = await getProductById(productId, merchant.merchantId);
    if (!existing) {
      return { ok: false, configured: true, error: '没有找到这个商品' };
    }
    if (existing.reviewStatus === 'pending' || existing.status === 'published' || existing.status === 'blocked') {
      return { ok: false, configured: true, error: '当前商品状态不可编辑，不能生成新介绍' };
    }
    existingImageUrl = existing.imageUrl;
  }

  let imageDataUrl: string | null = null;
  const uploaded = formData.get('image');
  if (isUploadedFile(uploaded) && uploaded.size > 0) {
    const buffer = Buffer.from(await uploaded.arrayBuffer());
    const mime = uploaded.type || 'image/jpeg';
    imageDataUrl = `data:${mime};base64,${buffer.toString('base64')}`;
  } else if (existingImageUrl) {
    const img = await readProductImageBuffer(existingImageUrl);
    if (img) {
      imageDataUrl = `data:${img.mimeType};base64,${img.buffer.toString('base64')}`;
    }
  }

  return generateProductIntroWithAi({
    title,
    description,
    imageDataUrl
  });
}

export async function enhanceProductImageAction(formData: FormData): Promise<EnhanceImageActionResult> {
  const merchant = await requireMerchant();
  const productId = String(formData.get('productId') || '').trim();

  let existingImageUrl: string | null = null;
  if (productId) {
    const existing = await getProductById(productId, merchant.merchantId);
    if (!existing) {
      return { ok: false, configured: true, error: '没有找到这个商品' };
    }
    if (existing.reviewStatus === 'pending' || existing.status === 'published' || existing.status === 'blocked') {
      return { ok: false, configured: true, error: '当前商品状态不可编辑，不能美化图片' };
    }
    existingImageUrl = existing.imageUrl;
  }

  let imageBuffer: Buffer | null = null;
  let mimeType = 'image/jpeg';
  let filename = 'product.jpg';

  const uploaded = formData.get('image');
  if (isUploadedFile(uploaded) && uploaded.size > 0) {
    imageBuffer = Buffer.from(await uploaded.arrayBuffer());
    mimeType = uploaded.type || 'image/jpeg';
    filename = 'upload.jpg';
  } else if (existingImageUrl) {
    const img = await readProductImageBuffer(existingImageUrl);
    if (img) {
      imageBuffer = img.buffer;
      mimeType = img.mimeType;
      filename = img.filename;
    }
  }

  if (!imageBuffer || imageBuffer.length === 0) {
    return { ok: false, configured: true, error: '请先上传一张商品原图再进行美化' };
  }

  const result = await enhanceProductImageWithAi({
    imageBuffer,
    mimeType,
    filename
  });
  if (!result.ok) return result;

  try {
    const enhancedImageUrl = await saveEnhancedProductImage(result.buffer, result.mimeType);
    return { ok: true, enhancedImageUrl };
  } catch (error) {
    return {
      ok: false,
      configured: true,
      error: error instanceof Error ? error.message : '保存美化图片失败'
    };
  }
}

function parseProductForm(formData: FormData) {
  const payload = {
    title: formData.get('title'),
    description: formData.get('description'),
    price: formData.get('price'),
    stock: formData.get('stock'),
    shippingTemplateId: formData.get('shippingTemplateId'),
    refundPolicyId: formData.get('refundPolicyId'),
    shippingUsd: formData.get('shippingUsd')
  };
  return platformPaymentsEnabled()
    ? sandboxProductInputSchema.safeParse(payload)
    : productInputSchema.safeParse(payload);
}

function usdCentsFromPrice(price: number) {
  return Math.round(price * 100);
}

async function persistSandboxUsdPrice(
  merchantId: string,
  productId: string,
  price: number,
  shippingUsd: number | undefined
) {
  if (!platformPaymentsEnabled()) return;
  if (shippingUsd === undefined || Number.isNaN(shippingUsd)) {
    throw new Error('请填写 USD 沙箱运费');
  }
  await savePlatformPrice(merchantId, productId, usdCentsFromPrice(price), usdCentsFromPrice(shippingUsd));
}

async function validateProductConfiguration(
  merchantId: string,
  shippingTemplateId: string,
  refundPolicyId: string | null
) {
  const [shippingTemplate, refundPolicy] = await Promise.all([
    getShippingTemplateForMerchant(shippingTemplateId, merchantId),
    getRefundPolicyForMerchant(refundPolicyId, merchantId)
  ]);
  if (!shippingTemplate) return { ok: false as const, error: '没有找到这个运费模板，请重新选择' };
  if (!refundPolicy) return { ok: false as const, error: '没有找到这个退款政策，请重新选择' };
  return { ok: true as const, shippingTemplate, refundPolicy };
}

export async function createProductAction(formData: FormData): Promise<ProductMutationResult> {
  const merchant = await requireMerchant();
  const parsed = parseProductForm(formData);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message || '请检查商品信息' };
  }

  const configuration = await validateProductConfiguration(
    merchant.merchantId,
    parsed.data.shippingTemplateId,
    parsed.data.refundPolicyId
  );
  if (!configuration.ok) return configuration;

  const image = formData.get('image');
  if (!isUploadedFile(image) || image.size === 0) {
    return { ok: false, error: '请上传一张商品封面图' };
  }

  const introFields = parseProductIntroFields(formData);
  let imageUrl: string | null = null;
  try {
    imageUrl = await saveProductImage(image);
    const productId = await createProduct({
      merchantId: merchant.merchantId,
      title: parsed.data.title,
      description: parsed.data.description,
      priceCents: Math.round(parsed.data.price * 100),
      stock: parsed.data.stock,
      imageUrl,
      shippingTemplateId: configuration.shippingTemplate.id,
      refundPolicyId: configuration.refundPolicy.id,
      introTemplate: introFields.introTemplate,
      intro: introFields.intro,
      enhancedImageUrl: introFields.enhancedImageUrl,
      displayImageMode: introFields.displayImageMode
    });

    await persistSandboxUsdPrice(
      merchant.merchantId,
      productId,
      parsed.data.price,
      parsed.data.shippingUsd
    );

    let submitted = false;
    let warning: string | undefined;
    if (formData.get('intent') === 'submit') {
      const result = await submitProductForReview(productId, merchant.merchantId, merchant.userId);
      submitted = result.ok;
      if (!result.ok) warning = `商品已保存为草稿，但${reviewFailureMessage(result.reason)}`;
    }

    revalidatePath('/merchant/products');
    revalidatePath('/ops/products');
    return { ok: true, productId, submitted, warning };
  } catch (error) {
    await deleteUploadedImage(imageUrl);
    console.error('Failed to create product', error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : '商品保存失败，请稍后重试'
    };
  }
}

export async function updateProductAction(formData: FormData): Promise<ProductMutationResult> {
  const merchant = await requireMerchant();
  const productId = z.string().min(1).safeParse(formData.get('productId'));
  if (!productId.success) return { ok: false, error: '商品 ID 无效' };

  const parsed = parseProductForm(formData);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message || '请检查商品信息' };
  }

  const existing = await getProductById(productId.data, merchant.merchantId);
  if (!existing) return { ok: false, error: '没有找到这个商品' };
  if (existing.reviewStatus === 'pending') return { ok: false, error: '审核中的商品不能修改，请先撤回审核' };
  if (existing.status === 'published') return { ok: false, error: '已发布商品需要先下架才能编辑' };
  if (existing.status === 'blocked') return { ok: false, error: '平台封禁中的商品不能编辑，请等待平台恢复' };

  const configuration = await validateProductConfiguration(
    merchant.merchantId,
    parsed.data.shippingTemplateId,
    parsed.data.refundPolicyId
  );
  if (!configuration.ok) return configuration;

  const introFields = parseProductIntroFields(formData);
  const image = formData.get('image');
  let nextImageUrl = existing.imageUrl;
  let newlySavedImage: string | null = null;

  try {
    if (isUploadedFile(image) && image.size > 0) {
      newlySavedImage = await saveProductImage(image);
      nextImageUrl = newlySavedImage;
    }

    if (!nextImageUrl) return { ok: false, error: '请上传一张商品封面图' };

    const nextEnhancedImageUrl = newlySavedImage && introFields.enhancedImageUrl === existing.enhancedImageUrl
      ? null
      : introFields.enhancedImageUrl;
    const nextDisplayImageMode = nextEnhancedImageUrl ? introFields.displayImageMode : 'original';

    const updateResult = await updateProduct({
      id: productId.data,
      merchantId: merchant.merchantId,
      title: parsed.data.title,
      description: parsed.data.description,
      priceCents: Math.round(parsed.data.price * 100),
      stock: parsed.data.stock,
      imageUrl: nextImageUrl,
      shippingTemplateId: configuration.shippingTemplate.id,
      refundPolicyId: configuration.refundPolicy.id,
      introTemplate: introFields.introTemplate,
      intro: introFields.intro,
      enhancedImageUrl: nextEnhancedImageUrl,
      displayImageMode: nextDisplayImageMode
    });

    if (updateResult === 'not_found') return { ok: false, error: '没有找到这个商品' };
    if (updateResult === 'pending_review') return { ok: false, error: '审核中的商品不能修改，请先撤回审核' };
    if (updateResult === 'published') return { ok: false, error: '已发布商品需要先下架才能编辑' };
    if (updateResult === 'blocked') return { ok: false, error: '平台封禁中的商品不能编辑，请等待平台恢复' };

    await persistSandboxUsdPrice(
      merchant.merchantId,
      productId.data,
      parsed.data.price,
      parsed.data.shippingUsd
    );

    if (newlySavedImage && existing.imageUrl) {
      await deleteUploadedImage(existing.imageUrl);
    }
    if (existing.enhancedImageUrl && existing.enhancedImageUrl !== nextEnhancedImageUrl) {
      await deleteUploadedImage(existing.enhancedImageUrl);
    }

    let submitted = false;
    let warning: string | undefined;
    if (formData.get('intent') === 'submit') {
      const result = await submitProductForReview(productId.data, merchant.merchantId, merchant.userId);
      submitted = result.ok;
      if (!result.ok) warning = `修改已保存，但${reviewFailureMessage(result.reason)}`;
    }

    revalidatePath('/merchant/products');
    revalidatePath(`/merchant/products/${productId.data}/edit`);
    revalidatePath('/ops/products');
    revalidatePath(`/ops/products/${productId.data}`);
    revalidatePath(`/p/${encodeURIComponent(existing.slug)}`);
    return { ok: true, productId: productId.data, submitted, warning };
  } catch (error) {
    await deleteUploadedImage(newlySavedImage);
    console.error('Failed to update product', error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : '商品保存失败，请稍后重试'
    };
  }
}

export async function submitProductReviewAction(formData: FormData) {
  const merchant = await requireMerchant();
  const productId = z.string().min(1).safeParse(formData.get('id'));
  if (!productId.success) redirect('/merchant/products?error=invalid');

  const result = await submitProductForReview(productId.data, merchant.merchantId, merchant.userId);
  revalidatePath('/merchant/products');
  revalidatePath(`/merchant/products/${productId.data}/edit`);
  revalidatePath('/ops/products');
  revalidatePath(`/ops/products/${productId.data}`);
  if (!result.ok) redirect(`/merchant/products?error=${encodeURIComponent(reviewFailureMessage(result.reason))}`);
  redirect('/merchant/products?submitted=1');
}

export async function withdrawProductReviewAction(formData: FormData) {
  const merchant = await requireMerchant();
  const productId = z.string().min(1).safeParse(formData.get('id'));
  if (!productId.success) redirect('/merchant/products?error=invalid');

  const result = await withdrawProductReview(productId.data, merchant.merchantId, merchant.userId);
  revalidatePath('/merchant/products');
  revalidatePath(`/merchant/products/${productId.data}/edit`);
  revalidatePath('/ops/products');
  revalidatePath(`/ops/products/${productId.data}`);
  if (result !== 'withdrawn') redirect(`/merchant/products?error=${encodeURIComponent('审核撤回失败，请刷新后重试')}`);
  redirect('/merchant/products?withdrawn=1');
}

export async function updatePublishedStockAction(formData: FormData) {
  const merchant = await requireMerchant();
  const parsed = z.object({
    id: z.string().min(1),
    stock: z.coerce.number().int('库存必须是整数').min(0, '库存不能小于 0').max(10_000_000, '库存超出范围')
  }).safeParse({ id: formData.get('id'), stock: formData.get('stock') });
  if (!parsed.success) {
    redirect(`/merchant/products/${encodeURIComponent(String(formData.get('id') || ''))}/edit?error=stock`);
  }

  const result = await updatePublishedProductStock({
    id: parsed.data.id,
    merchantId: merchant.merchantId,
    stock: parsed.data.stock
  });
  const product = await getProductById(parsed.data.id, merchant.merchantId);
  revalidatePath('/merchant/products');
  revalidatePath(`/merchant/products/${parsed.data.id}/edit`);
  if (product) revalidatePath(`/p/${encodeURIComponent(product.slug)}`);
  if (result !== 'updated') {
    redirect(`/merchant/products/${encodeURIComponent(parsed.data.id)}/edit?error=stock`);
  }
  redirect(`/merchant/products/${encodeURIComponent(parsed.data.id)}/edit?stock=1`);
}

export async function takeProductOfflineAction(formData: FormData) {
  const merchant = await requireMerchant();
  const productId = z.string().min(1).safeParse(formData.get('id'));
  if (!productId.success) redirect('/merchant/products?error=invalid');

  const product = await getProductById(productId.data, merchant.merchantId);
  const result = await setProductOfflineForEdit(productId.data, merchant.merchantId);
  revalidatePath('/merchant/products');
  revalidatePath(`/merchant/products/${productId.data}/edit`);
  revalidatePath('/ops/products');
  if (product) revalidatePath(`/p/${encodeURIComponent(product.slug)}`);
  if (!result) redirect('/merchant/products?error=offline');
  redirect(`/merchant/products/${encodeURIComponent(productId.data)}/edit?offline=1`);
}

export async function deleteProductAction(formData: FormData) {
  const merchant = await requireMerchant();
  const productId = z.string().min(1).safeParse(formData.get('id'));
  if (!productId.success) redirect('/merchant/products?error=invalid');

  const result = await deleteProduct(productId.data, merchant.merchantId);
  revalidatePath('/merchant/products');
  revalidatePath('/ops/products');
  if (result.ok) {
    await deleteUploadedImage(result.imageUrl);
    await deleteUploadedImage(result.enhancedImageUrl);
    redirect('/merchant/products?deleted=1');
  }

  const message = result.reason === 'has_orders' || result.reason === 'previously_published'
    ? '商品已有订单或发布历史，只能归档保留，不能删除'
    : result.reason === 'pending_review'
      ? '审核中的商品不能删除，请先撤回审核'
      : result.reason === 'published'
        ? '已发布商品需要先下架'
        : result.reason === 'blocked'
          ? '平台封禁中的商品不能删除'
          : '没有找到这个商品';
  redirect(`/merchant/products?error=${encodeURIComponent(message)}`);
}

export async function markNotificationReadAction(formData: FormData) {
  const merchant = await requireMerchant();
  const id = z.string().min(1).safeParse(formData.get('id'));
  if (id.success) await markNotificationRead(merchant.merchantId, id.data);
  revalidatePath('/merchant/notifications');
  const requestedNext = formData.get('next');
  const next = typeof requestedNext === 'string' && requestedNext.startsWith('/merchant/')
    ? requestedNext
    : '/merchant/notifications';
  redirect(next);
}

export async function markAllNotificationsReadAction(formData: FormData) {
  const merchant = await requireMerchant();
  await markAllNotificationsRead(merchant.merchantId);
  revalidatePath('/merchant/notifications');
  const requestedNext = formData.get('next');
  const next = typeof requestedNext === 'string' && requestedNext.startsWith('/merchant/')
    ? requestedNext
    : '/merchant/notifications';
  redirect(next);
}
