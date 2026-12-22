// Isolated integration test: never loads local credentials or sends network requests.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { randomUUID } = require('node:crypto');
const Stripe = require('stripe');
const root = path.resolve(__dirname, '..');
assert.equal(process.cwd(), root);
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'fewori-direct-test-'));
Object.assign(process.env, {
  FEWORI_DB_PATH: path.join(scratch, 'test.db'), FEWORI_KYC_UPLOAD_DIR: path.join(scratch, 'files'),
  FEWORI_STRIPE_SANDBOX: '0', FEWORI_STRIPE_SANDBOX_CHECKOUT: '1', FEWORI_SANDBOX_PAYMENT_FLOW: 'merchant_direct',
  STRIPE_SECRET_KEY: 'sk_test_FICTIONAL', NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_FICTIONAL',
  STRIPE_WEBHOOK_SECRET: 'whsec_FICTIONAL_DIRECT', STRIPE_CONNECT_COUNTRY: 'US', NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3002'
});
require('./load-local-typescript.cjs')();
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...args) {
  return resolve.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, parent, ...args);
};
const { getDatabase, queryOne } = require('../lib/db.ts');
process.env.FEWORI_STRIPE_SANDBOX = '1';
const { getStripe } = require('../lib/stripe.ts');
const { SANDBOX_CHECKOUT_PLATFORM_ID } = require('../lib/stripe-sandbox-checkout-config.ts');
const { MERCHANT_DIRECT_FLOW } = require('../lib/merchant-direct-config.ts');
const { approveKycAndProvision, provisionApprovedSandboxMerchant, getMerchantProvisioning } = require('../lib/stripe-merchant-provisioning.ts');
const kyc = require('../lib/kyc.ts');
const { getMerchantStripeAccount, getStripeOnboardingStatus, syncMerchantStripeAccount } = require('../lib/stripe-connect.ts');
const { saveKycDocumentFile } = require('../lib/kyc-uploads.ts');
const { createProduct, getProductById } = require('../lib/products.ts');
const { getMerchantShippingTemplates } = require('../lib/shipping.ts');
const { submitProductForReview, approveProductReview } = require('../lib/product-moderation.ts');
const orders = require('../lib/orders.ts');
const platform = require('../lib/platform-payments.ts');
const direct = require('../lib/merchant-direct-payments.ts');
const { ensureFinanceData, getFinanceSummary } = require('../lib/finance.ts');
const { POST } = require('../app/api/stripe/webhook/route.ts');
const stripe = getStripe();
stripe._requestSender._request = () => { throw Error('External HTTP forbidden'); };
const accounts = new Map(), accountKeys = new Map(), sessions = new Map(), intents = new Map();
let db, productId, slug, account, sessionCalls = 0, passed = 0, failProvision = false, wrongPlatform = false, dropSessionResponse = false;
const merchant = 'mer_1', admin = 'adm_demo_platform';
stripe.accounts.retrieve = async id => id ? { ...accounts.get(id) } : {
  id: wrongPlatform ? 'acct_wrong' : SANDBOX_CHECKOUT_PLATFORM_ID, country: 'HK', default_currency: 'hkd', charges_enabled: false
};
stripe.accounts.create = async (payload, opts) => {
  assert.equal(payload.type, 'express');
  assert.equal(payload.country, 'US');
  assert.equal(payload.metadata.fewori_environment, 'sandbox');
  assert.equal(payload.settings.payouts.schedule.interval, 'manual');
  assert.deepEqual(Object.keys(payload.company), ['name']);
  assert.equal(payload.tos_acceptance, undefined);
  let result = accountKeys.get(opts.idempotencyKey);
  if (!result) {
    result = { id: `acct_FICTIONAL${accounts.size + 1}`, type: 'express', country: 'US', default_currency: 'usd',
      metadata: payload.metadata, details_submitted: false, charges_enabled: false, payouts_enabled: false,
      capabilities: { card_payments: 'inactive' }, requirements: { currently_due: ['business'], pending_verification: [], past_due: [] } };
    accounts.set(result.id, result); accountKeys.set(opts.idempotencyKey, result);
  }
  if (failProvision) throw Error('Synthetic timeout after remote creation');
  return result;
};
stripe.checkout.sessions.create = async (params, opts) => {
  sessionCalls++;
  assert.equal(opts.stripeAccount, account.id);
  assert.equal(opts.idempotencyKey, 'merchant-direct-' + params.client_reference_id);
  for (const name of ['transfer_group', 'transfer_data', 'on_behalf_of', 'application_fee_amount']) {
    assert.equal(params.payment_intent_data[name], undefined);
  }
  assert.deepEqual(params.payment_method_types, ['card']);
  assert.equal(params.line_items[0].price_data.product_data.name, 'Fictional sandbox beach shorts');
  assert.equal(params.line_items[1].price_data.product_data.name, '运费');
  const id = 'cs_test_' + sessionCalls;
  const s = { id, livemode: false, mode: params.mode, currency: 'usd', amount_total: params.line_items.reduce((n, line) => n+line.price_data.unit_amount*line.quantity, 0),
    metadata: params.metadata, expires_at: params.expires_at, status: 'open', payment_status: 'unpaid', client_reference_id: params.client_reference_id,
    url: 'https://checkout.stripe.com/g/pay/' + id };
  sessions.set(id, s);
  if (dropSessionResponse) throw Error('Synthetic network timeout');
  return { ...s };
};
stripe.checkout.sessions.retrieve = async (id, opts) => { assert.equal(opts.stripeAccount, account.id); return { ...sessions.get(id) }; };
stripe.checkout.sessions.expire = async (id, opts) => { assert.equal(opts.stripeAccount, account.id); const s = sessions.get(id); assert.ok(s); s.status = 'expired'; s.payment_status = 'unpaid'; return { ...s }; };
stripe.checkout.sessions.list = async (params, opts) => { assert.equal(opts.stripeAccount, account.id); return { data: [...sessions.values()].map(s => ({ ...s })) }; };
stripe.paymentIntents.retrieve = async (id, opts) => { assert.equal(opts.stripeAccount, account.id); return { ...intents.get(id) }; };
stripe.transfers.create = async () => { throw Error('Must not transfer'); };
const buyer = { customerEmail: 'fixture@example.com', customerName: 'Fictional buyer', customerPhone: '13800000000',
  shippingCountry: 'US', shippingProvince: 'CA', shippingCity: 'Test City', shippingAddress: 'Fixture address, never shipped' };
