import type Stripe from 'stripe';
import { getDatabase, persistDatabase, queryOne, type Database } from './db';
import { MERCHANT_DIRECT_FLOW, merchantDirectEnabled } from './merchant-direct-config';
import { getStripe } from './stripe';
import { SANDBOX_CHECKOUT_PLATFORM_ID } from './stripe-sandbox-checkout-config';
import { assertSandboxAccountOwnership, assertStripeSandboxConfiguration, getSandboxAppUrl, hasUnexpiredKyc, logStripeSandboxError } from './stripe-sandbox';
import { getMerchantKycEligibility } from './kyc';
import { getPlatformPrice } from './platform-payments';

export class DirectPaymentError extends Error {}
function fail(message: string): never { throw new DirectPaymentError(message); }
const locks = globalThis as typeof globalThis & { morrowMerchantDirectLocks?: Map<string, Promise<unknown>> };
async function locked<T>(orderId: string, run: () => Promise<T>) {
  const map = locks.morrowMerchantDirectLocks ??= new Map();
  const next = (map.get(orderId) ?? Promise.resolve()).catch(() => {}).then(run);
  map.set(orderId, next);
  try { return await next; } finally { if (map.get(orderId) === next) map.delete(orderId); }
}
function atomic(db: Database, run: () => void) {
  db.run('BEGIN');
  try { run(); db.run('COMMIT'); } catch (error) { db.run('ROLLBACK'); throw error; }
  persistDatabase(db);
}

export function directCardReady(account: Stripe.Account) {
  return account.type === 'express' && account.country === 'US' && account.default_currency === 'usd'
    && account.details_submitted === true && account.charges_enabled === true && account.capabilities?.card_payments === 'active';
}
async function stripeForDirect() {
  assertStripeSandboxConfiguration();
  const stripe = getStripe();
  if ((await stripe.accounts.retrieve()).id !== SANDBOX_CHECKOUT_PLATFORM_ID) fail('Stripe 测试配置与 Morrow 沙箱不匹配。');
  return stripe;
}
function binding(db: Database, merchantId: string) {
  return queryOne(db, `SELECT a.stripe_account_id,m.status FROM merchants m LEFT JOIN merchant_stripe_sandbox_accounts a
    ON a.merchant_id=m.id WHERE m.id=?`, [merchantId]);
}
async function verifiedMerchant(merchantId: string, expected?: string) {
  const db = await getDatabase();
  const row = binding(db, merchantId);
  if (!row || row.status !== 'active') fail('该商家当前不能接受新付款。');
  if (!row.stripe_account_id || (expected && row.stripe_account_id !== expected)) fail('商家尚未绑定可用的 Stripe 测试账户。');
  if (!hasUnexpiredKyc(await getMerchantKycEligibility(merchantId))) fail('商家平台审核未通过或已过期。');
  const accountId = String(row.stripe_account_id);
  const stripe = await stripeForDirect();
  const account = await stripe.accounts.retrieve(accountId);
  if (account.id !== accountId) fail('商家 Stripe 账户绑定不匹配。');
  assertSandboxAccountOwnership(account, merchantId);
  if (!directCardReady(account)) fail('商家尚未完成 Stripe 验证，或卡支付未启用。');
  return { stripe, accountId };
}
export async function merchantDirectAvailability(merchantId: string) {
  if (!merchantDirectEnabled()) return null;
  if (!process.env.STRIPE_WEBHOOK_SECRET?.trim()) return '付款回调尚未配置，暂不能下单。';
  try { await verifiedMerchant(merchantId); return null; }
  catch (error) {
    if (error instanceof DirectPaymentError) return error.message;
    logStripeSandboxError('direct_availability', error);
    return '暂时无法核验商家的 Stripe 收款状态，请稍后重试。';
  }
}
export async function prepareMerchantDirectOrder(productId: string, merchantId: string) {
  if (!merchantDirectEnabled()) return null;
  const price = await getPlatformPrice(productId);
  if (!price || price.merchant_id !== merchantId) return null;
  if (!process.env.STRIPE_WEBHOOK_SECRET?.trim()) fail('付款回调尚未配置，暂不能下单。');
  try {
    const { accountId } = await verifiedMerchant(merchantId);
    return { accountId, subtotal: Number(price.usd_cents), shipping: Number(price.shipping_usd_cents) };
  } catch (error) {
    if (error instanceof DirectPaymentError) throw error;
    logStripeSandboxError('direct_readiness', error);
    fail('暂时无法核验商家的 Stripe 收款状态，请稍后重试。');
  }
}
export function insertMerchantDirectOrder(db: Database, orderId: string, merchantId: string,
  quote: NonNullable<Awaited<ReturnType<typeof prepareMerchantDirectOrder>>>) {
  const purchase = queryOne(db, `SELECT o.total_cents,p.status,p.review_status,q.merchant_id,q.usd_cents,q.shipping_usd_cents,
    k.status AS kyc_status,k.expires_at FROM orders o JOIN products p ON p.id=o.product_id AND p.merchant_id=o.merchant_id
    JOIN platform_product_prices q ON q.product_id=p.id AND q.merchant_id=o.merchant_id
    JOIN merchant_kyc_cases k ON k.merchant_id=o.merchant_id WHERE o.id=? AND o.merchant_id=?`, [orderId, merchantId]);
  const bound = binding(db, merchantId);
  if (!purchase || purchase.status !== 'published' || purchase.review_status !== 'approved' || purchase.kyc_status !== 'approved'
    || (purchase.expires_at && (!Number.isFinite(Date.parse(String(purchase.expires_at))) || Date.parse(String(purchase.expires_at)) <= Date.now()))
    || bound?.status !== 'active' || bound.stripe_account_id !== quote.accountId
    || purchase.usd_cents !== quote.subtotal || purchase.shipping_usd_cents !== quote.shipping
    || purchase.total_cents !== quote.subtotal + quote.shipping) fail('商品报价或收款状态已变化，请刷新后重新下单。');
  db.run('INSERT INTO sandbox_merchant_direct_orders (order_id,merchant_id,stripe_account_id,amount_cents,created_at) VALUES (?,?,?,?,?)',
    [orderId, merchantId, quote.accountId, quote.subtotal + quote.shipping, new Date().toISOString()]);
  db.run("UPDATE orders SET currency='USD' WHERE id=?", [orderId]);
}

