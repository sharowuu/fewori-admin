import { randomUUID } from 'node:crypto';
import type Stripe from 'stripe';
import { getDatabase, persistDatabase, queryOne, type Database } from './db';
import { getAppUrl, getStripe } from './stripe';
import { assertSandboxAccountOwnership, assertStripeSandboxConfiguration, getStripeSandboxConfiguration, hasCommissionAccountResponsibilities } from './stripe-sandbox';
import { isSandboxCheckoutEnabled, resolveSandboxCheckoutProduct, type SandboxCheckoutProduct, SANDBOX_CHECKOUT_FLOW, SANDBOX_CHECKOUT_ORIGIN, SANDBOX_CHECKOUT_PATH, SANDBOX_CHECKOUT_PLATFORM_ID, SANDBOX_CHECKOUT_PRODUCT as fixture, SANDBOX_COMMISSION_FLOW, SANDBOX_COMMISSION_POLICY, SANDBOX_COMMISSION_PRODUCT, SANDBOX_COMMISSION_RATE_BPS } from './stripe-sandbox-checkout-config';

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const TOKEN = /^[a-f0-9]{32}$/;
const SESSION_ID = /^cs_test_[A-Za-z0-9]+$/;
const SESSION_SECONDS = 60 * 60;

export type CheckoutIssue = 'unavailable' | 'webhook_missing' | 'account_unavailable' | 'account_not_ready' | 'commission_terms_mismatch' | 'sold_out' | 'expired' | 'session_pending' | 'stripe_unavailable';
export class CheckoutError extends Error {
  constructor(readonly code: CheckoutIssue) { super(code); }
}

const isCommission = (product: SandboxCheckoutProduct) => product.id === SANDBOX_COMMISSION_PRODUCT.id;
const orderFlow = (product: SandboxCheckoutProduct) => isCommission(product) ? SANDBOX_COMMISSION_FLOW : SANDBOX_CHECKOUT_FLOW;
export function sandboxCommissionCents(amountCents: number) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 1 || amountCents > Math.floor((Number.MAX_SAFE_INTEGER - 5000) / SANDBOX_COMMISSION_RATE_BPS)) {
    throw new CheckoutError('unavailable');
  }
  return Math.floor((amountCents * SANDBOX_COMMISSION_RATE_BPS + 5000) / 10_000);
}

function expectedFee(database: Database, order: TestOrder) {
  if (!isCommission(order.product)) return 0;
  const row = queryOne(database, 'SELECT * FROM stripe_sandbox_commission_orders WHERE order_id = ?', [order.id]);
  const expected = sandboxCommissionCents(order.amountCents);
  if (!row || row.policy !== SANDBOX_COMMISSION_POLICY || row.fee_payer !== 'account' || row.loss_payer !== 'stripe'
    || row.currency !== order.currency || row.fee_base_cents !== order.amountCents || row.rate_bps !== SANDBOX_COMMISSION_RATE_BPS
    || row.expected_fee_cents !== expected || expected <= 0 || expected >= order.amountCents) throw new CheckoutError('unavailable');
  return expected;
}

type TestOrder = {
  id: string;
  token: string;
  accountId: string;
  product: SandboxCheckoutProduct;
  amountCents: number;
  currency: string;
  status: 'awaiting_payment' | 'paid' | 'expired';
  sessionId: string | null;
  expiresAt: number;
  paidAt: string | null;
};

function localOrigin() {
  if (!isSandboxCheckoutEnabled()) throw new CheckoutError('unavailable');
  const origin = getAppUrl();
  if (origin !== SANDBOX_CHECKOUT_ORIGIN) throw new CheckoutError('unavailable');
  return origin;
}

function toOrder(row: Record<string, unknown>): TestOrder {
  const product = resolveSandboxCheckoutProduct(String(row.product_id), String(row.merchant_id));
  if (!product || Number(row.amount_cents) !== product.amountCents || row.currency !== product.currency) throw new CheckoutError('unavailable');
  return {
    id: String(row.id), token: String(row.public_token), accountId: String(row.stripe_account_id), product,
    amountCents: Number(row.amount_cents), currency: String(row.currency), status: row.status as TestOrder['status'],
    sessionId: row.session_id ? String(row.session_id) : null, expiresAt: Number(row.expires_at),
    paidAt: row.paid_at ? String(row.paid_at) : null
  };
}

