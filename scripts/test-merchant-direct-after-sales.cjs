// Isolated tests for stages 4–6: refunds, fees, inventory restore, suspended merchant.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { randomUUID } = require('node:crypto');
const Stripe = require('stripe');
const root = path.resolve(__dirname, '..');
assert.equal(process.cwd(), root);
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'fewori-aftersale-test-'));
Object.assign(process.env, {
  FEWORI_DB_PATH: path.join(scratch, 'test.db'), FEWORI_KYC_UPLOAD_DIR: path.join(scratch, 'files'),
  FEWORI_STRIPE_SANDBOX: '0', FEWORI_STRIPE_SANDBOX_CHECKOUT: '1', FEWORI_SANDBOX_PAYMENT_FLOW: 'merchant_direct',
  STRIPE_SECRET_KEY: 'sk_test_FICTIONAL', NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_FICTIONAL',
  STRIPE_WEBHOOK_SECRET: 'whsec_FICTIONAL_AFTERSALE', STRIPE_CONNECT_COUNTRY: 'US', NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3002'
});
require('./load-local-typescript.cjs')();
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...args) {
  return resolve.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, parent, ...args);
};
const { getDatabase, queryOne, writeDatabase } = require('../lib/db.ts');
process.env.FEWORI_STRIPE_SANDBOX = '1';
const { getStripe } = require('../lib/stripe.ts');
const { SANDBOX_CHECKOUT_PLATFORM_ID } = require('../lib/stripe-sandbox-checkout-config.ts');
const { MERCHANT_DIRECT_FLOW } = require('../lib/merchant-direct-config.ts');
const { approveKycAndProvision, provisionApprovedSandboxMerchant, getMerchantProvisioning } = require('../lib/stripe-merchant-provisioning.ts');
const kyc = require('../lib/kyc.ts');
const { getMerchantStripeAccount, syncMerchantStripeAccount } = require('../lib/stripe-connect.ts');
const { saveKycDocumentFile } = require('../lib/kyc-uploads.ts');
const { createProduct, getProductById } = require('../lib/products.ts');
const { getMerchantShippingTemplates } = require('../lib/shipping.ts');
const { submitProductForReview, approveProductReview } = require('../lib/product-moderation.ts');
const orders = require('../lib/orders.ts');
const platform = require('../lib/platform-payments.ts');
const direct = require('../lib/merchant-direct-payments.ts');
const afterSales = require('../lib/merchant-direct-after-sales.ts');
const { setMerchantStatus } = require('../lib/ops.ts');
const { POST } = require('../app/api/stripe/webhook/route.ts');
const stripe = getStripe();
stripe._requestSender._request = () => { throw Error('External HTTP forbidden'); };

const accounts = new Map(), accountKeys = new Map(), sessions = new Map(), intents = new Map(), charges = new Map(), refundsByCharge = new Map();
let db, productId, slug, account, sessionCalls = 0, passed = 0;
const merchant = 'mer_1', admin = 'adm_demo_platform';

stripe.accounts.retrieve = async id => id ? { ...accounts.get(id) } : {
  id: SANDBOX_CHECKOUT_PLATFORM_ID, country: 'HK', default_currency: 'hkd', charges_enabled: false
};
stripe.accounts.create = async (payload, opts) => {
  let result = accountKeys.get(opts.idempotencyKey);
  if (!result) {
    result = {
      id: 'acct_FICTIONAL_AS' + (accounts.size + 1), type: 'express', country: 'US', default_currency: 'usd',
      metadata: payload.metadata, details_submitted: false, charges_enabled: false, payouts_enabled: false,
      capabilities: { card_payments: 'inactive' },
      requirements: { currently_due: ['business'], pending_verification: [], past_due: [] }
    };
    accounts.set(result.id, result); accountKeys.set(opts.idempotencyKey, result);
  }
  return result;
};
stripe.checkout.sessions.create = async (params, opts) => {
  sessionCalls++;
  assert.equal(opts.stripeAccount, account.id);
  const id = 'cs_test_as_' + sessionCalls;
  const amount = params.line_items.reduce((n, line) => n + line.price_data.unit_amount * line.quantity, 0);
  const s = {
    id, livemode: false, mode: params.mode, currency: 'usd', amount_total: amount,
    metadata: params.metadata, expires_at: params.expires_at, status: 'open', payment_status: 'unpaid',
    client_reference_id: params.client_reference_id, url: 'https://checkout.stripe.com/g/pay/' + id
  };
  sessions.set(id, s);
  return { ...s };
};
stripe.checkout.sessions.retrieve = async (id, opts) => { assert.equal(opts.stripeAccount, account.id); return { ...sessions.get(id) }; };
stripe.checkout.sessions.expire = async (id, opts) => {
  assert.equal(opts.stripeAccount, account.id);
  const s = sessions.get(id); s.status = 'expired'; s.payment_status = 'unpaid'; return { ...s };
};
stripe.paymentIntents.retrieve = async (id, opts) => { assert.equal(opts.stripeAccount, account.id); return { ...intents.get(id) }; };
stripe.charges.retrieve = async (id, params, opts) => {
  const options = opts || (params && params.stripeAccount ? params : undefined);
  const expandParams = params && params.expand ? params : {};
  assert.ok(options && options.stripeAccount === account.id);
  const charge = charges.get(id);
  assert.ok(charge, 'missing charge ' + id);
  const copy = { ...charge };
  if (expandParams.expand && expandParams.expand.includes('balance_transaction') && charge._balanceTransaction) {
    copy.balance_transaction = { ...charge._balanceTransaction };
  } else {
    copy.balance_transaction = charge._balanceTransaction ? charge._balanceTransaction.id : null;
  }
  return copy;
};
stripe.refunds.list = async (params, opts) => {
  assert.equal(opts.stripeAccount, account.id);
  return { data: [...(refundsByCharge.get(params.charge) || [])], has_more: false };
};
stripe.transfers.create = async () => { throw Error('Must not transfer'); };

