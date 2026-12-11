'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireMerchant } from '@/lib/auth';
import { findBuyerByPhone, getCurrentBuyer, requireBuyer } from '@/lib/buyer-auth';
import { maskPhone, normalizeChinaPhone } from '@/lib/phone';
import { z } from 'zod';
import {
  claimOrdersByPhone,
  confirmOrderReceipt,
  createOrderFromProduct,
  listOrdersByPhone,
  listUnclaimedOrdersByPhone,
  markOrderPaid,
  shipOrder,
  type OrderSummary
} from '@/lib/orders';
import { verifyTestCode } from '@/lib/test-verification';

export type CreateOrderResult =
  | { ok: true; token: string }
  | { ok: false; error: string };

const checkoutSchema = z.object({
  productSlug: z.string().trim().min(1, '商品信息无效'),
  customerEmail: z.string().trim().email('请填写有效邮箱'),
  customerName: z.string().trim().min(1, '请填写收货人姓名').max(80, '姓名过长'),
  customerPhone: z.string().trim().min(5, '请填写有效电话').max(30, '电话过长'),
  shippingCountry: z.string().trim().min(1, '请填写国家/地区').max(60, '国家/地区过长'),
  shippingProvince: z.string().trim().min(1, '请填写省/州').max(60, '省/州过长'),
  shippingCity: z.string().trim().min(1, '请填写城市').max(60, '城市过长'),
  shippingAddress: z.string().trim().min(1, '请填写详细地址').max(300, '地址过长'),
  shippingPostal: z.string().trim().max(20, '邮编过长').optional()
});

const phoneAccessSchema = z.object({
  customerPhone: z.string().trim().min(1, '请输入手机号').max(30, '手机号过长'),
  verificationCode: z.string().trim().min(1, '请输入验证码').max(16, '验证码过长')
});

export type LookupOrdersResult =
  | { ok: true; orders: OrderSummary[]; maskedPhone: string }
  | { ok: false; error: string };

export type ClaimPreviewResult =
  | { ok: true; orders: OrderSummary[]; maskedPhone: string }
  | { ok: false; error: string };

export type ClaimOrdersActionResult =
  | { ok: true; claimedCount: number; maskedPhone: string }
  | { ok: false; error: string };

function parsePhoneAccess(formData: FormData) {
  const parsed = phoneAccessSchema.safeParse({
    customerPhone: formData.get('customerPhone'),
    verificationCode: formData.get('verificationCode')
  });

  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || '请检查手机号和验证码' };
  }

  const phoneE164 = normalizeChinaPhone(parsed.data.customerPhone);
  if (!phoneE164) {
    return { ok: false as const, error: '请输入有效的中国大陆 11 位手机号' };
  }
  if (!verifyTestCode(parsed.data.verificationCode)) {
    return { ok: false as const, error: '验证码不正确' };
  }

  return { ok: true as const, phoneE164, maskedPhone: maskPhone(phoneE164) };
}

export async function createOrderAction(formData: FormData): Promise<CreateOrderResult> {
  const buyer = await getCurrentBuyer();
  const parsed = checkoutSchema.safeParse({
    productSlug: formData.get('productSlug'),
    customerEmail: formData.get('customerEmail'),
    customerName: formData.get('customerName'),
    customerPhone: formData.get('customerPhone'),
    shippingCountry: formData.get('shippingCountry'),
    shippingProvince: formData.get('shippingProvince'),
    shippingCity: formData.get('shippingCity'),
    shippingAddress: formData.get('shippingAddress'),
    shippingPostal: formData.get('shippingPostal')
  });

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || '请检查收货信息'
    };
  }

  try {
    const order = await createOrderFromProduct({ ...parsed.data, buyerId: buyer?.id || null });
    revalidatePath('/merchant/orders');
    return { ok: true, token: order.publicToken };
  } catch (error) {
    console.error('Failed to create order', error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : '订单创建失败，请稍后重试'
    };
  }
}

export async function lookupOrdersAction(formData: FormData): Promise<LookupOrdersResult> {
  const access = parsePhoneAccess(formData);
  if (!access.ok) return access;

  try {
    const orders = await listOrdersByPhone(access.phoneE164);
    return { ok: true, orders, maskedPhone: access.maskedPhone };
  } catch (error) {
    console.error('Failed to look up orders by phone', error);
    return { ok: false, error: '订单查询失败，请稍后重试' };
  }
}

