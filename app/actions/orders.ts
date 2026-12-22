'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/admin-auth';
import { requireMerchant } from '@/lib/auth';
import { findBuyerByPhone, getCurrentBuyer, requireBuyer } from '@/lib/buyer-auth';
import {
  maskEmail,
  maskPhone,
  normalizeContactPhone,
  normalizeLookupEmail
} from '@/lib/phone';
import { z } from 'zod';
import {
  cancelAwaitingPaymentOrder,
  claimOrdersByEmail,
  claimOrdersByPhone,
  confirmOrderReceipt,
  createOrderFromProduct,
  getOrderById,
  getOrderByToken,
  listOrdersByEmail,
  listOrdersByPhone,
  listUnclaimedOrdersByEmail,
  listUnclaimedOrdersByPhone,
  markOrderPaid,
  shipOrder,
  type OrderSummary
} from '@/lib/orders';
import {
  applyDirectRefundRequest,
  decideDirectAfterSale,
  refreshMerchantDirectRefundForAdmin,
  refreshMerchantDirectRefundForMerchant,
  updateDirectOrderShipping
} from '@/lib/merchant-direct-after-sales';
import {
  getMerchantDirectOrder,
  reconcileMerchantDirectPaymentForMerchant,
  reviewMerchantDirectOrderForAdmin
} from '@/lib/merchant-direct-payments';
import { logStripeSandboxError } from '@/lib/stripe-sandbox';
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

const contactAccessSchema = z.object({
  contact: z.string().trim().min(1, '请输入手机号或邮箱').max(254, '输入过长'),
  verificationCode: z.string().trim().min(1, '请输入验证码').max(16, '验证码过长')
});

export type LookupOrdersResult =
  | { ok: true; orders: OrderSummary[]; maskedContact: string; contactKind: 'phone' | 'email' }
  | { ok: false; error: string };

export type ClaimPreviewResult =
  | { ok: true; orders: OrderSummary[]; maskedContact: string; contactKind: 'phone' | 'email' }
  | { ok: false; error: string };

export type ClaimOrdersActionResult =
  | { ok: true; claimedCount: number; maskedContact: string; contactKind: 'phone' | 'email' }
  | { ok: false; error: string };

function parseContactAccess(formData: FormData) {
  const rawContact =
    formData.get('contact') ??
    formData.get('customerPhone') ??
    formData.get('customerEmail');
  const parsed = contactAccessSchema.safeParse({
    contact: rawContact,
    verificationCode: formData.get('verificationCode')
  });

  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message || '请检查手机号/邮箱和验证码' };
  }

  if (!verifyTestCode(parsed.data.verificationCode)) {
    return { ok: false as const, error: '验证码不正确' };
  }

  const value = parsed.data.contact;
  if (value.includes('@')) {
    const email = normalizeLookupEmail(value);
    if (!email) return { ok: false as const, error: '请输入有效邮箱' };
    return {
      ok: true as const,
      kind: 'email' as const,
      email,
      maskedContact: maskEmail(email)
    };
  }

  const phoneE164 = normalizeContactPhone(value);
  if (!phoneE164) {
    return {
      ok: false as const,
      error: '请输入有效手机号：中国大陆 11 位，或带国家区号的海外号码（以 + 开头）'
    };
  }
  return {
    ok: true as const,
    kind: 'phone' as const,
    phoneE164,
    maskedContact: maskPhone(phoneE164)
  };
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
  const access = parseContactAccess(formData);
  if (!access.ok) return access;

  try {
    if (access.kind === 'email') {
      const orders = await listOrdersByEmail(access.email);
      return { ok: true, orders, maskedContact: access.maskedContact, contactKind: 'email' };
    }
    const orders = await listOrdersByPhone(access.phoneE164);
    return { ok: true, orders, maskedContact: access.maskedContact, contactKind: 'phone' };
  } catch (error) {
    console.error('Failed to look up orders', error);
    return { ok: false, error: '订单查询失败，请稍后重试' };
  }
}