function byToken(database: Database, token: string) {
  const row = queryOne(database, 'SELECT * FROM stripe_sandbox_checkout_orders WHERE public_token = ?', [token]);
  return row ? toOrder(row) : null;
}

function getBinding(database: Database, requireActive = true, product: SandboxCheckoutProduct = fixture) {
  return queryOne(database, `SELECT b.stripe_account_id, b.charges_enabled
    FROM merchant_stripe_sandbox_accounts b JOIN merchants m ON m.id = b.merchant_id
    WHERE b.merchant_id = ? AND (? = 0 OR m.status = 'active') AND b.stripe_account_id IS NOT NULL`, [product.merchantId, Number(requireActive)]);
}

function getStock(database: Database, product: SandboxCheckoutProduct = fixture) {
  const row = queryOne(database, `SELECT p.stock,
      (SELECT COUNT(*) FROM stripe_sandbox_checkout_orders o
       WHERE o.product_id = p.id AND o.status = 'awaiting_payment' AND o.expires_at > 0) AS reserved
    FROM stripe_sandbox_checkout_products p WHERE p.id = ? AND p.merchant_id = ? AND p.price_cents = ? AND p.currency = ?`,
  [product.id, product.merchantId, product.amountCents, product.currency]);
  return row ? Math.max(0, Number(row.stock) - Number(row.reserved)) : 0;
}

export async function getSandboxCheckoutOverview(product: SandboxCheckoutProduct = fixture) {
  localOrigin();
  const database = await getDatabase();
  const binding = getBinding(database, true, product);
  return {
    stock: getStock(database, product),
    physicalStock: Number(queryOne(database, 'SELECT stock FROM stripe_sandbox_checkout_products WHERE id = ? AND merchant_id = ?', [product.id, product.merchantId])?.stock ?? 0),
    accountBound: Boolean(binding?.stripe_account_id),
    chargesEnabled: Boolean(binding?.charges_enabled),
    configuration: getStripeSandboxConfiguration()
  };
}

export async function getSandboxCheckoutOrder(token: string) {
  if (!isSandboxCheckoutEnabled() || !TOKEN.test(token)) return null;
  const database = await getDatabase();
  const order = byToken(database, token);
  if (!order) return null;
  const commissionCheck = isCommission(order.product)
    ? queryOne(database, 'SELECT status FROM stripe_sandbox_commission_payment_checks WHERE order_id = ?', [order.id])
    : undefined;
  return { id: order.id, title: order.product.title, status: order.status, paidAt: order.paidAt,
    commission: isCommission(order.product) ? {
      expectedCents: expectedFee(database, order), rateBps: SANDBOX_COMMISSION_RATE_BPS,
      feeMismatch: commissionCheck?.status === 'mismatch'
    } : null,
    accountBound: getBinding(database, true, order.product)?.stripe_account_id === order.accountId,
    expiredByTime: order.expiresAt > 0 && order.expiresAt <= Math.floor(Date.now() / 1000) };
}

// The route selects its own product. No money, merchant or Stripe account data is accepted from the client.
export async function createSandboxCheckoutOrder(submissionId: string, product: SandboxCheckoutProduct = fixture) {
  localOrigin();
  if (!UUID.test(submissionId)) throw new CheckoutError('unavailable');
  const database = await getDatabase();
  const previous = queryOne(database, 'SELECT public_token, product_id, merchant_id FROM stripe_sandbox_checkout_orders WHERE submission_id = ?', [submissionId]);
  if (previous) {
    if (previous.product_id !== product.id || previous.merchant_id !== product.merchantId) throw new CheckoutError('unavailable');
    persistDatabase(database);
    return String(previous.public_token);
  }
  const binding = getBinding(database, true, product);
  if (!binding) throw new CheckoutError('account_unavailable');
  if (getStock(database, product) < 1) throw new CheckoutError('sold_out');
  const token = randomUUID().replaceAll('-', '');
  const id = `sandbox_${randomUUID()}`;
  database.run('BEGIN');
  try {
    database.run(`INSERT INTO stripe_sandbox_checkout_orders
      (id, public_token, submission_id, product_id, merchant_id, stripe_account_id, amount_cents, currency, status, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_payment', ?, ?)`,
    [id, token, submissionId, product.id, product.merchantId, String(binding.stripe_account_id),
      product.amountCents, product.currency, 0, new Date().toISOString()]);
    if (isCommission(product)) {
      database.run(`INSERT INTO stripe_sandbox_commission_orders
        (order_id, policy, fee_payer, loss_payer, fee_base_cents, rate_bps, expected_fee_cents, currency)
        VALUES (?, ?, 'account', 'stripe', ?, ?, ?, ?)`,
      [id, SANDBOX_COMMISSION_POLICY, product.amountCents, SANDBOX_COMMISSION_RATE_BPS, sandboxCommissionCents(product.amountCents), product.currency]);
    }
    database.run('COMMIT');
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }
  persistDatabase(database);
  return token;
}