const base = `SELECT d.*,o.status,o.product_id,o.product_title,o.quantity,o.public_token,o.subtotal_cents,o.shipping_cents
  FROM sandbox_merchant_direct_orders d JOIN orders o ON o.id=d.order_id AND o.merchant_id=d.merchant_id AND o.currency='USD'`;
function orderById(db: Database, orderId: string) { return queryOne(db, `${base} WHERE d.order_id=?`, [orderId]); }
export async function getMerchantDirectOrder(orderId: string, merchantId?: string) {
  if (process.env.MORROW_STRIPE_SANDBOX !== '1') return null;
  const db = await getDatabase();
  return queryOne(db, `${base} WHERE d.order_id=? AND (?='' OR d.merchant_id=?)`, [orderId, merchantId || '', merchantId || '']) || null;
}
type Row = NonNullable<ReturnType<typeof orderById>>;
const meta = (row: Row) => ({ morrow_flow: MERCHANT_DIRECT_FLOW, order_id: String(row.order_id), merchant_id: String(row.merchant_id) });
const objId = (value: string | { id: string } | null) => typeof value === 'string' ? value : value?.id;
function sameMetadata(metadata: Stripe.Metadata | null, row: Row) {
  return metadata?.morrow_flow === MERCHANT_DIRECT_FLOW && metadata.order_id === row.order_id && metadata.merchant_id === row.merchant_id;
}
function validSession(session: Stripe.Checkout.Session, row: Row) {
  return /^cs_test_[A-Za-z0-9_]+$/.test(session.id) && session.livemode === false && session.mode === 'payment'
    && session.currency === 'usd' && session.client_reference_id === row.order_id && sameMetadata(session.metadata, row)
    && session.amount_total === row.amount_cents && session.expires_at === row.expires_at
    && (!row.session_id || session.id === row.session_id);
}
function hostedUrl(session: Stripe.Checkout.Session) {
  const url = session.url && new URL(session.url);
  if (!url || url.origin !== 'https://checkout.stripe.com' || url.username || url.password
    || !['/c/pay/', '/g/pay/'].some(prefix => url.pathname === prefix + session.id)) fail('Stripe 测试收银台地址不匹配。');
  return url.href;
}
function persistSession(db: Database, row: Row, session: Stripe.Checkout.Session) {
  if (!validSession(session, row)) fail('Stripe 测试会话与订单不匹配。');
  if (row.session_id === session.id) return;
  atomic(db, () => {
    db.run(`UPDATE sandbox_merchant_direct_orders SET session_id=? WHERE order_id=? AND inventory_state='reserved'
      AND expires_at=? AND (session_id IS NULL OR session_id=?)`, [session.id, String(row.order_id), session.expires_at, session.id]);
    if (db.getRowsModified() !== 1) fail('未找到匹配的支付预留。');
  });
}