export async function prepareClaimOrdersAction(formData: FormData): Promise<ClaimPreviewResult> {
  const buyer = await requireBuyer();
  const access = parseContactAccess(formData);
  if (!access.ok) return access;

  try {
    if (access.kind === 'email') {
      const buyerEmail = normalizeLookupEmail(buyer.email);
      if (!buyerEmail || buyerEmail !== access.email) {
        return { ok: false, error: '只能用与当前买家账号一致的邮箱关联订单' };
      }
      const orders = await listUnclaimedOrdersByEmail(access.email);
      return { ok: true, orders, maskedContact: access.maskedContact, contactKind: 'email' };
    }

    if (buyer.phoneE164 && buyer.phoneE164 !== access.phoneE164) {
      return { ok: false, error: '当前买家账号已经绑定其他手机号' };
    }

    const existingBuyer = await findBuyerByPhone(access.phoneE164);
    if (existingBuyer && String(existingBuyer.id) !== buyer.id) {
      return { ok: false, error: '该手机号已经绑定其他买家账号' };
    }

    const orders = await listUnclaimedOrdersByPhone(access.phoneE164);
    return { ok: true, orders, maskedContact: access.maskedContact, contactKind: 'phone' };
  } catch (error) {
    console.error('Failed to prepare order claim', error);
    return { ok: false, error: '查询可关联订单失败，请稍后重试' };
  }
}

export async function claimOrdersAction(formData: FormData): Promise<ClaimOrdersActionResult> {
  const buyer = await requireBuyer();
  const access = parseContactAccess(formData);
  if (!access.ok) return access;

  try {
    const result = access.kind === 'email'
      ? await claimOrdersByEmail(buyer.id, access.email)
      : await claimOrdersByPhone(buyer.id, access.phoneE164);
    if (!result.ok) return result;

    revalidatePath('/account');
    revalidatePath('/account/orders');
    revalidatePath('/account/claim-orders');
    return {
      ok: true,
      claimedCount: result.claimedCount,
      maskedContact: access.maskedContact,
      contactKind: access.kind
    };
  } catch (error) {
    console.error('Failed to claim guest orders', error);
    return { ok: false, error: '关联订单失败，请稍后重试' };
  }
}

export async function cancelOrderAction(formData: FormData) {
  const token = z.string().min(1).safeParse(formData.get('token'));
  if (!token.success) redirect('/');

  const buyer = await getCurrentBuyer();
  const result = await cancelAwaitingPaymentOrder({
    token: token.data,
    buyerId: buyer?.id || null
  });

  if (!result.ok) {
    redirect('/order/' + token.data + '?error=' + encodeURIComponent(result.error));
  }

  revalidatePath('/order/' + token.data);
  revalidatePath('/merchant/orders');
  revalidatePath('/account/orders');
  redirect('/order/' + token.data + '?cancelled=1');
}

export async function mockPayOrderAction(formData: FormData) {
  const token = z.string().min(1).safeParse(formData.get('token'));
  if (!token.success) redirect('/merchant/orders');

  const result = await markOrderPaid(token.data);
  if (!result.ok) {
    redirect('/order/' + token.data + '?error=' + encodeURIComponent(result.error));
  }

  revalidatePath('/order/' + token.data);
  revalidatePath('/merchant/orders');
  revalidatePath('/merchant/products');
  redirect('/order/' + token.data + '?paid=1');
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
    redirect('/merchant/orders?error=' + encodeURIComponent(parsed.error.issues[0]?.message || '请检查发货信息'));
  }

  const result = await shipOrder({ ...parsed.data, merchantId: merchant.merchantId });
  if (!result.ok) {
    redirect('/merchant/orders/' + parsed.data.orderId + '?error=' + encodeURIComponent(result.error));
  }

  revalidatePath('/merchant/orders');
  revalidatePath('/merchant/orders/' + parsed.data.orderId);
  revalidatePath('/merchant/products');
  redirect('/merchant/orders/' + parsed.data.orderId + '?shipped=1');
}