function validatedSession(session: Stripe.Checkout.Session, order: TestOrder) {
  return order.expiresAt > 0 && session.livemode === false && SESSION_ID.test(session.id)
    && session.mode === 'payment' && session.client_reference_id === order.id
    && session.metadata?.morrow_flow === orderFlow(order.product) && session.metadata?.order_id === order.id
    && session.amount_total === order.amountCents && session.currency === order.currency
    && session.expires_at === order.expiresAt && (!order.sessionId || order.sessionId === session.id);
}

function hostedUrl(url: string | null, sessionId: string) {
  if (!url) throw new CheckoutError('session_pending');
  const parsed = new URL(url);
  if (parsed.origin !== 'https://checkout.stripe.com' || parsed.username || parsed.password
    || ![`/c/pay/${sessionId}`, `/g/pay/${sessionId}`, `/pay/${sessionId}`].includes(parsed.pathname)) {
    throw new CheckoutError('stripe_unavailable');
  }
  return parsed.toString();
}

async function getVerifiedSandboxMerchant(accountId: string, product: SandboxCheckoutProduct = fixture) {
  const stripe = getStripe();
  const platform = await stripe.accounts.retrieve();
  if (platform.id !== SANDBOX_CHECKOUT_PLATFORM_ID) throw new CheckoutError('account_unavailable');
  const account = await stripe.accounts.retrieve(accountId);
  if (account.id !== accountId) throw new CheckoutError('account_unavailable');
  if (isCommission(product) && !hasCommissionAccountResponsibilities(account)) throw new CheckoutError('commission_terms_mismatch');
  assertSandboxAccountOwnership(account, product.merchantId);
  return account;
}

export async function inspectSandboxPaymentReadiness(product: SandboxCheckoutProduct = fixture) {
  localOrigin();
  const database = await getDatabase();
  const binding = getBinding(database, true, product);
  if (!binding) throw new CheckoutError('account_unavailable');
  const account = await getVerifiedSandboxMerchant(String(binding.stripe_account_id), product);
  const requirements = account.requirements;
  const fields = [...new Set([...(requirements?.currently_due ?? []), ...(requirements?.past_due ?? [])])];
  const categories = new Set<string>();
  for (const field of fields) {
    if (field === 'external_account' || field.startsWith('external_account.')) categories.add('测试结算账户资料');
    else if (field === 'tos_acceptance' || field.startsWith('tos_acceptance.')) categories.add('服务条款确认');
    else if (field === 'business_type' || /^(business_profile|company)\./.test(field)) categories.add('测试商家业务资料');
    else if (/^(individual|representative|person|owners|directors)([._]|$)/.test(field)) categories.add('测试身份或代表人资料');
    else categories.add('其他账户资料');
  }
  const cardStatus = account.capabilities?.card_payments;
  return {
    cardStatus: cardStatus === 'active' || cardStatus === 'inactive' || cardStatus === 'pending' ? cardStatus : 'unknown' as const,
    chargesEnabled: account.charges_enabled === true,
    detailsSubmitted: account.details_submitted === true,
    requirementCategories: [...categories],
    verificationPending: Boolean(requirements?.pending_verification?.length),
    ready: account.charges_enabled === true && cardStatus === 'active'
  };
}

function reserveCheckoutInventory(database: Database, token: string, accountId: string) {
  // sql.js serializes this synchronous section in the single sandbox process.
  const order = byToken(database, token);
  if (!order || order.accountId !== accountId || getBinding(database, true, order.product)?.stripe_account_id !== accountId) throw new CheckoutError('account_unavailable');
  if (order.status === 'expired') throw new CheckoutError('expired');
  if (order.status === 'paid') return order;
  if (order.expiresAt) return order;
  if (getStock(database, order.product) < 1) throw new CheckoutError('sold_out');
  order.expiresAt = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  database.run('UPDATE stripe_sandbox_checkout_orders SET expires_at = ? WHERE id = ?', [order.expiresAt, order.id]);
  persistDatabase(database);
  return order;
}

