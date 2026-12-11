'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireMerchant } from '@/lib/auth';
import {
  archiveRefundPolicy,
  archiveShippingTemplate,
  createRefundPolicy,
  createShippingTemplate,
  setDefaultRefundPolicy,
  setDefaultShippingTemplate,
  updateRefundPolicy,
  updateShippingTemplate,
  type ShippingRateType
} from '@/lib/shipping';

const settingsPath = '/merchant/settings/shipping';

function redirectWithError(message: string): never {
  redirect(`${settingsPath}?error=${encodeURIComponent(message)}`);
}

function parseMoney(value: FormDataEntryValue | null, label: string, required: boolean) {
  if (!required && (value === null || String(value).trim() === '')) return null;
  const parsed = z.coerce.number().min(0, `${label}不能小于 0`).max(1_000_000, `${label}超出范围`).safeParse(value);
  if (!parsed.success) redirectWithError(parsed.error.issues[0]?.message || `请检查${label}`);
  return Math.round(parsed.data * 100);
}

function parseShippingTemplate(formData: FormData) {
  const parsed = z.object({
    name: z.string().trim().min(1, '请填写模板名称').max(40, '模板名称不能超过 40 个字符'),
    rateType: z.enum(['flat', 'free', 'free_over'], {
      errorMap: () => ({ message: '请选择有效的运费规则' })
    })
  }).safeParse({
    name: formData.get('name'),
    rateType: formData.get('rateType')
  });

  if (!parsed.success) {
    redirectWithError(parsed.error.issues[0]?.message || '请检查运费模板');
  }

  const rateType = parsed.data.rateType as ShippingRateType;
  let feeCents = parseMoney(formData.get('fee'), '运费', rateType !== 'free') || 0;
  let freeOverCents = parseMoney(formData.get('freeOver'), '包邮门槛', rateType === 'free_over');

  if (rateType !== 'free' && feeCents <= 0) {
    redirectWithError('固定运费必须大于 0 元');
  }
  if (rateType === 'free') {
    feeCents = 0;
  }
  if (rateType !== 'free_over') {
    freeOverCents = null;
  }

  return {
    name: parsed.data.name,
    rateType,
    feeCents,
    freeOverCents
  };
}

export async function createShippingTemplateAction(formData: FormData) {
  const merchant = await requireMerchant();
  const input = parseShippingTemplate(formData);

  try {
    const id = await createShippingTemplate({ merchantId: merchant.merchantId, ...input });
    if (formData.get('makeDefault') === '1') {
      await setDefaultShippingTemplate(id, merchant.merchantId);
    }
  } catch (error) {
    console.error('Failed to create shipping template', error);
    redirectWithError('运费模板保存失败，请稍后重试');
  }

  revalidatePath(settingsPath);
  revalidatePath('/merchant/products');
  redirect(`${settingsPath}?saved=template`);
}

export async function updateShippingTemplateAction(formData: FormData) {
  const merchant = await requireMerchant();
  const id = z.string().trim().min(1).safeParse(formData.get('templateId'));
  if (!id.success) redirectWithError('运费模板无效');

  const input = parseShippingTemplate(formData);

  try {
    const updated = await updateShippingTemplate({
      id: id.data,
      merchantId: merchant.merchantId,
      ...input
    });
    if (!updated) redirectWithError('没有找到这个运费模板');
  } catch (error) {
    console.error('Failed to update shipping template', error);
    redirectWithError('运费模板更新失败，请稍后重试');
  }

  revalidatePath(settingsPath);
  revalidatePath('/merchant/products');
  redirect(`${settingsPath}?saved=template`);
}

export async function deleteShippingTemplateAction(formData: FormData) {
  const merchant = await requireMerchant();
  const id = z.string().trim().min(1).safeParse(formData.get('templateId'));
  if (!id.success) redirectWithError('运费模板无效');

  let result;
  try {
    result = await archiveShippingTemplate(id.data, merchant.merchantId);
  } catch (error) {
    console.error('Failed to archive shipping template', error);
    redirectWithError('运费模板删除失败，请稍后重试');
  }

  if (result === 'not_found') redirectWithError('没有找到这个运费模板');
  if (result === 'last_template') redirectWithError('至少需要保留一个运费模板');

  revalidatePath(settingsPath);
  revalidatePath('/merchant/products');
  redirect(`${settingsPath}?saved=shipping-deleted`);
}