export async function startMerchantDirectCheckout(token: string) {
  if (!merchantDirectEnabled()) fail('当前未启用商家直收测试。');
  if (!/^[a-f0-9]{32}$/.test(token)) fail('订单不存在。');
  const db = await getDatabase();
  const initial = queryOne(db, `${base} WHERE o.public_token=?`, [token]);
  if (!initial) fail('当前订单不支持商家直收。');
  return locked(String(initial.order_id), async () => {
    const orderId = String(initial.order_id);
    let row = orderById(db, orderId);
    if (!row || row.status !== 'awaiting_payment') fail('当前订单不能再次付款。');
    if (!process.env.STRIPE_WEBHOOK_SECRET?.trim()) fail('付款回调尚未配置，暂不能付款。');
    const origin = getSandboxAppUrl();
    const { stripe, accountId } = await verifiedMerchant(String(row.merchant_id), String(row.stripe_account_id));
    const opts = { stripeAccount: accountId };
    const existing = orderById(db, orderId);
    if (!existing || existing.status !== 'awaiting_payment') fail('订单状态已变化。');
    row = existing;
    const product = queryOne(db, `SELECT p.status,p.review_status,m.status AS merchant_status,k.status AS review_kyc,k.expires_at AS kyc_expires_at
      FROM products p JOIN merchants m ON m.id=p.merchant_id JOIN merchant_kyc_cases k ON k.merchant_id=m.id
      WHERE p.id=? AND p.merchant_id=?`, [String(row.product_id), String(row.merchant_id)]);
    if (!product || product.status !== 'published' || product.review_status !== 'approved' || product.merchant_status !== 'active'
      || !hasUnexpiredKyc({ approved: product.review_kyc === 'approved', expiresAt: product.kyc_expires_at ? String(product.kyc_expires_at) : null })
      || binding(db, String(row.merchant_id))?.stripe_account_id !== accountId) fail('商品或商家的收款状态已变化。');
    if (row.inventory_state === 'none') {
      const snapshot = row;
      atomic(db, () => {
        db.run('UPDATE products SET stock=stock-? WHERE id=? AND merchant_id=? AND stock>=?',
          [Number(snapshot.quantity), String(snapshot.product_id), String(snapshot.merchant_id), Number(snapshot.quantity)]);
        if (db.getRowsModified() !== 1) fail('商品库存不足。');
        db.run("UPDATE sandbox_merchant_direct_orders SET expires_at=?,inventory_state='reserved' WHERE order_id=? AND inventory_state='none'",
          [Math.floor(Date.now()/1000)+3600, orderId]);
        if (db.getRowsModified() !== 1) fail('库存预留已变化。');
      });
      row = orderById(db, orderId)!;
    }
    if (row.inventory_state !== 'reserved') fail('订单库存已释放，请返回商品页。');
    if (!row.session_id && Number(row.expires_at) - Math.floor(Date.now()/1000) < 1800) fail('原收银台状态待核对，请勿重复下单。');
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [{ quantity: Number(row.quantity), price_data: {
      currency: 'usd', unit_amount: Number(row.subtotal_cents) / Number(row.quantity), product_data: { name: String(row.product_title) }
    } }];
    if (Number(row.shipping_cents) > 0) lineItems.push({ quantity: 1, price_data: { currency: 'usd', unit_amount: Number(row.shipping_cents), product_data: { name: '运费' } } });
    const session = row.session_id ? await stripe.checkout.sessions.retrieve(String(row.session_id), opts)
      : await stripe.checkout.sessions.create({
        mode:'payment', payment_method_types:['card'], adaptive_pricing:{ enabled:false }, automatic_tax:{ enabled:false },
        line_items: lineItems, client_reference_id: orderId, metadata:meta(row), expires_at:Number(row.expires_at),
        payment_intent_data: { metadata: meta(row) },
        success_url:`${origin}/order/${token}?checkout=returned`, cancel_url:`${origin}/order/${token}?checkout=cancelled`
      }, { ...opts, idempotencyKey:`merchant-direct-${orderId}` });
    persistSession(db, row, session);
    if (session.status === 'expired' && session.payment_status === 'unpaid') {
      finish(db, orderById(db, orderId)!, session, null);
      fail('这笔测试付款已过期，库存已释放。');
    }
    if (session.status === 'complete') fail('付款已提交，请等待 Stripe 回调，不要再次付款。');
    if (session.status !== 'open' || session.payment_status !== 'unpaid') fail('Stripe 测试收银台暂不可用。');
    return hostedUrl(session);
  });
}