export async function startSandboxHostedCheckout(token: string): Promise<string | null> {
  const origin = localOrigin();
  assertStripeSandboxConfiguration();
  if (!getStripeSandboxConfiguration().webhookConfigured) throw new CheckoutError('webhook_missing');
  if (!TOKEN.test(token)) throw new CheckoutError('unavailable');
  const database = await getDatabase();
  const current = byToken(database, token);
  if (!current) throw new CheckoutError('unavailable');
  if (current.status === 'paid') return null;
  if (current.status === 'expired') throw new CheckoutError('expired');
  if (getBinding(database, true, current.product)?.stripe_account_id !== current.accountId) throw new CheckoutError('account_unavailable');
  const account = await getVerifiedSandboxMerchant(current.accountId, current.product);
  if (!account.charges_enabled || account.capabilities?.card_payments !== 'active') throw new CheckoutError('account_not_ready');

  const feeCents = expectedFee(database, current);
  const metadata = { morrow_flow: orderFlow(current.product), order_id: current.id };
  const order = reserveCheckoutInventory(database, token, current.accountId);
  if (order.status === 'paid') return null;
  const stripe = getStripe();
  const orderUrl = `${origin}${SANDBOX_CHECKOUT_PATH}/${token}`;
  const options = { stripeAccount: order.accountId };
  if (!order.sessionId && order.expiresAt - Math.floor(Date.now() / 1000) < 30 * 60) {
    // A replay first needs the same request parameters. Don't make a new session for an uncertain attempt.
    throw new CheckoutError('expired');
  }
  const session = order.sessionId
    ? await stripe.checkout.sessions.retrieve(order.sessionId, options)
    : await stripe.checkout.sessions.create({
        mode: 'payment', payment_method_types: ['card'], adaptive_pricing: { enabled: false },
        allow_promotion_codes: false, automatic_tax: { enabled: false },
        line_items: [{ price_data: { currency: order.currency, unit_amount: order.amountCents,
          product_data: { name: order.product.title } }, quantity: 1 }],
        client_reference_id: order.id,
        metadata,
        payment_intent_data: { metadata, ...(feeCents ? { application_fee_amount: feeCents } : {}) },
        expires_at: order.expiresAt,
        success_url: `${orderUrl}?checkout=returned`, cancel_url: `${orderUrl}?checkout=cancelled`
      }, { ...options, idempotencyKey: `morrow-sandbox-checkout-${order.id}` });
  if (!validatedSession(session, order)) throw new CheckoutError('stripe_unavailable');
  const latest = byToken(database, token);
  if (latest?.status === 'paid') return null;
  if (latest?.status === 'expired') throw new CheckoutError('expired');
  if (!latest || (latest.sessionId && latest.sessionId !== session.id)
    || getBinding(database, true, order.product)?.stripe_account_id !== order.accountId) throw new CheckoutError('account_unavailable');
  database.run(`UPDATE stripe_sandbox_checkout_orders SET session_id = ? WHERE id = ? AND status = 'awaiting_payment' AND (session_id IS NULL OR session_id = ?)`, [session.id, order.id, session.id]);
  persistDatabase(database);
  if (session.status === 'expired') throw new CheckoutError('expired');
  if (session.status !== 'open' || session.payment_status !== 'unpaid') return null;
  return hostedUrl(session.url, session.id);
}