export async function confirmOrderReceiptAction(formData: FormData) {
  const token = z.string().min(1).safeParse(formData.get('token'));
  if (!token.success) redirect('/');

  const result = await confirmOrderReceipt(token.data);
  if (!result.ok) {
    redirect('/order/' + token.data + '?error=' + encodeURIComponent(result.error));
  }

  revalidatePath('/order/' + token.data);
  revalidatePath('/account');
  revalidatePath('/account/orders');
  revalidatePath('/merchant/orders');
  redirect('/order/' + token.data + '?confirmed=1');
}

function reconcileMessage(result: 'paid' | 'expired' | 'waiting' | 'not_applicable') {
  if (result === 'paid') return '已核验到付款完成';
  if (result === 'expired') return '已核验到收银台过期，订单已关闭并释放库存';
  if (result === 'waiting') return '尚未核验到最终付款结果，订单仍待核对';
  return '当前订单不是商家直收付款，或无法补查';
}

export async function merchantReconcileDirectPaymentAction(formData: FormData) {
  const merchant = await requireMerchant();
  const orderId = z.string().trim().min(1).safeParse(formData.get('orderId'));
  if (!orderId.success) redirect('/merchant/orders');

  let message = '';
  let error = '';
  try {
    const result = await reconcileMerchantDirectPaymentForMerchant(orderId.data, merchant.merchantId);
    message = reconcileMessage(result);
    if (result === 'not_applicable') error = message;
  } catch (e) {
    logStripeSandboxError('merchant_direct_reconcile', e);
    error = e instanceof Error ? e.message : '补查失败，请稍后再试';
  }

  revalidatePath('/merchant/orders/' + orderId.data);
  revalidatePath('/merchant/orders');
  const order = await getOrderById(orderId.data, merchant.merchantId);
  if (order) revalidatePath('/order/' + order.publicToken);
  const q = error
    ? 'error=' + encodeURIComponent(error)
    : 'reconciled=1&note=' + encodeURIComponent(message);
  redirect('/merchant/orders/' + orderId.data + '?' + q);
}

export async function adminReconcileDirectPaymentAction(formData: FormData) {
  await requireAdmin();
  const orderId = z.string().trim().min(1).safeParse(formData.get('orderId'));
  const token = z.string().trim().min(1).safeParse(formData.get('token'));
  if (!orderId.success && !token.success) redirect('/ops');

  let resolvedToken = token.success ? token.data : '';
  let resolvedOrderId = orderId.success ? orderId.data : '';
  if (!resolvedToken && resolvedOrderId) {
    const { getDatabase, queryOne } = await import('@/lib/db');
    const db = await getDatabase();
    const row = queryOne(db, 'SELECT public_token FROM orders WHERE id = ? LIMIT 1', [resolvedOrderId]);
    resolvedToken = row ? String(row.public_token) : '';
  }
  if (!resolvedOrderId && resolvedToken) {
    const order = await getOrderByToken(resolvedToken);
    resolvedOrderId = order?.id || '';
  }
  if (!resolvedOrderId || !resolvedToken) redirect('/ops');

  let message = '';
  let error = '';
  try {
    // mode is informational for UI; review handles both bound and unbound sessions.
    void formData.get('mode');
    const reviewed = await reviewMerchantDirectOrderForAdmin(resolvedOrderId);
    if (!reviewed.ok) {
      error = reviewed.error;
    } else {
      message = reviewed.message;
      if (reviewed.result === 'not_applicable') error = reviewed.message;
    }
  } catch (e) {
    logStripeSandboxError('admin_direct_reconcile', e);
    error = e instanceof Error ? e.message : '补查失败，请稍后再试';
  }

  revalidatePath('/order/' + resolvedToken);
  revalidatePath('/merchant/orders');
  const q = error
    ? 'error=' + encodeURIComponent(error)
    : 'reconciled=1&note=' + encodeURIComponent(message);
  redirect('/order/' + resolvedToken + '?' + q);
}


const refundRequestSchema = z.object({
  orderId: z.string().trim().min(1),
  token: z.string().trim().min(1),
  reason: z.string().trim().max(500).optional(),
  reasonCode: z.string().trim().max(100).optional(),
  note: z.string().trim().max(500).optional(),
  kind: z.enum(['refund', 'return']).optional()
});