function finish(db: Database, row: Row, session: Stripe.Checkout.Session, intent: Stripe.PaymentIntent | null, event?: Stripe.Event) {
  const orderId = String(row.order_id);
  const now = new Date().toISOString();
  atomic(db, () => {
    const fresh = orderById(db, orderId);
    if (!fresh || fresh.session_id !== session.id || !validSession(session, fresh)) fail('订单支付绑定已变化。');
    if (event && queryOne(db, 'SELECT event_id FROM sandbox_merchant_direct_events WHERE event_id=?', [event.id])) return;
    if (fresh.status === 'awaiting_payment' && fresh.inventory_state === 'reserved') {
      if (intent) {
        db.run("UPDATE orders SET status='paid',paid_at=?,updated_at=? WHERE id=? AND status='awaiting_payment' AND currency='USD'", [now, now, orderId]);
        db.run("UPDATE sandbox_merchant_direct_orders SET inventory_state='consumed',payment_intent_id=?,charge_id=?,verified_at=? WHERE order_id=?",
          [intent.id, objId(intent.latest_charge)!, now, orderId]);
      } else {
        db.run('UPDATE products SET stock=stock+? WHERE id=? AND merchant_id=?', [Number(fresh.quantity), String(fresh.product_id), String(fresh.merchant_id)]);
        if (db.getRowsModified() !== 1) fail('无法释放原商品库存。');
        db.run("UPDATE orders SET status='cancelled',updated_at=? WHERE id=? AND status='awaiting_payment'", [now, orderId]);
        db.run("UPDATE sandbox_merchant_direct_orders SET inventory_state='released' WHERE order_id=?", [orderId]);
      }
    } else if (intent && (fresh.inventory_state !== 'consumed' || fresh.payment_intent_id !== intent.id)) {
      fail('付款已完成但本地订单异常，需人工核对。');
    }
    if (event) db.run('INSERT INTO sandbox_merchant_direct_events VALUES (?,?,?,?)', [event.id, orderId, event.type, now]);
  });
}

async function verifiedPaidIntent(stripe: Stripe, session: Stripe.Checkout.Session, row: Row, opts: Stripe.RequestOptions) {
  const id = objId(session.payment_intent);
  if (!id) fail('缺少 Stripe 支付凭证。');
  const intent = await stripe.paymentIntents.retrieve(id, opts);
  if (intent.id !== id || intent.livemode !== false || intent.status !== 'succeeded' || intent.currency !== 'usd'
    || intent.amount !== row.amount_cents || intent.amount_received !== row.amount_cents || !sameMetadata(intent.metadata, row)
    || intent.on_behalf_of || intent.transfer_group || intent.transfer_data || intent.application_fee_amount || !objId(intent.latest_charge)) {
    fail('Stripe 付款金额或资金归属不匹配。');
  }
  return intent;
}