// Sandbox-only read-back for one paid USD order. This does not move money or mutate the ledger.
export async function inspectSandboxCommissionFees(token: string) {
  localOrigin();
  if (!TOKEN.test(token)) throw new CheckoutError('unavailable');
  const database = await getDatabase();
  const order = byToken(database, token);
  if (!order || !isCommission(order.product) || order.status !== 'paid') throw new CheckoutError('unavailable');
  const expected = expectedFee(database, order);
  const check = queryOne(database, 'SELECT * FROM stripe_sandbox_commission_payment_checks WHERE order_id = ?', [order.id]);
  const receipt = queryOne(database, 'SELECT payment_intent_id FROM stripe_sandbox_checkout_receipts WHERE order_id = ? AND stripe_account_id = ?', [order.id, order.accountId]);
  const pending = { status: 'pending' as const };
  const mismatch = { status: 'mismatch' as const };
  if (!check || !receipt || check.status === 'mismatch' || check.intent_fee_cents !== expected) return mismatch;
  if (getBinding(database, false, order.product)?.stripe_account_id !== order.accountId) return mismatch;
  if (typeof check.charge_id !== 'string' || !/^ch_[A-Za-z0-9]+$/.test(check.charge_id)) return pending;
  await getVerifiedSandboxMerchant(order.accountId, order.product);
  const stripe = getStripe();
  const objectId = (obj: string | { id: string } | null | undefined) => typeof obj === 'string' ? obj : obj?.id;
  const [charge, fees] = await Promise.all([
    stripe.charges.retrieve(check.charge_id, { expand: ['balance_transaction'] }, { stripeAccount: order.accountId }),
    stripe.applicationFees.list({ charge: check.charge_id, limit: 2, expand: ['data.balance_transaction'] })
  ]);
  if (charge.id !== check.charge_id || charge.livemode !== false || charge.status !== 'succeeded' || !charge.paid || !charge.captured
    || charge.amount !== order.amountCents || charge.amount_captured !== order.amountCents || charge.currency !== order.currency
    || objectId(charge.payment_intent) !== receipt.payment_intent_id || charge.application_fee_amount !== expected
    || charge.amount_refunded !== 0 || charge.disputed || charge.transfer_data) return mismatch;
  if (!fees.data.length) return pending;
  if (fees.has_more || fees.data.length !== 1) return mismatch;
  const fee = fees.data[0];
  if (fee.livemode !== false || objectId(fee.account) !== order.accountId || objectId(fee.charge) !== charge.id
    || fee.amount !== expected || fee.currency !== order.currency || fee.refunded || (fee.amount_refunded ?? 0) !== 0) return mismatch;
  const merchantTx = charge.balance_transaction;
  const platformTx = fee.balance_transaction;
  if (!merchantTx || typeof merchantTx === 'string' || !platformTx || typeof platformTx === 'string') return pending;
  if (merchantTx.currency !== order.currency || platformTx.currency !== order.currency
    || objectId(merchantTx.source) !== charge.id || objectId(platformTx.source) !== fee.id
    || merchantTx.amount !== order.amountCents || platformTx.type !== 'application_fee' || platformTx.amount !== expected
    || platformTx.fee !== 0 || platformTx.net !== expected || !['pending', 'available'].includes(platformTx.status)) return mismatch;
  const details = merchantTx.fee_details;
  const nonnegativeCents = (value: number) => Number.isSafeInteger(value) && value >= 0;
  if (!Array.isArray(details) || !nonnegativeCents(merchantTx.fee) || !nonnegativeCents(merchantTx.net)
    || details.some(item => item.currency !== order.currency || !nonnegativeCents(item.amount))) return mismatch;
  // Only the USD card processing + expected application fee split is in scope; never guess other fees or FX.
  const supported = details.every(item => ['stripe_fee', 'application_fee'].includes(item.type));
  const appFee = details.filter(item => item.type === 'application_fee').reduce((sum, item) => sum + item.amount, 0);
  const processorLines = details.filter(item => item.type === 'stripe_fee');
  if (!supported || appFee !== expected) return mismatch;
  if (processorLines.length === 0) return pending;
  const processing = processorLines.reduce((sum, item) => sum + item.amount, 0);
  if (appFee + processing !== merchantTx.fee || merchantTx.net !== order.amountCents - merchantTx.fee) return mismatch;
  return { status: 'matched' as const, platformFeeCents: fee.amount, stripeFeeCents: processing, merchantNetCents: merchantTx.net,
    platformFundsAvailable: platformTx.status === 'available' };
}