const buyer = {
  customerEmail: 'aftersale@example.com', customerName: 'Aftersale buyer', customerPhone: '13800000001',
  shippingCountry: 'US', shippingProvince: 'CA', shippingCity: 'Test City', shippingAddress: 'Fixture address'
};
const order = () => orders.createOrderFromProduct({ ...buyer, productSlug: slug });
const stock = () => Number(queryOne(db, 'SELECT stock FROM products WHERE id=?', [productId]).stock);

const send = (type, object, data = {}) => {
  const { accountId = account.id, id = 'evt_' + randomUUID() } = data;
  const payload = JSON.stringify({ id, type, account: accountId, livemode: false, data: { object } });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  return POST(new Request('http://127.0.0.1:3002/api/stripe/webhook', {
    method: 'POST', headers: { 'stripe-signature': signature }, body: payload
  }));
};

async function check(name, testFn) { await testFn(); passed++; console.log('PASS ' + name); }

async function submit(merchantId) {
  const detail = await kyc.getMerchantKycDetail(merchantId);
  const profile = {
    legalName: 'Fixture Trading LLC', entityType: 'llc', tradingName: 'Fixture Trading', registrationNumber: 'FAKE-ONLY',
    registeredAddress: 'Fictional registered address', operatingAddress: 'Fictional operating address',
    contactName: 'Fixture contact', contactEmail: 'fixture@example.com', contactPhone: '0000000000',
    website: 'https://accessible.stripe.com', industry: 'Retail',
    businessDescription: 'Fictional sandbox only test products', expectedMonthlyVolumeCents: 100000,
    averageOrderValueCents: 2000, salesCountries: 'US', fulfillmentModel: 'self_fulfilled'
  };
  assert.equal(await kyc.saveMerchantKycBusiness(merchantId, profile), 'saved');
  const doc = await saveKycDocumentFile(
    new File(['%PDF-1.4\nFictional registration attachment'], 'fixture.pdf', { type: 'application/pdf' }),
    detail.case.id
  );
  assert.equal(await kyc.addMerchantKycDocument(merchantId, { ...doc, documentType: 'business_registration' }), 'uploaded');
  assert.equal((await kyc.submitMerchantKyc(merchantId, null, true)).ok, true);
  return detail.case.id;
}

function attachPaidArtifacts(session) {
  const intentId = 'pi_' + session.id;
  const chargeId = 'ch_' + session.id;
  const fee = 59;
  session.status = 'complete';
  session.payment_status = 'paid';
  session.payment_intent = intentId;
  intents.set(intentId, {
    id: intentId, livemode: false, status: 'succeeded', currency: 'usd',
    amount: session.amount_total, amount_received: session.amount_total,
    latest_charge: chargeId, metadata: session.metadata,
    on_behalf_of: null, transfer_group: null, transfer_data: null, application_fee_amount: null
  });
  charges.set(chargeId, {
    id: chargeId, livemode: false, paid: true, captured: true, status: 'succeeded', currency: 'usd',
    amount: session.amount_total, amount_captured: session.amount_total, amount_refunded: 0, disputed: false,
    payment_intent: intentId, metadata: session.metadata,
    _balanceTransaction: {
      id: 'txn_' + chargeId, currency: 'usd', amount: session.amount_total, fee,
      net: session.amount_total - fee, source: chargeId, status: 'available',
      available_on: Math.floor(Date.now() / 1000),
      fee_details: [{ amount: fee, currency: 'usd', type: 'stripe_fee' }]
    }
  });
  refundsByCharge.set(chargeId, []);
  return { intentId, chargeId, fee };
}