// Return and manual lookup use only the order's already-bound Session, never an identifier from the browser.
// This is a server-to-server read of Stripe with the same idempotent local update as the signed event.
export async function reconcileMerchantDirectPayment(token: string): Promise<'paid' | 'expired' | 'waiting' | 'not_applicable'> {
  if (process.env.MORROW_STRIPE_SANDBOX !== '1' || !/^[a-f0-9]{32}$/.test(token)) return 'not_applicable';
  const db = await getDatabase();
  const initial = queryOne(db, `${base} WHERE o.public_token=?`, [token]);
  if (!initial) return 'not_applicable';
  const orderId = String(initial.order_id);
  return locked(orderId, async () => {
    const row = orderById(db, orderId);
    if (!row || row.public_token !== token) return { outcome: 'not_applicable' as const, newlyPaid: false };
    if (row.status === 'paid') return { outcome: 'paid' as const, newlyPaid: false };
    if (row.status === 'cancelled' && row.inventory_state === 'released') {
      return { outcome: 'expired' as const, newlyPaid: false };
    }
    if (row.status !== 'awaiting_payment' || row.inventory_state !== 'reserved' || typeof row.session_id !== 'string'
      || !/^cs_test_[A-Za-z0-9_]+$/.test(row.session_id)) {
      return { outcome: 'waiting' as const, newlyPaid: false };
    }
    const stripe = await stripeForDirect();
    const opts = { stripeAccount: String(row.stripe_account_id) };
    const session = await stripe.checkout.sessions.retrieve(row.session_id, opts);
    if (!validSession(session, row)) fail('无法核验原 Stripe 测试会话。');
    if (session.status === 'expired' && session.payment_status === 'unpaid') {
      finish(db, row, session, null);
      return { outcome: 'expired' as const, newlyPaid: false };
    }
    if (session.status !== 'complete' || session.payment_status !== 'paid') {
      return { outcome: 'waiting' as const, newlyPaid: false };
    }
    const intent = await verifiedPaidIntent(stripe, session, row, opts);
    finish(db, row, session, intent);
    return { outcome: 'paid' as const, newlyPaid: true };
  }).then(async (info) => {
    if (info.newlyPaid) {
      try {
        const { notifyMerchantPaid } = await import('./merchant-direct-after-sales');
        await notifyMerchantPaid(orderId);
      } catch (error) { logStripeSandboxError('direct_paid_notify', error); }
      try {
        const { reconcileMerchantDirectFees } = await import('./merchant-direct-after-sales');
        await reconcileMerchantDirectFees(orderId);
      } catch (error) { logStripeSandboxError('direct_fee_reconcile', error); }
    }
    return info.outcome;
  });
}

// The route verifies the raw signature. Re-read objects in the connected-account scope.
export async function applyMerchantDirectEvent(event: Stripe.Event) {
  if (process.env.MORROW_STRIPE_SANDBOX !== '1' || event.livemode !== false
    || !['checkout.session.completed','checkout.session.expired'].includes(event.type)) return 'ignored';
  const snapshot = event.data.object as Stripe.Checkout.Session;
  if (snapshot.metadata?.morrow_flow !== MERCHANT_DIRECT_FLOW) return 'ignored';
  const orderId = snapshot.metadata.order_id || '';
  const db = await getDatabase();
  return locked(orderId, async () => {
    const row = orderById(db, orderId);
    if (!event.account || !row || event.account !== row.stripe_account_id || !validSession(snapshot, row)) fail('付款回调的商家或订单不匹配。');
    if (queryOne(db, 'SELECT event_id FROM sandbox_merchant_direct_events WHERE event_id=?', [event.id])) {
      return { result: 'duplicate' as const, newlyPaid: false };
    }
    const awaitingPayment = row.status === 'awaiting_payment';
    const stripe = await stripeForDirect();
    const opts = { stripeAccount: event.account };
    const session = await stripe.checkout.sessions.retrieve(snapshot.id, opts);
    if (session.id !== snapshot.id || !validSession(session, row)) fail('无法核验 Stripe 测试会话。');
    let intent: Stripe.PaymentIntent | null = null;
    if (event.type === 'checkout.session.expired') {
      if (session.status !== 'expired' || session.payment_status !== 'unpaid') {
        return { result: 'ignored' as const, newlyPaid: false };
      }
    } else {
      if (session.status !== 'complete' || session.payment_status !== 'paid') {
        return { result: 'ignored' as const, newlyPaid: false };
      }
      intent = await verifiedPaidIntent(stripe, session, row, opts);
    }
    persistSession(db, row, session);
    finish(db, orderById(db, orderId)!, session, intent, event);
    const newlyPaid = Boolean(intent && awaitingPayment && orderById(db, orderId)?.status === 'paid');
    return { result: 'processed' as const, newlyPaid };
  }).then(async (info) => {
    if (info.newlyPaid) {
      try {
        const { notifyMerchantPaid } = await import('./merchant-direct-after-sales');
        await notifyMerchantPaid(orderId);
      } catch (error) { logStripeSandboxError('direct_paid_notify_event', error); }
      try {
        const { reconcileMerchantDirectFees } = await import('./merchant-direct-after-sales');
        await reconcileMerchantDirectFees(orderId);
      } catch (error) { logStripeSandboxError('direct_fee_reconcile_event', error); }
    }
    return info.result;
  });
}


