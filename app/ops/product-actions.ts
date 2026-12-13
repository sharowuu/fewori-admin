'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-auth';
import {
  approveProductReview,
  blockProduct,
  rejectProductReview,
  restoreBlockedProduct
} from '@/lib/product-moderation';

function productPath(productId: string) {
  return `/ops/products/${encodeURIComponent(productId)}`;
}

function revalidateProduct(productId: string, slug?: string) {
  revalidatePath('/ops');
  revalidatePath('/ops/products');
  revalidatePath(productPath(productId));
  revalidatePath('/merchant/products');
  revalidatePath(`/merchant/products/${productId}/edit`);
  revalidatePath('/merchant/notifications');
  // Slugs may contain non-Latin-1 characters (e.g. Chinese). Percent-encode them so
  // the internal redirect request header carrying revalidated tags stays a valid ByteString,
  // matching the percent-encoded pathname Next.js uses for implicit path tags.
  if (slug) revalidatePath(`/p/${encodeURIComponent(slug)}`);
}

export async function approveProductReviewAction(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    reviewId: z.string().min(1),
    productId: z.string().min(1).optional(),
    note: z.string().max(1000).optional()
  }).safeParse({
    reviewId: formData.get('reviewId'),
    productId: formData.get('productId') || undefined,
    note: formData.get('note') || undefined
  });
  if (!parsed.success) {
    const productId = String(formData.get('productId') || '');
    redirect(productId
      ? `${productPath(productId)}?error=${encodeURIComponent('审核参数无效')}`
      : `/ops/products?error=${encodeURIComponent('审核参数无效')}`);
  }

  const result = await approveProductReview(parsed.data.reviewId, admin.id, parsed.data.note);
  if (!result.ok) {
    const message = result.reason === 'not_pending'
      ? '这条审核记录已处理或已失效，请刷新后查看最新状态'
      : result.reason === 'invalid_snapshot'
        ? '审核快照不完整，暂时不能通过'
        : result.reason === 'kyc_required'
          ? '商家支付资质尚未通过或已失效，当前不能发布商品'
        : '没有找到这条审核记录';
    const destination = parsed.data.productId
      ? productPath(parsed.data.productId)
      : '/ops/products';
    redirect(`${destination}?error=${encodeURIComponent(message)}`);
  }

  revalidateProduct(result.productId, result.slug);
  redirect(`${productPath(result.productId)}?approved=1`);
}

export async function rejectProductReviewAction(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    reviewId: z.string().min(1),
    reason: z.string().trim().min(2, '请填写至少 2 个字符的驳回原因').max(1000, '驳回原因过长'),
    note: z.string().max(1000).optional()
  }).safeParse({
    reviewId: formData.get('reviewId'),
    reason: formData.get('reason'),
    note: formData.get('note') || undefined
  });
  if (!parsed.success) redirect(`/ops/products?error=${encodeURIComponent('请填写有效的审核参数和驳回原因')}`);

  const result = await rejectProductReview(
    parsed.data.reviewId,
    admin.id,
    parsed.data.reason,
    parsed.data.note
  );
  if (!result.ok) {
    const message = result.reason === 'not_pending'
      ? '这条审核记录已处理或已失效，请刷新后查看最新状态'
      : result.reason === 'invalid_reason'
        ? '驳回原因不能为空'
        : '没有找到这条审核记录';
    redirect(`/ops/products?error=${encodeURIComponent(message)}`);
  }

  revalidateProduct(result.productId, result.slug);
  redirect(`${productPath(result.productId)}?rejected=1`);
}

export async function blockProductAction(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    productId: z.string().min(1),
    reason: z.string().trim().min(2, '请填写至少 2 个字符的封禁原因').max(1000, '封禁原因过长')
  }).safeParse({
    productId: formData.get('productId'),
    reason: formData.get('reason')
  });
  if (!parsed.success) {
    const productId = String(formData.get('productId') || '');
    const target = productId
      ? `${productPath(productId)}?error=${encodeURIComponent('请填写有效的封禁原因')}`
      : `/ops/products?error=${encodeURIComponent('请填写有效的封禁原因')}`;
    redirect(target);
  }

  const result = await blockProduct(parsed.data.productId, admin.id, parsed.data.reason);
  if (result === 'not_found' || result === 'invalid_reason') {
    const message = result === 'invalid_reason' ? '封禁原因不能为空' : '没有找到这个商品';
    redirect(`${productPath(parsed.data.productId)}?error=${encodeURIComponent(message)}`);
  }
  if (result === 'already_blocked') {
    revalidateProduct(parsed.data.productId);
    redirect(productPath(parsed.data.productId));
  }

  revalidateProduct(parsed.data.productId);
  redirect(`${productPath(parsed.data.productId)}?blocked=1`);
}

export async function restoreProductAction(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({
    productId: z.string().min(1),
    reason: z.string().max(1000).optional()
  }).safeParse({
    productId: formData.get('productId'),
    reason: formData.get('reason') || undefined
  });
  if (!parsed.success) {
    const productId = String(formData.get('productId') || '');
    const target = productId
      ? `${productPath(productId)}?error=${encodeURIComponent('恢复参数无效')}`
      : `/ops/products?error=${encodeURIComponent('恢复参数无效')}`;
    redirect(target);
  }

  const result = await restoreBlockedProduct(parsed.data.productId, admin.id, parsed.data.reason);
  if (result === 'not_found') {
    redirect(`${productPath(parsed.data.productId)}?error=${encodeURIComponent('没有找到这个商品')}`);
  }
  if (result === 'not_blocked') {
    revalidateProduct(parsed.data.productId);
    redirect(productPath(parsed.data.productId));
  }

  revalidateProduct(parsed.data.productId);
  redirect(`${productPath(parsed.data.productId)}?restored=1`);
}