async function pay(next) {
  await direct.startMerchantDirectCheckout(next.publicToken);
  const row = await direct.getMerchantDirectOrder(next.id);
  const session = sessions.get(row.session_id);
  const artifacts = attachPaidArtifacts(session);
  const res = await send('checkout.session.completed', session);
  assert.equal(res.status, 200);
  assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'paid');
  return { row: await direct.getMerchantDirectOrder(next.id), session, ...artifacts };
}

async function main() {
  db = await getDatabase();
  const caseId = await submit(merchant);
  assert.equal((await approveKycAndProvision(caseId, admin)).ok, true);
  assert.equal((await getMerchantProvisioning(merchant)).status, 'bound');
  account = accounts.get((await getMerchantStripeAccount(merchant)).stripeAccountId);
  assert.ok(account);
  account.details_submitted = true;
  account.charges_enabled = true;
  account.capabilities.card_payments = 'active';
  account.requirements.currently_due = [];
  await syncMerchantStripeAccount(account, merchant);

  const [template] = await getMerchantShippingTemplates(merchant);
  productId = await createProduct({
    merchantId: merchant,
    title: 'Aftersale beach shorts',
    description: 'Fixture',
    priceCents: 9900,
    stock: 20,
    imageUrl: 'data:image/svg+xml,%3Csvg/%3E',
    shippingTemplateId: template.id,
    refundPolicyId: null
  });
  slug = (await getProductById(productId, merchant)).slug;
  await platform.savePlatformPrice(merchant, productId, 2000, 175);
  const review = await submitProductForReview(productId, merchant, 'usr_demo_merchant');
  assert.equal(review.ok, true);
  assert.equal((await approveProductReview(review.reviewId, admin)).ok, true);
  assert.equal(await direct.merchantDirectAvailability(merchant), null);

  await check('suspended merchant cannot create order', async () => {
    await setMerchantStatus(merchant, 'suspended');
    await assert.rejects(() => order(), /暂停/);
    await setMerchantStatus(merchant, 'active');
    // Re-sync stripe readiness after status flip
    assert.equal(await direct.merchantDirectAvailability(merchant), null);
  });

  await check('full refund via Stripe readback restores stock once', async () => {
    const next = await order();
    const before = stock();
    const paid = await pay(next);
    assert.equal(stock(), before - 1);
    const applied = await afterSales.applyDirectRefundRequest({
      orderId: next.id,
      amountCents: Number(paid.row.amount_cents),
      reason: 'changed mind',
      token: next.publicToken
    });
    assert.equal(applied.ok, true);
    const decided = await afterSales.decideDirectAfterSale({
      requestId: applied.requestId,
      approve: true,
      actor: { role: 'merchant', id: 'usr_fixture', merchantId: merchant }
    });
    assert.equal(decided.ok, true);
    assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'paid');

    const charge = charges.get(paid.chargeId);
    charge.amount_refunded = charge.amount;
    refundsByCharge.set(paid.chargeId, [{
      id: 're_full_' + paid.chargeId, amount: charge.amount, status: 'succeeded', charge: paid.chargeId
    }]);
    const res = await send('charge.refunded', charge);
    assert.equal(res.status, 200);
    assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'refunded');
    assert.equal(stock(), before);
    const row = await direct.getMerchantDirectOrder(next.id);
    assert.ok(row.inventory_restored_at);
    assert.equal(Number(row.refunded_cents), charge.amount);
    assert.equal(Number(row.processing_fee_cents), 59);

    const res2 = await send('charge.refunded', charge, { id: 'evt_dup_' + randomUUID() });
    assert.equal(res2.status, 200);
    assert.equal(stock(), before);
  });

  await check('partial refund does not restore stock or mark refunded', async () => {
    const next = await order();
    const before = stock();
    const paid = await pay(next);
    const amount = Number(paid.row.amount_cents);
    const partial = Math.floor(amount / 2);
    const applied = await afterSales.applyDirectRefundRequest({
      orderId: next.id,
      amountCents: partial,
      reason: 'partial please',
      token: next.publicToken,
      kind: 'refund'
    });
    assert.equal(applied.ok, true);
    await afterSales.decideDirectAfterSale({
      requestId: applied.requestId,
      approve: true,
      actor: { role: 'merchant', id: 'usr_fixture', merchantId: merchant }
    });
    const charge = charges.get(paid.chargeId);
    charge.amount_refunded = partial;
    refundsByCharge.set(paid.chargeId, [{
      id: 're_part_' + paid.chargeId, amount: partial, status: 'succeeded', charge: paid.chargeId
    }]);
    const synced = await afterSales.syncMerchantDirectRefundFromStripe(next.id);
    assert.equal(synced, 'partial');
    assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'paid');
    assert.equal(stock(), before - 1);
    const row = await direct.getMerchantDirectOrder(next.id);
    assert.equal(row.inventory_restored_at, null);
    assert.equal(Number(row.refunded_cents), partial);
    assert.equal(await afterSales.getOpenAfterSale(next.id), null);
    const listed = await afterSales.listAfterSalesForOrder(next.id);
    assert.equal(listed[0].status, 'closed');
    assert.match(
      afterSales.afterSaleStatusLabel(listed[0], 'paid', partial, amount),
      /已部分退款/
    );
  });

  await check('missing balance transaction fee stays pending not zero', async () => {
    const next = await order();
    const paid = await pay(next);
    const charge = charges.get(paid.chargeId);
    delete charge._balanceTransaction;
    writeDatabase(db, `
      UPDATE sandbox_merchant_direct_orders
      SET processing_fee_cents = NULL, net_cents = NULL, reconciliation_status = 'pending', balance_transaction_id = NULL
      WHERE order_id = ?
    `, [next.id]);
    const result = await afterSales.syncMerchantDirectRefundFromStripe(next.id);
    assert.equal(result, 'pending_fee');
    const row = await direct.getMerchantDirectOrder(next.id);
    assert.equal(row.processing_fee_cents, null);
    assert.equal(row.net_cents, null);
    const listed = await afterSales.listMerchantDirectReconciliation(merchant);
    const mine = listed.find(item => item.orderId === next.id);
    assert.ok(mine);
    assert.equal(mine.processingFeeCents, null);
  });

  await check('approve button does not mark order refunded without Stripe', async () => {
    const next = await order();
    await pay(next);
    const applied = await afterSales.applyDirectRefundRequest({
      orderId: next.id,
      amountCents: Number((await direct.getMerchantDirectOrder(next.id)).amount_cents),
      reason: 'want refund',
      token: next.publicToken
    });
    assert.equal(applied.ok, true);
    await afterSales.decideDirectAfterSale({
      requestId: applied.requestId,
      approve: true,
      actor: { role: 'admin', id: admin }
    });
    assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'paid');
    const open = await afterSales.getOpenAfterSale(next.id);
    assert.equal(open.status, 'approved_waiting_stripe');
  });

  await check('auto-confirm after provisional 14 days on page open helper', async () => {
    const next = await order();
    await pay(next);
    const shipped = await orders.shipOrder({
      orderId: next.id, merchantId: merchant, carrier: 'UPS', trackingNumber: '1ZFIXTURE'
    });
    assert.equal(shipped.ok, true);
    const old = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString();
    writeDatabase(db, 'UPDATE orders SET shipped_at = ? WHERE id = ?', [old, next.id]);
    const beforeConfirm = queryOne(db, 'SELECT settlement_available_at FROM orders WHERE id=?', [next.id]);
    const changed = await afterSales.maybeAutoConfirmDirectOrder(next.publicToken);
    assert.equal(changed, true);
    const confirmed = await orders.getOrderByToken(next.publicToken);
    assert.ok(confirmed.confirmedAt);
    const afterConfirm = queryOne(db, 'SELECT settlement_available_at FROM orders WHERE id=?', [next.id]);
    assert.equal(afterConfirm.settlement_available_at, beforeConfirm.settlement_available_at);
  });

  await check('paid notify fires only on awaiting_payment to paid transition', async () => {
    const next = await order();
    await pay(next);
    const countNotices = () => Number(queryOne(db, `
      SELECT COUNT(*) AS n FROM merchant_notifications
      WHERE merchant_id = ? AND type = 'order_paid' AND body LIKE ?
    `, [merchant, '%' + next.orderNumber + '%']).n);
    const afterPay = countNotices();
    assert.ok(afterPay >= 1);
    // Reconcile on an already-paid order (buyer page open) must not notify again.
    assert.equal(await direct.reconcileMerchantDirectPayment(next.publicToken), 'paid');
    assert.equal(await direct.reconcileMerchantDirectPayment(next.publicToken), 'paid');
    assert.equal(countNotices(), afterPay);
  });

  console.log(passed + ' after-sale / reconciliation checks passed. Isolated database and mock Stripe only.');
}

main().catch(error => { console.error(error.stack); process.exitCode = 1; });