/** Buyer cancel of an unpaid merchant-direct order. Releases stock only after Stripe confirms unpaid. */
export async function cancelMerchantDirectAwaitingOrder(token: string): Promise<
  { ok: true; alreadyCancelled: boolean } | { ok: false; error: string; needsReview?: boolean }
> {
  if (!merchantDirectEnabled() || !/^[a-f0-9]{32}$/.test(token)) {
    return { ok: false, error: '当前订单不支持此取消方式' };
  }
  const db = await getDatabase();
  const initial = queryOne(db, `${base} WHERE o.public_token=?`, [token]);
  if (!initial) return { ok: false, error: '当前订单不支持商家直收取消' };
  const orderId = String(initial.order_id);
  return locked(orderId, async () => {
    const row = orderById(db, orderId);
    if (!row || row.public_token !== token) return { ok: false, error: '没有找到这个订单' };
    if (row.status === 'cancelled') return { ok: true, alreadyCancelled: true };
    if (row.status === 'paid') return { ok: false, error: '已付款订单不能取消' };
    if (row.status !== 'awaiting_payment') return { ok: false, error: '当前订单状态不能取消' };

    if (row.inventory_state === 'none') {
      const now = new Date().toISOString();
      atomic(db, () => {
        db.run("UPDATE orders SET status='cancelled',updated_at=? WHERE id=? AND status='awaiting_payment'", [now, orderId]);
        if (db.getRowsModified() !== 1) fail('订单状态已变化。');
      });
      return { ok: true, alreadyCancelled: false };
    }

    if (row.inventory_state !== 'reserved') {
      return { ok: false, error: '订单库存状态异常，请联系平台核对', needsReview: true };
    }

    if (typeof row.session_id !== 'string' || !/^cs_test_[A-Za-z0-9_]+$/.test(row.session_id)) {
      return {
        ok: false,
        error: '原收银台状态待核对，暂不能取消或释放库存。请等待平台核对，不要重复下单。',
        needsReview: true
      };
    }

    let stripe: Stripe;
    try {
      stripe = await stripeForDirect();
    } catch {
      return {
        ok: false,
        error: '暂时无法向 Stripe 核实付款状态，订单保留为待核对，库存未释放。',
        needsReview: true
      };
    }
    const opts = { stripeAccount: String(row.stripe_account_id) };
    let session = await stripe.checkout.sessions.retrieve(row.session_id, opts);
    if (!validSession(session, row)) {
      return { ok: false, error: '无法核验原 Stripe 测试会话，订单保留为待核对。', needsReview: true };
    }
    if (session.status === 'complete' || session.payment_status === 'paid') {
      return { ok: false, error: '付款可能已提交，不能取消。请刷新支付核验状态。' };
    }
    if (session.status === 'open') {
      try {
        session = await stripe.checkout.sessions.expire(row.session_id, opts);
      } catch (error) {
        logStripeSandboxError('buyer_direct_cancel_expire', error);
        return {
          ok: false,
          error: '无法关闭原收银台会话，订单保留为待核对，库存未释放。',
          needsReview: true
        };
      }
      if (!validSession(session, row)) {
        return { ok: false, error: '关闭收银台后会话核验失败，订单保留为待核对。', needsReview: true };
      }
    }
    if (session.status === 'expired' && session.payment_status === 'unpaid') {
      finish(db, row, session, null);
      return { ok: true, alreadyCancelled: false };
    }
    return {
      ok: false,
      error: '收银台创建结果不明，订单保留为待核对，库存未释放。',
      needsReview: true
    };
  });
}