export async function setDefaultShippingTemplateAction(formData: FormData) {
  const merchant = await requireMerchant();
  const id = z.string().trim().min(1).safeParse(formData.get('templateId'));
  if (!id.success) redirectWithError('运费模板无效');

  try {
    const updated = await setDefaultShippingTemplate(id.data, merchant.merchantId);
    if (!updated) redirectWithError('没有找到这个运费模板');
  } catch (error) {
    console.error('Failed to set default shipping template', error);
    redirectWithError('默认运费模板设置失败，请稍后重试');
  }

  revalidatePath(settingsPath);
  revalidatePath('/merchant/products');
  redirect(`${settingsPath}?saved=default`);
}

function parseRefundPolicy(formData: FormData) {
  const rawWindow = formData.get('returnWindowDays');
  const parsed = z.object({
    title: z.string().trim().min(1, '请填写退款政策标题').max(80, '标题不能超过 80 个字符'),
    content: z.string().trim().min(10, '退款政策正文至少需要 10 个字符').max(10_000, '退款政策正文过长'),
    returnWindowDays: z.union([
      z.null(),
      z.coerce.number().int('退货期限必须是整数').min(0, '退货期限不能小于 0').max(3650, '退货期限超出范围')
    ])
  }).safeParse({
    title: formData.get('title'),
    content: formData.get('content'),
    returnWindowDays: rawWindow === null || String(rawWindow).trim() === '' ? null : rawWindow
  });

  if (!parsed.success) {
    redirectWithError(parsed.error.issues[0]?.message || '请检查退款政策');
  }

  return parsed.data;
}

export async function createRefundPolicyAction(formData: FormData) {
  const merchant = await requireMerchant();
  const input = parseRefundPolicy(formData);

  try {
    const id = await createRefundPolicy({
      merchantId: merchant.merchantId,
      ...input
    });
    if (formData.get('makeDefault') === '1') {
      await setDefaultRefundPolicy(id, merchant.merchantId);
    }
  } catch (error) {
    console.error('Failed to create refund policy', error);
    redirectWithError('退款政策保存失败，请稍后重试');
  }

  revalidatePath(settingsPath);
  revalidatePath('/merchant/products');
  redirect(`${settingsPath}?saved=refund-created`);
}

export async function updateRefundPolicyAction(formData: FormData) {
  const merchant = await requireMerchant();
  const id = z.string().trim().min(1).safeParse(formData.get('policyId'));
  if (!id.success) redirectWithError('退款政策无效');

  const input = parseRefundPolicy(formData);

  try {
    const updated = await updateRefundPolicy({
      id: id.data,
      merchantId: merchant.merchantId,
      ...input
    });
    if (!updated) redirectWithError('没有找到这份退款政策');
  } catch (error) {
    console.error('Failed to update refund policy', error);
    redirectWithError('退款政策更新失败，请稍后重试');
  }

  revalidatePath(settingsPath);
  revalidatePath('/merchant/products');
  redirect(`${settingsPath}?saved=refund-updated`);
}

export async function deleteRefundPolicyAction(formData: FormData) {
  const merchant = await requireMerchant();
  const id = z.string().trim().min(1).safeParse(formData.get('policyId'));
  if (!id.success) redirectWithError('退款政策无效');

  let result;
  try {
    result = await archiveRefundPolicy(id.data, merchant.merchantId);
  } catch (error) {
    console.error('Failed to archive refund policy', error);
    redirectWithError('退款政策删除失败，请稍后重试');
  }

  if (result === 'not_found') redirectWithError('没有找到这份退款政策');

  revalidatePath(settingsPath);
  revalidatePath('/merchant/products');
  redirect(`${settingsPath}?saved=refund-deleted`);
}

export async function setDefaultRefundPolicyAction(formData: FormData) {
  const merchant = await requireMerchant();
  const id = z.string().trim().min(1).safeParse(formData.get('policyId'));
  if (!id.success) redirectWithError('退款政策无效');

  try {
    const updated = await setDefaultRefundPolicy(id.data, merchant.merchantId);
    if (!updated) redirectWithError('没有找到这份退款政策');
  } catch (error) {
    console.error('Failed to set default refund policy', error);
    redirectWithError('默认退款政策设置失败，请稍后重试');
  }

  revalidatePath(settingsPath);
  revalidatePath('/merchant/products');
  redirect(`${settingsPath}?saved=refund-default`);
}