// Caller must have verified Stripe's signature on the original event body.
export async function applyVerifiedSandboxCheckoutEvent(event: Stripe.Event) {
  if (!isSandboxCheckoutEnabled() || event.livemode !== false) return 'ignored';
  if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.expired') return 'ignored';
  const snapshot = event.data.object;
  const tagged = snapshot.metadata?.morrow_flow === SANDBOX_CHECKOUT_FLOW || snapshot.metadata?.morrow_flow === SANDBOX_COMMISSION_FLOW;
  if (!tagged) return 'ignored';
  if (!SESSION_ID.test(snapshot.id) || !snapshot.metadata?.order_id || !event.account) return 'mismatch';
  const database = await getDatabase();
  const row = queryOne(database, 'SELECT * FROM stripe_sandbox_checkout_orders WHERE id = ?', [snapshot.metadata.order_id]);
  if (!row || !resolveSandboxCheckoutProduct(String(row.product_id), String(row.merchant_id))
    || row.stripe_account_id !== event.account || !validatedSession(snapshot, toOrder(row))) return 'mismatch';
  const order = toOrder(row);
  const binding = getBinding(database, false, order.product);
  if (binding?.stripe_account_id !== event.account) return 'mismatch';
  if (row.status === 'paid' || row.status === 'expired') {
    // Safe after a disk persistence failure and retry in the same single process.
    persistDatabase(database);
    return 'duplicate';
  }

  const stripe = getStripe();
  const options = { stripeAccount: event.account };
  const session = await stripe.checkout.sessions.retrieve(snapshot.id, options);
  if (!validatedSession(session, order)) return 'mismatch';
  const completed = event.type === 'checkout.session.completed';
  let paymentIntentId: string | null = null;
  let commissionCheck: { chargeId: string | null; intentFee: number | null; status: 'pending' | 'mismatch' } | null = null;
  if (completed) {
    if (session.status !== 'complete' || session.payment_status !== 'paid') return 'ignored';
    paymentIntentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id ?? null;
    if (!paymentIntentId) return 'mismatch';
    const intent = await stripe.paymentIntents.retrieve(paymentIntentId, options);
    if (intent.id !== paymentIntentId || intent.livemode !== false || intent.status !== 'succeeded'
      || intent.amount !== order.amountCents || intent.amount_received !== order.amountCents || intent.currency !== order.currency
      || intent.transfer_data !== null && intent.transfer_data !== undefined
      || intent.metadata?.morrow_flow !== orderFlow(order.product) || intent.metadata?.order_id !== order.id) return 'mismatch';
    const fee = intent.application_fee_amount ?? 0;
    if (isCommission(order.product)) {
      const expected = expectedFee(database, order);
      const charge = typeof intent.latest_charge === 'string' ? intent.latest_charge : intent.latest_charge?.id;
      const chargeId = charge && /^ch_[A-Za-z0-9]+$/.test(charge) ? charge : null;
      // Payment and fees are different facts. Never claim collected funds from a PaymentIntent alone.
      commissionCheck = { chargeId, intentFee: Number.isSafeInteger(fee) ? fee : null, status: fee === expected ? 'pending' : 'mismatch' };
    } else if (fee !== 0) return 'mismatch';
  } else if (session.status !== 'expired' || session.payment_status !== 'unpaid') return 'ignored';

  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`UPDATE stripe_sandbox_checkout_orders SET status = ?, session_id = ?, paid_at = ?
      WHERE id = ? AND status = 'awaiting_payment' AND stripe_account_id = ? AND (session_id IS NULL OR session_id = ?)`,
    [completed ? 'paid' : 'expired', session.id, completed ? now : null, order.id, event.account, session.id]);
    if (database.getRowsModified() !== 1) {
      database.run('ROLLBACK');
      return 'duplicate';
    }
    if (completed) {
      database.run(`UPDATE stripe_sandbox_checkout_products SET stock = stock - 1 WHERE id = ? AND merchant_id = ? AND stock >= 1`, [order.product.id, order.product.merchantId]);
      if (database.getRowsModified() !== 1) throw new Error('sandbox_inventory_mismatch');
      database.run(`INSERT INTO stripe_sandbox_checkout_receipts
        (order_id, stripe_account_id, session_id, payment_intent_id, event_id, amount_cents, currency, paid_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [order.id, event.account, session.id, paymentIntentId, event.id, order.amountCents, order.currency, now]);
      if (commissionCheck) {
        database.run(`INSERT INTO stripe_sandbox_commission_payment_checks (order_id, charge_id, intent_fee_cents, status)
          VALUES (?, ?, ?, ?)`, [order.id, commissionCheck.chargeId, commissionCheck.intentFee, commissionCheck.status]);
      }
    }
    database.run('COMMIT');
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }
  persistDatabase(database);
  return 'processed';
}