/** Merchant may only reconcile their own order; uses the order's bound session only. */
export async function reconcileMerchantDirectPaymentForMerchant(orderId: string, merchantId: string) {
  const row = await getMerchantDirectOrder(orderId, merchantId);
  if (!row) return 'not_applicable' as const;
  return reconcileMerchantDirectPayment(String(row.public_token));
}

/** Platform may reconcile any merchant-direct order by id; still uses only the bound session. */
export async function reconcileMerchantDirectPaymentForAdmin(orderId: string) {
  const row = await getMerchantDirectOrder(orderId);
  if (!row) return 'not_applicable' as const;
  return reconcileMerchantDirectPayment(String(row.public_token));
}

type AdminReviewResult =
  | { ok: true; result: 'paid' | 'expired' | 'waiting' | 'not_applicable'; message: string }
  | { ok: false; error: string };

function sessionMatchesOrder(session: Stripe.Checkout.Session, row: Row) {
  return /^cs_test_[A-Za-z0-9_]+$/.test(session.id) && session.livemode === false && session.mode === 'payment'
    && session.currency === 'usd' && session.client_reference_id === String(row.order_id) && sameMetadata(session.metadata, row)
    && session.amount_total === row.amount_cents && session.expires_at === row.expires_at;
}

/**
 * Platform-only review for stuck merchant-direct checkouts.
 * Bound session_id reuses reconcile; unbound reserved orders ask Stripe in the merchant account scope.
 * An empty Stripe list is NOT treated as proof that no session was created.
 */
