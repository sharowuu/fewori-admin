import { randomBytes, randomUUID } from 'node:crypto';
import { getDatabase, persistDatabase, queryAll, queryOne, writeDatabase } from './db';
import { normalizeContactPhone, normalizeLookupEmail } from './phone';
import { DEMO_MERCHANT_ID, getPublishedProductBySlug, getMerchantTradingStatus } from './products';
import { getApprovedProductOfferDetails } from './product-moderation';
import { calculateOrderSplit, insertOrderPaymentEvents } from './finance';
import { preparePlatformOrder, insertPlatformOrder, platformPaymentsEnabled } from './platform-payments';
import { merchantDirectEnabled } from './merchant-direct-config';
import { prepareMerchantDirectOrder, insertMerchantDirectOrder, getMerchantDirectOrder } from './merchant-direct-payments';

export type OrderStatus = 'awaiting_payment' | 'paid' | 'cancelled' | 'refunded';

export type Order = {
  id: string;
  merchantId: string;
  buyerId: string | null;
  orderNumber: string;
  publicToken: string;
  productId: string;
  productTitle: string;
  productImageUrl: string | null;
  quantity: number;
  unitPriceCents: number;
  subtotalCents: number;
  shippingCents: number;
  totalCents: number;
  currency: string;
  platformFeeCents: number;
  paymentFeeCents: number;
  merchantNetCents: number;
  paidAt: string | null;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  customerPhoneE164: string | null;
  shippingCountry: string;
  shippingProvince: string;
  shippingCity: string;
  shippingAddress: string;
  shippingPostal: string | null;
  status: OrderStatus;
  fulfillmentStatus: 'unfulfilled' | 'fulfilled';
  carrier: string | null;
  trackingNumber: string | null;
  shippedAt: string | null;
  confirmedAt: string | null;
  settlementAvailableAt: string | null;
  claimedAt: string | null;
  shippingTemplateId: string | null;
  shippingTemplateName: string | null;
  shippingRuleSnapshot: string | null;
  refundPolicySnapshot: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OrderSummary = {
  orderNumber: string;
  publicToken: string;
  productTitle: string;
  productImageUrl: string | null;
  quantity: number;
  totalCents: number;
  currency: string;
  status: OrderStatus;
  fulfillmentStatus: 'unfulfilled' | 'fulfilled';
  carrier: string | null;
  trackingNumber: string | null;
  shippedAt: string | null;
  createdAt: string;
};

function mapOrderSummary(row: Record<string, unknown>): OrderSummary {
  return {
    orderNumber: String(row.order_number),
    publicToken: String(row.public_token),
    productTitle: String(row.product_title),
    productImageUrl: row.product_image_url ? String(row.product_image_url) : null,
    quantity: Number(row.quantity),
    totalCents: Number(row.total_cents),
    currency: String(row.currency || 'CNY'),
    status: String(row.status) as OrderStatus,
    fulfillmentStatus: String(row.fulfillment_status || 'unfulfilled') as 'unfulfilled' | 'fulfilled',
    carrier: row.carrier ? String(row.carrier) : null,
    trackingNumber: row.tracking_number ? String(row.tracking_number) : null,
    shippedAt: row.shipped_at ? String(row.shipped_at) : null,
    createdAt: String(row.created_at)
  };
}

function mapOrder(row: Record<string, unknown>): Order {
  return {
    id: String(row.id),
    merchantId: String(row.merchant_id),
    buyerId: row.buyer_id ? String(row.buyer_id) : null,
    orderNumber: String(row.order_number),
    publicToken: String(row.public_token),
    productId: String(row.product_id),
    productTitle: String(row.product_title),
    productImageUrl: row.product_image_url ? String(row.product_image_url) : null,
    quantity: Number(row.quantity),
    unitPriceCents: Number(row.unit_price_cents),
    subtotalCents: Number(row.subtotal_cents),
    shippingCents: Number(row.shipping_cents),
    totalCents: Number(row.total_cents),
    currency: String(row.currency || 'CNY'),
    platformFeeCents: Number(row.platform_fee_cents || 0),
    paymentFeeCents: Number(row.payment_fee_cents || 0),
    merchantNetCents: Number(row.merchant_net_cents || 0),
    paidAt: row.paid_at ? String(row.paid_at) : null,
    customerEmail: String(row.customer_email),
    customerName: String(row.customer_name),
    customerPhone: String(row.customer_phone),
    customerPhoneE164: row.customer_phone_e164 ? String(row.customer_phone_e164) : null,
    shippingCountry: String(row.shipping_country),
    shippingProvince: String(row.shipping_province),
    shippingCity: String(row.shipping_city),
    shippingAddress: String(row.shipping_address),
    shippingPostal: row.shipping_postal ? String(row.shipping_postal) : null,
    status: String(row.status) as OrderStatus,
    fulfillmentStatus: String(row.fulfillment_status || 'unfulfilled') as 'unfulfilled' | 'fulfilled',
    carrier: row.carrier ? String(row.carrier) : null,
    trackingNumber: row.tracking_number ? String(row.tracking_number) : null,
    shippedAt: row.shipped_at ? String(row.shipped_at) : null,
    confirmedAt: row.confirmed_at ? String(row.confirmed_at) : null,
    settlementAvailableAt: row.settlement_available_at ? String(row.settlement_available_at) : null,
    claimedAt: row.claimed_at ? String(row.claimed_at) : null,
    shippingTemplateId: row.shipping_template_id ? String(row.shipping_template_id) : null,
    shippingTemplateName: row.shipping_template_name ? String(row.shipping_template_name) : null,
    shippingRuleSnapshot: row.shipping_rule_snapshot ? String(row.shipping_rule_snapshot) : null,
    refundPolicySnapshot: row.refund_policy_snapshot ? String(row.refund_policy_snapshot) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

export async function createOrderFromProduct(input: {
  buyerId?: string | null;
  productSlug: string;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  customerPhoneE164?: string;
  shippingCountry: string;
  shippingProvince: string;
  shippingCity: string;
  shippingAddress: string;
  shippingPostal?: string;
}) {
  const product = await getPublishedProductBySlug(input.productSlug);
  if (!product) throw new Error('商品页不可用');
  if (product.stock <= 0) throw new Error('商品暂时缺货');
  const tradingStatus = await getMerchantTradingStatus(product.merchantId);
  if (tradingStatus !== 'active') throw new Error('该商家已被暂停，暂时不能购买');
  const customerPhoneE164 = normalizeContactPhone(input.customerPhoneE164 || input.customerPhone);
  if (!customerPhoneE164) throw new Error('请填写有效手机号：中国大陆 11 位，或带国家区号的海外号码（以 + 开头）');

  const merchantId = product.merchantId;
  const database = await getDatabase();
  const id = `ord_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
  const token = randomUUID().replaceAll('-', '');
  const date = new Date();
  const datePart = date.toISOString().slice(0, 10).replaceAll('-', '');
  const orderNumber = `MR-${datePart}-${randomBytes(2).toString('hex').toUpperCase()}`;
  const quantity = 1;
  const directMode = merchantDirectEnabled();
  const direct = directMode ? await prepareMerchantDirectOrder(product.id, merchantId) : null;
  const platform = directMode ? null : await preparePlatformOrder(product.id, merchantId);
  const usdQuote = direct ?? platform;
  if (platformPaymentsEnabled() && !usdQuote) throw new Error('请商家先配置明确的 USD 沙箱售价');
  const subtotalCents = usdQuote ? usdQuote.subtotal : product.priceCents * quantity;
  const offer = await getApprovedProductOfferDetails(product, subtotalCents);
  const shippingCents = usdQuote ? usdQuote.shipping : offer.shippingCents;
  const totalCents = subtotalCents + shippingCents;
  const now = date.toISOString();
  const shippingName = usdQuote ? 'USD 沙箱运费' : offer.shippingTemplate.name;
  const shippingRuleSnapshot = JSON.stringify({
    templateId: offer.shippingTemplate.id,
    name: shippingName,
    currency: usdQuote ? 'USD' : 'CNY',
    rateType: usdQuote ? 'flat' : offer.shippingTemplate.rateType,
    feeCents: usdQuote ? shippingCents : offer.shippingTemplate.feeCents,
    freeOverCents: usdQuote ? null : offer.shippingTemplate.freeOverCents,
    subtotalCents,
    shippingCents,
    description: usdQuote ? '独立 USD 沙箱运费' : offer.shippingDescription,
    capturedAt: now
  });
  const refundPolicySnapshot = JSON.stringify({
    policyId: offer.refundPolicy.id,
    title: offer.refundPolicy.title,
    content: offer.refundPolicy.content,
    returnWindowDays: offer.refundPolicy.returnWindowDays,
    isConfigured: offer.refundPolicy.isConfigured,
    capturedAt: now
  });

  database.run('BEGIN');
  try {
    database.run(`
      INSERT INTO orders (
        id, merchant_id, order_number, public_token, product_id,
        product_title, product_image_url, quantity, unit_price_cents,
        subtotal_cents, shipping_cents, total_cents, buyer_id, customer_email,
        customer_name, customer_phone, customer_phone_e164, shipping_country, shipping_province,
        shipping_city, shipping_address, shipping_postal, shipping_template_id,
        shipping_template_name, shipping_rule_snapshot, refund_policy_snapshot, status,
        claimed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_payment', ?, ?, ?)
    `, [
      id,
      merchantId,
      orderNumber,
      token,
      product.id,
      product.title,
      product.imageUrl,
      quantity,
      usdQuote ? usdQuote.subtotal : product.priceCents,
      subtotalCents,
      shippingCents,
      totalCents,
      input.buyerId || null,
      input.customerEmail,
      input.customerName,
      input.customerPhone,
      customerPhoneE164,
      input.shippingCountry,
      input.shippingProvince,
      input.shippingCity,
      input.shippingAddress,
      input.shippingPostal || null,
      offer.shippingTemplate.id,
      shippingName,
      shippingRuleSnapshot,
      refundPolicySnapshot,
      input.buyerId ? now : null,
      now,
      now
    ]);
    if (direct) insertMerchantDirectOrder(database, id, merchantId, direct);
    else if (platform) insertPlatformOrder(database, id, merchantId, platform);
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  const order = await getOrderByToken(token);
  if (!order) throw new Error('订单创建失败');
  if (direct) {
    try {
      const { notifyMerchantNewOrder } = await import('./merchant-direct-after-sales');
      await notifyMerchantNewOrder(order.id);
    } catch {
      // Notification failure must not roll back order creation.
    }
  }
  return order;
}

export async function listOrders(merchantId = DEMO_MERCHANT_ID) {
  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT * FROM orders WHERE merchant_id = ? ORDER BY created_at DESC
  `, [merchantId]);

  return rows.map(mapOrder);
}

export async function getOrderByToken(token: string) {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT * FROM orders WHERE public_token = ? LIMIT 1
  `, [token]);

  return row ? mapOrder(row) : null;
}

export type MarkOrderPaidResult =
  | { ok: true; alreadyPaid: boolean }
  | { ok: false; error: string };

export async function markOrderPaid(token: string): Promise<MarkOrderPaidResult> {
  const database = await getDatabase();
  const orderRow = queryOne(database, `
    SELECT * FROM orders WHERE public_token = ? LIMIT 1
  `, [token]);

  if (!orderRow) return { ok: false, error: '没有找到这个订单' };
  if (String(orderRow.currency) !== 'CNY') return { ok: false, error: 'USD 订单只能通过 Stripe 沙箱支付核验' };
  if (String(orderRow.status) === 'paid') return { ok: true, alreadyPaid: true };
  if (String(orderRow.status) !== 'awaiting_payment') {
    return { ok: false, error: '当前订单状态不能支付' };
  }

  const productRow = queryOne(database, `
    SELECT stock FROM products WHERE id = ? AND merchant_id = ?
  `, [String(orderRow.product_id), String(orderRow.merchant_id)]);

  if (!productRow) return { ok: false, error: '商品不存在' };

  const quantity = Number(orderRow.quantity);
  const stock = Number(productRow.stock);
  if (stock < quantity) return { ok: false, error: '商品库存不足，无法完成支付' };

  const now = new Date().toISOString();
  const totalCents = Number(orderRow.total_cents);
  const split = calculateOrderSplit(totalCents);
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE orders
      SET status = 'paid', currency = 'CNY', platform_fee_cents = ?,
          payment_fee_cents = ?, merchant_net_cents = ?, paid_at = ?, updated_at = ?
      WHERE public_token = ? AND status = 'awaiting_payment'
    `, [
      split.platformFeeCents,
      split.paymentFeeCents,
      split.merchantNetCents,
      now,
      now,
      token
    ]);
    database.run(`
      UPDATE products SET stock = stock - ?, updated_at = ?
      WHERE id = ? AND merchant_id = ?
    `, [quantity, now, String(orderRow.product_id), String(orderRow.merchant_id)]);
    insertOrderPaymentEvents(database, {
      merchantId: String(orderRow.merchant_id),
      orderId: String(orderRow.id),
      orderNumber: String(orderRow.order_number),
      totalCents,
      platformFeeCents: split.platformFeeCents,
      paymentFeeCents: split.paymentFeeCents,
      paidAt: now
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return { ok: true, alreadyPaid: false };
}


export async function getOrderById(id: string, merchantId = DEMO_MERCHANT_ID) {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT * FROM orders WHERE id = ? AND merchant_id = ? LIMIT 1
  `, [id, merchantId]);

  return row ? mapOrder(row) : null;
}

export type ShipOrderResult =
  | { ok: true; alreadyShipped: boolean }
  | { ok: false; error: string };

export async function shipOrder(input: {
  orderId: string;
  carrier: string;
  trackingNumber: string;
  merchantId?: string;
}): Promise<ShipOrderResult> {
  const database = await getDatabase();
  const merchantId = input.merchantId || DEMO_MERCHANT_ID;
  const row = queryOne(database, `
    SELECT status, fulfillment_status FROM orders
    WHERE id = ? AND merchant_id = ? LIMIT 1
  `, [input.orderId, merchantId]);

  if (!row) return { ok: false, error: '没有找到这个订单' };
  if (String(row.status) !== 'paid') return { ok: false, error: '只有已付款订单可以发货' };
  if (String(row.fulfillment_status) === 'fulfilled') return { ok: true, alreadyShipped: true };

  const now = new Date().toISOString();
  writeDatabase(database, `
    UPDATE orders
    SET fulfillment_status = 'fulfilled', carrier = ?, tracking_number = ?,
        shipped_at = ?, updated_at = ?
    WHERE id = ? AND merchant_id = ?
  `, [input.carrier, input.trackingNumber, now, now, input.orderId, merchantId]);

  try {
    const direct = await getMerchantDirectOrder(input.orderId, merchantId);
    if (direct) {
      const { notifyMerchantShipped } = await import('./merchant-direct-after-sales');
      await notifyMerchantShipped(input.orderId);
    }
  } catch {
    // keep ship success even if notice fails
  }

  return { ok: true, alreadyShipped: false };
}


export async function listOrdersForBuyer(buyerId: string) {
  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT * FROM orders WHERE buyer_id = ? ORDER BY created_at DESC
  `, [buyerId]);

  return rows.map(mapOrder);
}

export async function listOrdersByPhone(phoneE164: string) {
  const normalized = normalizeContactPhone(phoneE164);
  if (!normalized) return [];

  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT order_number, public_token, product_title, product_image_url, quantity,
           total_cents, currency, status, fulfillment_status, carrier, tracking_number,
           shipped_at, created_at
    FROM orders
    WHERE customer_phone_e164 = ?
    ORDER BY created_at DESC
  `, [normalized]);

  return rows.map(mapOrderSummary);
}

export async function listUnclaimedOrdersByPhone(phoneE164: string) {
  const normalized = normalizeContactPhone(phoneE164);
  if (!normalized) return [];

  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT order_number, public_token, product_title, product_image_url, quantity,
           total_cents, currency, status, fulfillment_status, carrier, tracking_number,
           shipped_at, created_at
    FROM orders
    WHERE customer_phone_e164 = ? AND buyer_id IS NULL
    ORDER BY created_at DESC
  `, [normalized]);

  return rows.map(mapOrderSummary);
}

export type ClaimOrdersResult =
  | { ok: true; claimedCount: number }
  | { ok: false; error: string };

export async function claimOrdersByPhone(buyerId: string, phoneE164: string): Promise<ClaimOrdersResult> {
  const normalized = normalizeContactPhone(phoneE164);
  if (!normalized) return { ok: false, error: '请填写有效手机号：中国大陆 11 位，或带国家区号的海外号码（以 + 开头）' };

  const database = await getDatabase();
  const buyer = queryOne(database, `
    SELECT id, phone_e164 FROM buyer_users WHERE id = ? LIMIT 1
  `, [buyerId]);

  if (!buyer) return { ok: false, error: '买家账号不存在，请重新登录' };
  const existingPhone = buyer.phone_e164 ? String(buyer.phone_e164) : null;
  if (existingPhone && existingPhone !== normalized) {
    return { ok: false, error: '当前买家账号已经绑定其他手机号' };
  }

  const otherBuyer = queryOne(database, `
    SELECT id FROM buyer_users WHERE phone_e164 = ? AND id <> ? LIMIT 1
  `, [normalized, buyerId]);
  if (otherBuyer) return { ok: false, error: '该手机号已经绑定其他买家账号' };

  const pending = queryOne(database, `
    SELECT COUNT(*) AS count FROM orders
    WHERE customer_phone_e164 = ? AND buyer_id IS NULL
  `, [normalized]);
  const claimedCount = Number(pending?.count || 0);
  const now = new Date().toISOString();

  database.run('BEGIN');
  try {
    database.run(`
      UPDATE buyer_users
      SET phone_e164 = ?, phone_verified_at = ?
      WHERE id = ?
    `, [normalized, now, buyerId]);
    database.run(`
      UPDATE orders
      SET buyer_id = ?, claimed_at = ?, updated_at = ?
      WHERE customer_phone_e164 = ? AND buyer_id IS NULL
    `, [buyerId, now, now, normalized]);
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return { ok: true, claimedCount };
}


export async function listOrdersByEmail(email: string) {
  const normalized = normalizeLookupEmail(email);
  if (!normalized) return [];

  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT order_number, public_token, product_title, product_image_url, quantity,
           total_cents, currency, status, fulfillment_status, carrier, tracking_number,
           shipped_at, created_at
    FROM orders
    WHERE lower(customer_email) = ?
    ORDER BY created_at DESC
  `, [normalized]);

  return rows.map(mapOrderSummary);
}

export async function listUnclaimedOrdersByEmail(email: string) {
  const normalized = normalizeLookupEmail(email);
  if (!normalized) return [];

  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT order_number, public_token, product_title, product_image_url, quantity,
           total_cents, currency, status, fulfillment_status, carrier, tracking_number,
           shipped_at, created_at
    FROM orders
    WHERE lower(customer_email) = ? AND buyer_id IS NULL
    ORDER BY created_at DESC
  `, [normalized]);

  return rows.map(mapOrderSummary);
}

export async function claimOrdersByEmail(buyerId: string, email: string): Promise<ClaimOrdersResult> {
  const normalized = normalizeLookupEmail(email);
  if (!normalized) return { ok: false, error: '请填写有效邮箱' };

  const database = await getDatabase();
  const buyer = queryOne(database, `
    SELECT id, email FROM buyer_users WHERE id = ? LIMIT 1
  `, [buyerId]);

  if (!buyer) return { ok: false, error: '买家账号不存在，请重新登录' };
  const buyerEmail = normalizeLookupEmail(String(buyer.email || ''));
  if (!buyerEmail || buyerEmail !== normalized) {
    return { ok: false, error: '只能用与当前买家账号一致的邮箱关联订单' };
  }

  const pending = queryOne(database, `
    SELECT COUNT(*) AS count FROM orders
    WHERE lower(customer_email) = ? AND buyer_id IS NULL
  `, [normalized]);
  const claimedCount = Number(pending?.count || 0);
  const now = new Date().toISOString();

  if (claimedCount === 0) return { ok: true, claimedCount: 0 };

  database.run('BEGIN');
  try {
    database.run(`
      UPDATE orders
      SET buyer_id = ?, claimed_at = ?, updated_at = ?
      WHERE lower(customer_email) = ? AND buyer_id IS NULL
    `, [buyerId, now, now, normalized]);
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return { ok: true, claimedCount };
}

export type CancelOrderResult =
  | { ok: true; alreadyCancelled: boolean }
  | { ok: false; error: string; needsReview?: boolean };

/**
 * Cancel an unpaid order. Caller must already hold the public token, or be the order buyer.
 * USD merchant-direct stock release goes through Stripe confirmation in merchant-direct-payments.
 */
export async function cancelAwaitingPaymentOrder(input: {
  token: string;
  buyerId?: string | null;
}): Promise<CancelOrderResult> {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT * FROM orders WHERE public_token = ? LIMIT 1
  `, [input.token]);

  if (!row) return { ok: false, error: '没有找到这个订单' };
  // public_token itself is the access credential; buyerId is optional context only.
  void input.buyerId;

  if (String(row.status) === 'cancelled') return { ok: true, alreadyCancelled: true };
  if (String(row.status) === 'paid') return { ok: false, error: '已付款订单不能取消' };
  if (String(row.status) !== 'awaiting_payment') {
    return { ok: false, error: '当前订单状态不能取消' };
  }

  const direct = await getMerchantDirectOrder(String(row.id));
  if (!direct) {
    return { ok: false, error: '仅 Stripe 沙箱的 USD 商家直收订单支持买家取消' };
  }
  const { cancelMerchantDirectAwaitingOrder } = await import('./merchant-direct-payments');
  return cancelMerchantDirectAwaitingOrder(input.token);
}

export async function getBuyerCheckoutDefaults(buyerId: string) {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT customer_name, customer_phone, shipping_country, shipping_province,
           shipping_city, shipping_address, shipping_postal
    FROM orders
    WHERE buyer_id = ?
    ORDER BY created_at DESC
    LIMIT 1
  `, [buyerId]);

  if (!row) return null;
  return {
    customerName: String(row.customer_name),
    customerPhone: String(row.customer_phone),
    shippingCountry: String(row.shipping_country),
    shippingProvince: String(row.shipping_province),
    shippingCity: String(row.shipping_city),
    shippingAddress: String(row.shipping_address),
    shippingPostal: String(row.shipping_postal || '')
  };
}


export type ConfirmReceiptResult =
  | { ok: true; alreadyConfirmed: boolean; confirmedAt: string; settlementAvailableAt: string | null }
  | { ok: false; error: string };

export async function confirmOrderReceipt(token: string): Promise<ConfirmReceiptResult> {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT * FROM orders WHERE public_token = ? LIMIT 1
  `, [token]);

  if (!row) return { ok: false, error: '没有找到这个订单' };
  if (row.confirmed_at) {
    return {
      ok: true,
      alreadyConfirmed: true,
      confirmedAt: String(row.confirmed_at),
      settlementAvailableAt: row.settlement_available_at ? String(row.settlement_available_at) : null
    };
  }
  if (String(row.status) !== 'paid') return { ok: false, error: '订单尚未付款，不能确认收货' };
  if (String(row.fulfillment_status) !== 'fulfilled') return { ok: false, error: '订单还没有发货' };

  const confirmed = new Date();
  const direct = await getMerchantDirectOrder(String(row.id), String(row.merchant_id));
  const days = String(row.currency) === 'USD' ? 20 : 30;
  const confirmedAt = confirmed.toISOString();
  const settlementAvailableAt = direct ? null : new Date(confirmed.getTime() + days * 24 * 60 * 60 * 1000).toISOString();

  writeDatabase(database, `
    UPDATE orders
    SET confirmed_at = ?, settlement_available_at = ?, updated_at = ?
    WHERE public_token = ?
  `, [confirmedAt, settlementAvailableAt, confirmedAt, token]);

  return { ok: true, alreadyConfirmed: false, confirmedAt, settlementAvailableAt };
}