export async function applyDirectRefundRequestAction(formData: FormData) {
  const buyer = await getCurrentBuyer();
  const parsed = refundRequestSchema.safeParse({
    orderId: formData.get('orderId'),
    token: formData.get('token'),
    reason: formData.get('reason') || undefined,
    reasonCode: formData.get('reasonCode') || undefined,
    note: formData.get('note') || undefined,
    kind: formData.get('kind') || 'refund'
  });
  if (!parsed.success) {
    const token = String(formData.get('token') || '');
    redirect('/order/' + token + '/return?error=' + encodeURIComponent(parsed.error.issues[0]?.message || '请检查售后信息'));
  }

  const reasonBase = (parsed.data.reasonCode || parsed.data.reason || '').trim();
  const note = (parsed.data.note || '').trim();
  const reason = note && reasonBase
    ? `${reasonBase}：${note}`.slice(0, 500)
    : (reasonBase || note);
  if (reason.length < 2) {
    redirect('/order/' + parsed.data.token + '/return?error=' + encodeURIComponent('请选择原因'));
  }

  // Buyer never chooses the amount: ignore any amount in the form and always
  // request the remaining refundable amount computed on the server.
  const order = await getOrderByToken(parsed.data.token);
  const direct = order && order.id === parsed.data.orderId
    ? await getMerchantDirectOrder(order.id)
    : null;
  if (!order || !direct) {
    redirect('/order/' + parsed.data.token + '/return?error=' + encodeURIComponent('订单不可用'));
  }
  const amountCents = Math.max(0, Number(order.totalCents) - Number(direct.refunded_cents || 0));

  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
    redirect('/order/' + parsed.data.token + '/return?error=' + encodeURIComponent('没有可申请的退款金额'));
  }

  const result = await applyDirectRefundRequest({
    orderId: parsed.data.orderId,
    amountCents,
    reason,
    kind: parsed.data.kind || 'refund',
    token: parsed.data.token,
    buyerId: buyer?.id || null
  });
  if (!result.ok) {
    redirect('/order/' + parsed.data.token + '/return?error=' + encodeURIComponent(result.error));
  }
  revalidatePath('/order/' + parsed.data.token);
  revalidatePath('/merchant/orders/' + parsed.data.orderId);
  revalidatePath('/merchant/notifications');
  redirect('/order/' + parsed.data.token + '?aftersale=1');
}

const decideSchema = z.object({
  requestId: z.string().trim().min(1),
  orderId: z.string().trim().min(1),
  approve: z.enum(['1', '0']),
  reason: z.string().trim().max(500).optional()
});

export async function merchantDecideAfterSaleAction(formData: FormData) {
  const merchant = await requireMerchant();
  const parsed = decideSchema.safeParse({
    requestId: formData.get('requestId'),
    orderId: formData.get('orderId'),
    approve: formData.get('approve'),
    reason: formData.get('reason') || undefined
  });
  if (!parsed.success) {
    redirect('/merchant/orders/' + String(formData.get('orderId') || '') + '?error=' + encodeURIComponent(parsed.error.issues[0]?.message || '请检查处理信息'));
  }
  const result = await decideDirectAfterSale({
    requestId: parsed.data.requestId,
    approve: parsed.data.approve === '1',
    reason: parsed.data.reason,
    actor: { role: 'merchant', id: merchant.userId || merchant.merchantId, merchantId: merchant.merchantId }
  });
  if (!result.ok) {
    redirect('/merchant/orders/' + parsed.data.orderId + '?error=' + encodeURIComponent(result.error));
  }
  const order = await getOrderById(parsed.data.orderId, merchant.merchantId);
  revalidatePath('/merchant/orders/' + parsed.data.orderId);
  if (order) revalidatePath('/order/' + order.publicToken);
  redirect('/merchant/orders/' + parsed.data.orderId + '?aftersale=1');
}