const order = () => orders.createOrderFromProduct({ ...buyer, productSlug: slug });
const stock = () => Number(queryOne(db, 'SELECT stock FROM products WHERE id=?', [productId]).stock);
const count = name => Number(queryOne(db, `SELECT count(*) AS n FROM ${name}`).n);
const send = (type, object, data = {}) => {
  const { accountId = account.id, sign = true, live = false, id = 'evt_' + randomUUID() } = data;
  const payload = JSON.stringify({ id, type, ...(accountId ? { account: accountId } : {}), livemode: live, data: { object } });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: sign ? process.env.STRIPE_WEBHOOK_SECRET : 'whsec_WRONG' });
  return POST(new Request('http://127.0.0.1:3002/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': signature }, body: payload }));
};
async function check(name, test) { await test(); passed++; console.log('PASS ' + name); }
async function submit(merchantId) {
  const detail = await kyc.getMerchantKycDetail(merchantId);
  const profile = { legalName:'Fixture Trading LLC', entityType:'llc', tradingName:'Fixture Trading', registrationNumber:'FAKE-ONLY',
    registeredAddress:'Fictional registered address', operatingAddress:'Fictional operating address', contactName:'Fixture contact',
    contactEmail:'fixture@example.com', contactPhone:'0000000000', website:'https://accessible.stripe.com', industry:'Retail',
    businessDescription:'Fictional sandbox only test products', expectedMonthlyVolumeCents:100000, averageOrderValueCents:2000,
    salesCountries:'US', fulfillmentModel:'self_fulfilled' };
  assert.equal(await kyc.saveMerchantKycBusiness(merchantId, profile), 'saved');
  const doc = await saveKycDocumentFile(new File(['%PDF-1.4\nFictional registration attachment'], 'fixture.pdf', {type:'application/pdf'}), detail.case.id);
  assert.equal(await kyc.addMerchantKycDocument(merchantId, { ...doc, documentType:'business_registration' }), 'uploaded');
  assert.equal((await kyc.submitMerchantKyc(merchantId, null, true)).ok, true);
  return detail.case.id;
}
function markPaid(session) {
  session.status = 'complete'; session.payment_status = 'paid'; session.payment_intent = 'pi_' + session.id;
  intents.set(session.payment_intent, { id:session.payment_intent, livemode:false, status:'succeeded', currency:'usd', amount:session.amount_total,
    amount_received:session.amount_total, latest_charge:'ch_' + session.id, metadata:session.metadata });
  return session;
}