export async function prepareClaimOrdersAction(formData: FormData): Promise<ClaimPreviewResult> {
  const buyer = await requireBuyer();
  const access = parsePhoneAccess(formData);
  if (!access.ok) return access;

  if (buyer.phoneE164 && buyer.phoneE164 !== access.phoneE164) {
    return { ok: false, error: '当前买家账号已经绑定其他手机号' };
  }

  try {
    const existingBuyer = await findBuyerByPhone(access.phoneE164);
    if (existingBuyer && String(existingBuyer.id) !== buyer.id) {
      return { ok: false, error: '该手机号已经绑定其他买家账号' };
    }

    const orders = await listUnclaimedOrdersByPhone(access.phoneE164);
    return { ok: true, orders, maskedPhone: access.maskedPhone };
  } catch (error) {
    console.error('Failed to prepare order claim', error);
    return { ok: false, error: '查询可关联订单失败，请稍后重试' };
  }
}

export async function claimOrdersAction(formData: FormData): Promise<ClaimOrdersActionResult> {
  const buyer = await requireBuyer();
  const access = parsePhoneAccess(formData);
  if (!access.ok) return access;

  try {
    const result = await claimOrdersByPhone(buyer.id, access.phoneE164);
    if (!result.ok) return result;

    revalidatePath('/account');
    revalidatePath('/account/orders');
    revalidatePath('/account/claim-orders');
    return { ok: true, claimedCount: result.claimedCount, maskedPhone: access.maskedPhone };
  } catch (error) {
    console.error('Failed to claim guest orders', error);
    return { ok: false, error: '关联订单失败，请稍后重试' };
  }
}

export async function mockPayOrderAction(formData: FormData) {
  const token = z.string().min(1).safeParse(formData.get('token'));
  if (!token.success) redirect('/merchant/orders');

  const result = await markOrderPaid(token.data);
  if (!result.ok) {
    redirect(`/order/${token.data}?error=${encodeURIComponent(result.error)}`);
  }

  revalidatePath(`/order/${token.data}`);
  revalidatePath('/merchant/orders');
  revalidatePath('/merchant/products');
  redirect(`/order/${token.data}?paid=1`);
}


const shippingSchema = z.object({
  orderId: z.string().trim().min(1, '订单无效'),
  carrier: z.string().trim().min(1, '请填写物流公司').max(80, '物流公司名称过长'),
  trackingNumber: z.string().trim().min(1, '请填写物流单号').max(120, '物流单号过长')
});

export async function shipOrderAction(formData: FormData) {
  const merchant = await requireMerchant();
  const parsed = shippingSchema.safeParse({
    orderId: formData.get('orderId'),
    carrier: formData.get('carrier'),
    trackingNumber: formData.get('trackingNumber')
  });

  if (!parsed.success) {
    redirect(`/merchant/orders?error=${encodeURIComponent(parsed.error.issues[0]?.message || '请检查发货信息')}`);
  }

  const result = await shipOrder({ ...parsed.data, merchantId: merchant.merchantId });
  if (!result.ok) {
    redirect(`/merchant/orders/${parsed.data.orderId}?error=${encodeURIComponent(result.error)}`);
  }

  revalidatePath('/merchant/orders');
  revalidatePath(`/merchant/orders/${parsed.data.orderId}`);
  revalidatePath('/merchant/products');
  redirect(`/merchant/orders/${parsed.data.orderId}?shipped=1`);
}


export async function confirmOrderReceiptAction(formData: FormData) {
  const token = z.string().min(1).safeParse(formData.get('token'));
  if (!token.success) redirect('/');

  const result = await confirmOrderReceipt(token.data);
  if (!result.ok) {
    redirect(`/order/${token.data}?error=${encodeURIComponent(result.error)}`);
  }

  revalidatePath(`/order/${token.data}`);
  revalidatePath('/account');
  revalidatePath('/account/orders');
  revalidatePath('/merchant/orders');
  redirect(`/order/${token.data}?confirmed=1`);
}