export async function adminDecideAfterSaleAction(formData: FormData) {
  const admin = await requireAdmin();
  const parsed = decideSchema.safeParse({
    requestId: formData.get('requestId'),
    orderId: formData.get('orderId'),
    approve: formData.get('approve'),
    reason: formData.get('reason') || undefined
  });
  const token = String(formData.get('token') || '');
  if (!parsed.success) {
    redirect('/order/' + token + '?error=' + encodeURIComponent(parsed.error.issues[0]?.message || '请检查处理信息'));
  }
  const result = await decideDirectAfterSale({
    requestId: parsed.data.requestId,
    approve: parsed.data.approve === '1',
    reason: parsed.data.reason,
    actor: { role: 'admin', id: admin.id }
  });
  if (!result.ok) {
    redirect('/order/' + token + '?error=' + encodeURIComponent(result.error));
  }
  revalidatePath('/order/' + token);
  revalidatePath('/merchant/orders/' + parsed.data.orderId);
  redirect('/order/' + token + '?aftersale=1');
}

export async function merchantRefreshDirectRefundAction(formData: FormData) {
  const merchant = await requireMerchant();
  const orderId = z.string().trim().min(1).safeParse(formData.get('orderId'));
  if (!orderId.success) redirect('/merchant/orders');
  const result = await refreshMerchantDirectRefundForMerchant(orderId.data, merchant.merchantId);
  revalidatePath('/merchant/orders/' + orderId.data);
  const order = await getOrderById(orderId.data, merchant.merchantId);
  if (order) revalidatePath('/order/' + order.publicToken);
  if (!result.ok) {
    redirect('/merchant/orders/' + orderId.data + '?error=' + encodeURIComponent(result.error));
  }
  const note =
    result.result === 'refunded' ? '已从 Stripe 确认全额退款'
      : result.result === 'partial' ? '已从 Stripe 读回部分退款'
        : result.result === 'pending_fee' ? '退款无新增；手续费仍待核对'
          : 'Stripe 暂无退款记录';
  redirect('/merchant/orders/' + orderId.data + '?reconciled=1&note=' + encodeURIComponent(note));
}

export async function adminRefreshDirectRefundAction(formData: FormData) {
  await requireAdmin();
  const orderId = z.string().trim().min(1).safeParse(formData.get('orderId'));
  const token = z.string().trim().min(1).safeParse(formData.get('token'));
  if (!orderId.success || !token.success) redirect('/ops');
  const result = await refreshMerchantDirectRefundForAdmin(orderId.data);
  revalidatePath('/order/' + token.data);
  if (!result.ok) {
    redirect('/order/' + token.data + '?error=' + encodeURIComponent(result.error));
  }
  const note =
    result.result === 'refunded' ? '已从 Stripe 确认全额退款'
      : result.result === 'partial' ? '已从 Stripe 读回部分退款'
        : result.result === 'pending_fee' ? '退款无新增；手续费仍待核对'
          : 'Stripe 暂无退款记录';
  redirect('/order/' + token.data + '?reconciled=1&note=' + encodeURIComponent(note));
}

export async function updateShippingAction(formData: FormData) {
  const merchant = await requireMerchant();
  const parsed = shippingSchema.safeParse({
    orderId: formData.get('orderId'),
    carrier: formData.get('carrier'),
    trackingNumber: formData.get('trackingNumber')
  });
  if (!parsed.success) {
    redirect('/merchant/orders/' + String(formData.get('orderId') || '') + '?error=' + encodeURIComponent(parsed.error.issues[0]?.message || '请检查物流信息'));
  }
  const result = await updateDirectOrderShipping({
    ...parsed.data,
    merchantId: merchant.merchantId
  });
  if (!result.ok) {
    redirect('/merchant/orders/' + parsed.data.orderId + '?error=' + encodeURIComponent(result.error));
  }
  revalidatePath('/merchant/orders/' + parsed.data.orderId);
  const order = await getOrderById(parsed.data.orderId, merchant.merchantId);
  if (order) revalidatePath('/order/' + order.publicToken);
  redirect('/merchant/orders/' + parsed.data.orderId + '?shipped=1');
}