async function main() {
  db = await getDatabase();
  const caseId = await submit(merchant);
  await check('submitting does not create a Stripe account; approving automatically binds it', async () => {
    assert.equal(accounts.size, 0);
    assert.equal(await provisionApprovedSandboxMerchant(caseId), 'ineligible');
    assert.equal(accounts.size, 0);
    assert.equal((await approveKycAndProvision(caseId, admin)).ok, true);
    assert.equal((await getMerchantProvisioning(merchant)).status, 'bound');
    account = accounts.get((await getMerchantStripeAccount(merchant)).stripeAccountId);
    assert.equal(accounts.size, 1);
    assert.equal(await provisionApprovedSandboxMerchant(caseId), 'bound');
    assert.equal(accountKeys.size, 1);
  });
  await check('unknown remote result keeps approval; retry reuses the original account creation key', async () => {
    db.run('INSERT INTO merchants(id,name,created_at) VALUES (?,?,?)',['mer_fixture2','Fixture 2',new Date().toISOString()]);
    const other = await submit('mer_fixture2');
    failProvision = true;
    assert.equal((await approveKycAndProvision(other, admin)).ok, true);
    assert.equal((await getMerchantProvisioning('mer_fixture2')).status, 'failed');
    assert.equal((await kyc.getMerchantKycEligibility('mer_fixture2')).approved, true);
    failProvision = false;
    assert.equal(await provisionApprovedSandboxMerchant(other), 'bound');
    assert.equal(accounts.size, 2);
  });
  const [template] = await getMerchantShippingTemplates(merchant);
  productId = await createProduct({ merchantId:merchant,title:'Fictional sandbox beach shorts',description:'Fixture',priceCents:9900,stock:8,
    imageUrl:'data:image/svg+xml,%3Csvg/%3E', shippingTemplateId:template.id, refundPolicyId:null });
  slug = (await getProductById(productId, merchant)).slug;
  await platform.savePlatformPrice(merchant, productId, 2000, 175);
  const review = await submitProductForReview(productId, merchant, 'usr_demo_merchant');
  assert.equal(review.ok, true);
  assert.equal((await approveProductReview(review.reviewId, admin)).ok, true);
  await check('product cannot be ordered after approval alone; card capability is required', async () => {
    await assert.rejects(order, /Stripe 验证/);
    account.details_submitted = true; account.charges_enabled = true;
    await assert.rejects(order, /卡支付/);
    account.capabilities.card_payments = 'active'; account.requirements.currently_due = [];
    await syncMerchantStripeAccount(account, merchant);
    assert.equal((await getStripeOnboardingStatus(account.id)).cardPaymentsActive, true);
    assert.equal(account.payouts_enabled, false); // Payout capability is outside the basic payment gate.
    assert.equal(await direct.merchantDirectAvailability(merchant), null);
  });
  let o, s;
  await check('new USD checkout uses only connected account, actual product and approved quote', async () => {
    o = await order();
    assert.equal(o.totalCents, 2175); assert.equal(o.currency, 'USD');
    assert.equal(await platform.getPlatformOrder(o.id), null);
    assert.equal((await orders.markOrderPaid(o.publicToken)).ok, false);
    const before = stock();
    const urls = await Promise.all([direct.startMerchantDirectCheckout(o.publicToken), direct.startMerchantDirectCheckout(o.publicToken)]);
    assert.equal(urls[0], urls[1]); assert.equal(sessionCalls, 1); assert.equal(stock(), before - 1);
    s = sessions.get((await direct.getMerchantDirectOrder(o.id)).session_id);
    assert.equal(s.metadata.fewori_flow, MERCHANT_DIRECT_FLOW);
  });
  await check('bad signature, live, platform scope, wrong tenant and wrong amount cannot update the order', async () => {
    markPaid(s);
    assert.equal((await send('checkout.session.completed', s, {sign:false})).status, 400);
    assert.equal((await send('checkout.session.completed', s, {live:true})).status, 400);
    assert.equal((await send('checkout.session.completed', s, {accountId:null})).status, 409);
    assert.equal((await send('checkout.session.completed', s, {accountId:'acct_FICTIONAL2'})).status, 409);
    assert.equal((await send('checkout.session.completed', {...s,amount_total:42})).status, 409);
    const intent = intents.get(s.payment_intent); intent.amount_received = 1;
    assert.equal((await send('checkout.session.completed', s)).status, 409);
    intent.amount_received = s.amount_total;
    assert.equal((await orders.getOrderByToken(o.publicToken)).status, 'awaiting_payment');
  });
  await check('duplicate Stripe events leave one payment and one consumed reservation', async () => {
    const before = stock(), id = 'evt_repeat';
    const responses = await Promise.all([send('checkout.session.completed', s, {id}), send('checkout.session.completed', s, {id})]);
    responses.forEach(r => assert.equal(r.status, 200));
    assert.equal((await orders.getOrderByToken(o.publicToken)).status, 'paid');
    assert.equal((await direct.getMerchantDirectOrder(o.id)).inventory_state, 'consumed');
    assert.equal(stock(), before); assert.equal(count('sandbox_merchant_direct_events'), 1);
    assert.equal(await direct.getMerchantDirectOrder(o.id,'mer_fixture2'), null);
    assert.throws(() => db.run('UPDATE sandbox_merchant_direct_orders SET amount_cents=1 WHERE order_id=?',[o.id]), /immutable/);
  });
  await check('confirmed receipt and finance never create a platform settlement or commission', async () => {
    await orders.shipOrder({ orderId:o.id, merchantId:merchant, carrier:'Test', trackingNumber:'TEST-ONLY' });
    const confirmation = await orders.confirmOrderReceipt(o.publicToken);
    assert.equal(confirmation.ok, true); assert.equal(confirmation.settlementAvailableAt, null);
    await ensureFinanceData();
    assert.equal((await getFinanceSummary(merchant)).paidOrderCount, 0);
    for (const name of ['platform_payment_orders','platform_payment_ledger','platform_settlement_transfers','financial_events']) assert.equal(count(name),0);
    await assert.rejects(() => platform.settlePlatformOrder(o.id,admin), /暂停/);
  });
  await check('paused merchant, wrong sandbox and unavailable callback block payment creation', async () => {
    db.run("UPDATE merchants SET status='suspended' WHERE id=?",[merchant]);
    await assert.rejects(order, /不能接受|已被暂停/);
    db.run("UPDATE merchants SET status='active' WHERE id=?",[merchant]);
    wrongPlatform=true; await assert.rejects(order, /不匹配/); wrongPlatform=false;
    const secret=process.env.STRIPE_WEBHOOK_SECRET; delete process.env.STRIPE_WEBHOOK_SECRET;
    await assert.rejects(order,/回调/); process.env.STRIPE_WEBHOOK_SECRET=secret;
  });
  await check('verified Stripe expiry releases the reservation exactly once', async () => {
    const next = await order(), before=stock();
    await direct.startMerchantDirectCheckout(next.publicToken);
    const session = sessions.get((await direct.getMerchantDirectOrder(next.id)).session_id);
    session.status='expired';
    await send('checkout.session.expired',session); await send('checkout.session.expired',session);
    assert.equal(stock(),before); assert.equal((await orders.getOrderByToken(next.publicToken)).status,'cancelled');
  });
  await check('signed scoped webhook recovers an unknown Checkout result without repeating payment', async () => {
    const next=await order(); dropSessionResponse=true;
    await assert.rejects(() => direct.startMerchantDirectCheckout(next.publicToken));
    dropSessionResponse=false; const attempts=sessionCalls;
    assert.equal((await direct.getMerchantDirectOrder(next.id)).session_id,null);
    const session=markPaid(sessions.get('cs_test_'+attempts));
    assert.equal((await send('checkout.session.completed',session)).status,200);
    assert.equal((await orders.getOrderByToken(next.publicToken)).status,'paid'); assert.equal(sessionCalls,attempts);
  });
  await check('return or manual check reconciles only the original paid session even when no webhook arrived', async () => {
    const next = await order(), before = stock();
    await direct.startMerchantDirectCheckout(next.publicToken);
    const row = await direct.getMerchantDirectOrder(next.id);
    const session = sessions.get(row.session_id), attempts = sessionCalls, oldEvents = count('sandbox_merchant_direct_events');
    assert.equal(await direct.reconcileMerchantDirectPayment('invalid-token'), 'not_applicable');
    assert.equal(await direct.reconcileMerchantDirectPayment(next.publicToken), 'waiting');
    const unsigned = {...session, status:'complete', payment_status:'paid'};
    assert.equal((await send('checkout.session.completed', unsigned, {sign:false})).status, 400);
    assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'awaiting_payment');
    markPaid(session);
    const intent = intents.get(session.payment_intent), originalMerchant = intent.metadata.merchant_id;
    intent.metadata = {...intent.metadata, merchant_id:'mer_fixture2'};
    await assert.rejects(() => direct.reconcileMerchantDirectPayment(next.publicToken), /资金归属不匹配/);
    intent.metadata = {...intent.metadata, merchant_id:originalMerchant};
    assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'awaiting_payment');
    assert.equal(await direct.reconcileMerchantDirectPayment(next.publicToken), 'paid');
    assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'paid');
    assert.equal((await direct.getMerchantDirectOrder(next.id)).inventory_state, 'consumed');
    assert.equal(count('sandbox_merchant_direct_events'), oldEvents);
    assert.equal(await direct.reconcileMerchantDirectPayment(next.publicToken), 'paid');
    assert.equal((await send('checkout.session.completed', session)).status, 200);
    assert.equal(count('sandbox_merchant_direct_events'), oldEvents + 1);
    assert.equal(stock(), before - 1);
    assert.equal(sessionCalls, attempts);
  });
  await check('rechecking a Stripe-verified expiry releases stock only once', async () => {
    const next = await order(), before = stock();
    await direct.startMerchantDirectCheckout(next.publicToken);
    const session = sessions.get((await direct.getMerchantDirectOrder(next.id)).session_id);
    session.status = 'expired';
    assert.equal(await direct.reconcileMerchantDirectPayment(next.publicToken), 'expired');
    assert.equal(await direct.reconcileMerchantDirectPayment(next.publicToken), 'expired');
    assert.equal((await send('checkout.session.expired', session)).status, 200);
    assert.equal(stock(), before);
    assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'cancelled');
  });
  await check('buyer cancel closes open session and releases reserved stock once', async () => {
    const next = await order(), before = stock();
    await direct.startMerchantDirectCheckout(next.publicToken);
    const sessionId = (await direct.getMerchantDirectOrder(next.id)).session_id;
    const result = await direct.cancelMerchantDirectAwaitingOrder(next.publicToken);
    assert.equal(result.ok, true);
    assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'cancelled');
    assert.equal((await direct.getMerchantDirectOrder(next.id)).inventory_state, 'released');
    assert.equal(sessions.get(sessionId).status, 'expired');
    assert.equal(stock(), before);
    const again = await direct.cancelMerchantDirectAwaitingOrder(next.publicToken);
    assert.equal(again.ok, true);
    assert.equal(again.alreadyCancelled, true);
    assert.equal(stock(), before);
  });
  await check('buyer cancel without bound session keeps reserved stock for review', async () => {
    const next = await order(), before = stock();
    dropSessionResponse = true;
    await assert.rejects(() => direct.startMerchantDirectCheckout(next.publicToken));
    dropSessionResponse = false;
    const row = await direct.getMerchantDirectOrder(next.id);
    assert.equal(row.session_id, null);
    assert.equal(row.inventory_state, 'reserved');
    const result = await direct.cancelMerchantDirectAwaitingOrder(next.publicToken);
    assert.equal(result.ok, false);
    assert.equal(result.needsReview, true);
    assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'awaiting_payment');
    assert.equal(stock(), before - 1);
  });
  await check('admin stuck review keeps reserved stock when Stripe list is empty', async () => {
    const next = await order(), before = stock();
    dropSessionResponse = true;
    await assert.rejects(() => direct.startMerchantDirectCheckout(next.publicToken));
    dropSessionResponse = false;
    // Dropped HTTP response still created a remote object in the mock; remove it to model "list finds nothing".
    sessions.delete('cs_test_' + sessionCalls);
    assert.equal((await direct.getMerchantDirectOrder(next.id)).session_id, null);
    const reviewed = await direct.reviewMerchantDirectOrderForAdmin(next.id);
    assert.equal(reviewed.ok, true);
    assert.equal(reviewed.result, 'waiting');
    assert.match(reviewed.message, /不足以确认/);
    assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'awaiting_payment');
    assert.equal((await direct.getMerchantDirectOrder(next.id)).inventory_state, 'reserved');
    assert.equal(stock(), before - 1);
  });
  await check('admin stuck review recovers orphaned open session then expires and releases once', async () => {
    const next = await order(), before = stock();
    dropSessionResponse = true;
    await assert.rejects(() => direct.startMerchantDirectCheckout(next.publicToken));
    dropSessionResponse = false;
    const orphanId = 'cs_test_' + sessionCalls;
    assert.equal((await direct.getMerchantDirectOrder(next.id)).session_id, null);
    assert.ok(sessions.get(orphanId));
    const reviewed = await direct.reviewMerchantDirectOrderForAdmin(next.id);
    assert.equal(reviewed.ok, true);
    assert.equal(reviewed.result, 'expired');
    assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'cancelled');
    assert.equal((await direct.getMerchantDirectOrder(next.id)).inventory_state, 'released');
    assert.equal(sessions.get(orphanId).status, 'expired');
    assert.equal(stock(), before);
    const again = await direct.reviewMerchantDirectOrderForAdmin(next.id);
    assert.equal(again.ok, true);
    assert.equal(again.result, 'expired');
    assert.equal(stock(), before);
  });
  await check('merchant reconcile of bound expired session releases stock without buyer or webhook', async () => {
    const next = await order(), before = stock();
    await direct.startMerchantDirectCheckout(next.publicToken);
    const session = sessions.get((await direct.getMerchantDirectOrder(next.id)).session_id);
    session.status = 'expired'; session.payment_status = 'unpaid';
    assert.equal(await direct.reconcileMerchantDirectPaymentForMerchant(next.id, merchant), 'expired');
    assert.equal(stock(), before);
    assert.equal((await orders.getOrderByToken(next.publicToken)).status, 'cancelled');
  });
  console.log(`${passed} merchant direct groups passed. Isolated database and mock Stripe only.`);
}
main().catch(error => { console.error(error.stack); process.exitCode = 1; });