export async function reviewMerchantDirectOrderForAdmin(orderId: string): Promise<AdminReviewResult> {
  if (process.env.MORROW_STRIPE_SANDBOX !== '1') {
    return { ok: false, error: '当前未启用商家直收沙箱，无法向 Stripe 核实' };
  }
  const db = await getDatabase();
  const initial = queryOne(db, `${base} WHERE d.order_id=?`, [orderId]);
  if (!initial) return { ok: true, result: 'not_applicable', message: '当前订单不是商家直收付款，或无法补查' };

  // Bound session: existing reconcile path (also releases stock when Stripe confirms expired unpaid).
  if (typeof initial.session_id === 'string' && /^cs_test_[A-Za-z0-9_]+$/.test(String(initial.session_id))) {
    try {
      const result = await reconcileMerchantDirectPayment(String(initial.public_token));
      if (result === 'paid') return { ok: true, result, message: '已核验到付款完成' };
      if (result === 'expired') return { ok: true, result, message: '已核验到收银台过期，订单已关闭并释放库存' };
      if (result === 'waiting') return { ok: true, result, message: '尚未核验到最终付款结果，订单仍待核对' };
      return { ok: true, result: 'not_applicable', message: '当前订单不是商家直收付款，或无法补查' };
    } catch (error) {
      logStripeSandboxError('admin_direct_reconcile', error);
      return { ok: false, error: error instanceof Error ? error.message : '补查失败，请稍后再试' };
    }
  }

  return locked(String(initial.order_id), async () => {
    const row = orderById(db, orderId);
    if (!row) return { ok: true, result: 'not_applicable', message: '当前订单不是商家直收付款，或无法补查' };
    if (row.status === 'paid') return { ok: true, result: 'paid', message: '已核验到付款完成' };
    if (row.status === 'cancelled' && row.inventory_state === 'released') {
      return { ok: true, result: 'expired', message: '订单已关闭，库存已释放' };
    }
    if (row.status !== 'awaiting_payment') {
      return { ok: true, result: 'waiting', message: '当前订单状态不是待付款，未改动' };
    }
    if (row.inventory_state !== 'reserved') {
      return {
        ok: true,
        result: 'waiting',
        message: '订单尚未进入库存预留或状态异常，保留待核对，未释放库存'
      };
    }
    if (typeof row.session_id === 'string' && /^cs_test_[A-Za-z0-9_]+$/.test(row.session_id)) {
      // Race: session bound after we entered; use reconcile.
      const result = await reconcileMerchantDirectPayment(String(row.public_token));
      if (result === 'paid') return { ok: true, result, message: '已核验到付款完成' };
      if (result === 'expired') return { ok: true, result, message: '已核验到收银台过期，订单已关闭并释放库存' };
      return { ok: true, result: 'waiting', message: '尚未核验到最终付款结果，订单仍待核对' };
    }

    let stripe: Stripe;
    try {
      stripe = await stripeForDirect();
    } catch (error) {
      logStripeSandboxError('admin_stuck_review_stripe', error);
      return {
        ok: false,
        error: '暂时无法连接 Stripe 核实，订单保留为待核对，库存未释放。'
      };
    }
    const opts = { stripeAccount: String(row.stripe_account_id) };
    let listed: Stripe.Checkout.Session[];
    try {
      const page = await stripe.checkout.sessions.list({ limit: 100 }, opts);
      listed = page.data || [];
    } catch (error) {
      logStripeSandboxError('admin_stuck_review_list', error);
      return {
        ok: false,
        error: '向 Stripe 查询 Checkout Session 失败，订单保留为待核对，库存未释放。'
      };
    }

    const matches = listed.filter(session => sessionMatchesOrder(session, row));
    if (matches.length === 0) {
      return {
        ok: true,
        result: 'waiting',
        message: 'Stripe 当前列表未找到与本订单匹配的 Checkout Session。列表为空不足以确认从未创建过会话，订单保留为待核对，库存未释放。'
      };
    }
    if (matches.length > 1) {
      return {
        ok: true,
        result: 'waiting',
        message: 'Stripe 返回多笔与本订单标识匹配的会话，状态不明，保留待核对，库存未释放。'
      };
    }

    let session = matches[0]!;
    try {
      session = await stripe.checkout.sessions.retrieve(session.id, opts);
    } catch (error) {
      logStripeSandboxError('admin_stuck_review_retrieve', error);
      return {
        ok: false,
        error: '找到候选会话后重新读取失败，订单保留为待核对，库存未释放。'
      };
    }
    if (!sessionMatchesOrder(session, row)) {
      return {
        ok: true,
        result: 'waiting',
        message: '重新读取后的会话与订单不匹配，保留待核对，库存未释放。'
      };
    }

    // Bind the recovered session before applying terminal state.
    try {
      persistSession(db, row, session);
    } catch (error) {
      logStripeSandboxError('admin_stuck_review_bind', error);
      return {
        ok: false,
        error: '无法绑定找回的 Stripe 会话，订单保留为待核对，库存未释放。'
      };
    }
    const bound = orderById(db, orderId);
    if (!bound || bound.session_id !== session.id) {
      return {
        ok: true,
        result: 'waiting',
        message: '会话绑定未完成，保留待核对，库存未释放。'
      };
    }

    if (session.status === 'complete' || session.payment_status === 'paid') {
      if (session.status === 'complete' && session.payment_status === 'paid') {
        try {
          const intent = await verifiedPaidIntent(stripe, session, bound, opts);
          finish(db, bound, session, intent);
          return { ok: true, result: 'paid', message: '已核验到付款完成' };
        } catch (error) {
          logStripeSandboxError('admin_stuck_review_paid', error);
          return {
            ok: false,
            error: '付款可能已提交但本地核验未完成，订单保留为待核对，库存未释放。'
          };
        }
      }
      return {
        ok: true,
        result: 'waiting',
        message: '付款可能已提交，状态不明，保留待核对，库存未释放。'
      };
    }

    if (session.status === 'open' && session.payment_status === 'unpaid') {
      try {
        session = await stripe.checkout.sessions.expire(session.id, opts);
      } catch (error) {
        logStripeSandboxError('admin_stuck_review_expire', error);
        return {
          ok: false,
          error: '无法关闭找回的收银台会话，订单保留为待核对，库存未释放。'
        };
      }
      if (!sessionMatchesOrder(session, bound)) {
        return {
          ok: true,
          result: 'waiting',
          message: '关闭会话后核验失败，保留待核对，库存未释放。'
        };
      }
    }

    if (session.status === 'expired' && session.payment_status === 'unpaid') {
      finish(db, bound, session, null);
      return { ok: true, result: 'expired', message: '已核验到收银台过期且未支付，订单已关闭并释放库存' };
    }

    return {
      ok: true,
      result: 'waiting',
      message: '找回的会话状态不明，保留待核对，库存未释放。'
    };
  });
}
