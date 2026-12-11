const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const Module = require('node:module');
const { randomUUID } = require('node:crypto');
const Stripe = require('stripe');
const root = path.resolve(__dirname, '..');
if (process.cwd() !== root) throw new Error('Run from morrow-app');
require('./load-local-typescript.cjs')();
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...args) {
  return resolve.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, parent, ...args);
};
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'morrow-commission-test-'));
Object.assign(process.env, {
  MORROW_DB_PATH: path.join(tmp, 'test.db'), MORROW_STRIPE_SANDBOX: '0', MORROW_STRIPE_SANDBOX_CHECKOUT: '0',
  STRIPE_SECRET_KEY: 'sk_test_FICTIONAL', NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: '', STRIPE_WEBHOOK_SECRET: 'whsec_FICTIONAL', NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3002'
});
const config = require('../lib/stripe-sandbox-checkout-config.ts');
const { getDatabase, queryOne } = require('../lib/db.ts');
const { initializeSandboxCheckout } = require('../lib/stripe-sandbox-checkout-schema.ts');
const checkout = require('../lib/stripe-sandbox-checkout.ts');
const { assertSandboxAccountOwnership, hasCommissionAccountResponsibilities } = require('../lib/stripe-sandbox.ts');
const { getStripe } = require('../lib/stripe.ts');
const { POST } = require('../app/api/stripe/webhook/route.ts');
const product = config.SANDBOX_COMMISSION_PRODUCT;
const account = { id: 'acct_FICTIONALSTANDARD', type: 'standard', country: 'US', default_currency: 'usd',
  controller: { is_controller: true, fees: { payer: 'account' }, losses: { payments: 'stripe' }, requirement_collection: 'stripe', stripe_dashboard: { type: 'full' } },
  metadata: { merchant_id: product.merchantId, morrow_environment: 'sandbox', morrow_fixture: config.SANDBOX_COMMISSION_FIXTURE },
  charges_enabled: true, details_submitted: true, capabilities: { card_payments: 'active' } };
let tests = 0;
async function check(name, run) { await run(); ++tests; console.log(`PASS ${name}`); }
let created = 0;
const sessions = new Map();
let feeOverride = null;
let dataOverride = {};
let includeFee = true;
let balanceReady = true;
let balanceDelta = 0;
let feeObjectDelta = 0;
let platformId = config.SANDBOX_CHECKOUT_PLATFORM_ID;
let platformBalanceDelta = 0;
function request(session, { id = 'evt_' + randomUUID(), accountId = account.id, live = false, valid = true, flow } = {}) {
  const object = flow ? { ...session, metadata: { ...session.metadata, morrow_flow: flow } } : session;
  const body = JSON.stringify({ id, type: 'checkout.session.completed', livemode: live, account: accountId, data: { object } });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload: body, secret: valid ? 'whsec_FICTIONAL' : 'whsec_WRONG' });
  return POST(new Request('http://127.0.0.1:3002/api/stripe/webhook', { method: 'POST', headers: { 'stripe-signature': signature }, body }));
}
(async () => {
  const db = await getDatabase();
  const row = token => queryOne(db, 'SELECT * FROM stripe_sandbox_checkout_orders WHERE public_token = ?', [token]);
  const count = table => Number(queryOne(db, `SELECT COUNT(*) AS n FROM ${table}`).n);
  const now = new Date().toISOString();
  db.run('INSERT INTO merchants (id, name, created_at) VALUES (?, ?, ?)', [product.merchantId, 'Fictional commission', now]);
  db.run('INSERT INTO merchant_stripe_sandbox_accounts (merchant_id, stripe_account_id, onboarding_key, charges_enabled, created_at) VALUES (?, ?, ?, 1, ?)', [product.merchantId, account.id, randomUUID(), now]);
  initializeSandboxCheckout(db);
  Object.assign(process.env, { MORROW_STRIPE_SANDBOX: '1', MORROW_STRIPE_SANDBOX_CHECKOUT: '1' });
  const stripe = getStripe();
  stripe._requestSender._request = () => { throw new Error('Network forbidden'); };
  stripe.accounts.retrieve = async id => id ? (assert.equal(id, account.id), account) : { id: platformId };
  stripe.checkout.sessions.create = async (params, opts) => {
    assert.equal(opts.stripeAccount, account.id);
    assert.equal(opts.idempotencyKey, `morrow-sandbox-checkout-${params.client_reference_id}`);
    assert.equal(params.payment_intent_data.application_fee_amount, 20);
    assert.equal(params.payment_intent_data.transfer_data, undefined);
    assert.equal(params.line_items[0].price_data.unit_amount, 1000);
    assert.equal(params.line_items[0].price_data.currency, 'usd');
    assert.equal(params.metadata.morrow_flow, config.SANDBOX_COMMISSION_FLOW);
    const id = `cs_test_FICTIONAL${++created}`;
    const s = { id, mode: 'payment', status: 'open', payment_status: 'unpaid', livemode: false, amount_total: 1000, currency: 'usd', expires_at: params.expires_at,
      client_reference_id: params.client_reference_id, metadata: params.metadata, url: `https://checkout.stripe.com/g/pay/${id}` };
    sessions.set(id, s); return { ...s };
  };
  stripe.checkout.sessions.retrieve = async (id, opts) => { assert.equal(opts.stripeAccount, account.id); return { ...sessions.get(id) }; };
  stripe.paymentIntents.retrieve = async (id, opts) => {
    assert.equal(opts.stripeAccount, account.id);
    const s = [...sessions.values()].find(s => s.payment_intent === id);
    return { id, livemode: false, status: 'succeeded', amount: 1000, amount_received: 1000, currency: 'usd', metadata: s.metadata, transfer_data: null,
      latest_charge: 'ch_' + id.slice(3), application_fee_amount: feeOverride ?? 20, ...dataOverride };
  };
  stripe.charges.retrieve = async (id, params, opts) => {
    assert.equal(opts.stripeAccount, account.id); assert.deepEqual(params.expand, ['balance_transaction']);
    const p = 'pi_' + id.slice(3);
    return { id, payment_intent: p, amount: 1000, amount_captured: 1000, currency: 'usd', livemode: false, status: 'succeeded', paid: true, captured: true,
      application_fee_amount: 20, amount_refunded: 0, disputed: false, transfer_data: null,
      balance_transaction: balanceReady ? { id: 'txn_MERCHANT', source: id, amount: 1000, fee: 79, net: 921 + balanceDelta, currency: 'usd',
        fee_details: [{ type: 'application_fee', amount: 20, currency: 'usd' }, { type: 'stripe_fee', amount: 59, currency: 'usd' }] } : null };
  };
  stripe.applicationFees.list = async params => {
    assert.equal(params.limit, 2);
    return { has_more: false, data: includeFee ? [{ id: 'fee_' + params.charge, account: account.id, charge: params.charge,
      livemode: false, amount: 20 + feeObjectDelta, currency: 'usd', refunded: false, amount_refunded: 0,
      balance_transaction: balanceReady ? { id: 'txn_PLATFORM', source: 'fee_' + params.charge, type: 'application_fee', amount: 20,
        fee: 0, net: 20 + platformBalanceDelta, currency: 'usd', status: 'pending' } : null }] : [] };
  };
  await check('2% fee rounds in integer cents without decimal currency arithmetic', () => {
    assert.equal(checkout.sandboxCommissionCents(1000), 20);
    assert.equal(checkout.sandboxCommissionCents(1025), 21);
    assert.equal(checkout.sandboxCommissionCents(1024), 20);
    for (const x of [0, -1, 0.5, Infinity, Number.MAX_SAFE_INTEGER]) assert.throws(() => checkout.sandboxCommissionCents(x));
  });
  await check('account fee payer and Stripe loss payer are independent mandatory gates', () => {
    assert.equal(hasCommissionAccountResponsibilities(account), true);
    assert.doesNotThrow(() => assertSandboxAccountOwnership(account, product.merchantId));
    for (const c of [{ ...account.controller, fees: { payer: 'application_custom' } }, { ...account.controller, losses: { payments: 'application' } }, { ...account.controller, is_controller: false }]) {
      assert.throws(() => assertSandboxAccountOwnership({ ...account, controller: c }, product.merchantId));
    }
    assert.throws(() => assertSandboxAccountOwnership({ ...account, metadata: { ...account.metadata, merchant_id: 'OTHER' } }, product.merchantId));
  });
  let token;
  await check('fee snapshot creates atomically and survives duplicate submission', async () => {
    const submission = randomUUID();
    [token] = await Promise.all([checkout.createSandboxCheckoutOrder(submission, product), checkout.createSandboxCheckoutOrder(submission, product)]);
    assert.equal(count('stripe_sandbox_checkout_orders'), 1);
    const policy = queryOne(db, 'SELECT * FROM stripe_sandbox_commission_orders WHERE order_id = ?', [row(token).id]);
    assert.equal(policy.expected_fee_cents, 20); assert.equal(policy.rate_bps, 200);
    assert.throws(() => db.run('UPDATE stripe_sandbox_commission_orders SET expected_fee_cents = 30'), /immutable/);
    assert.throws(() => db.run('DELETE FROM stripe_sandbox_commission_orders'), /immutable/);
    await assert.rejects(() => checkout.createSandboxCheckoutOrder(submission), /unavailable/);
  });
  await check('wrong platform or responsibility change cannot reserve stock or create session', async () => {
    platformId = 'acct_OTHER';
    await assert.rejects(() => checkout.startSandboxHostedCheckout(token), /account_unavailable/);
    platformId = config.SANDBOX_CHECKOUT_PLATFORM_ID;
    account.controller.losses.payments = 'application';
    await assert.rejects(() => checkout.startSandboxHostedCheckout(token), /commission_terms_mismatch/);
    account.controller.losses.payments = 'stripe';
    assert.equal(row(token).expires_at, 0); assert.equal(created, 0);
  });
  let s;
  await check('one 20 cent application fee is attached and same session reused', async () => {
    const url = await checkout.startSandboxHostedCheckout(token); s = sessions.get(row(token).session_id);
    assert.equal(url, s.url); assert.equal(await checkout.startSandboxHostedCheckout(token), url); assert.equal(created, 1);
  });
  s.status = 'complete'; s.payment_status = 'paid'; s.payment_intent = 'pi_FICTIONALPAID';
  await check('signature, livemode, account, flow and amount mismatches reject payment', async () => {
    for (const opts of [{ valid: false }, { live: true }, { accountId: 'acct_OTHER' }, { flow: config.SANDBOX_CHECKOUT_FLOW }]) assert.equal((await request(s, opts)).status, 400);
    dataOverride = { amount_received: 999 }; assert.equal((await request(s)).status, 400); dataOverride = {};
    assert.equal(count('stripe_sandbox_checkout_receipts'), 0);
  });
  await check('concurrent callbacks settle payment and one fee check exactly once', async () => {
    const results = await Promise.all([request(s), request(s), request(s)]);
    assert.ok(results.every(r => r.status === 200)); assert.equal(row(token).status, 'paid');
    assert.equal(count('stripe_sandbox_checkout_receipts'), 1); assert.equal(count('stripe_sandbox_commission_payment_checks'), 1);
    assert.equal(queryOne(db, 'SELECT stock FROM stripe_sandbox_checkout_products WHERE id = ?', [product.id]).stock, 0);
  });
  await check('20 cent platform receipt and 59 cent merchant Stripe fee match separate balances', async () => {
    const fees = await checkout.inspectSandboxCommissionFees(token);
    assert.equal(fees.status, 'matched'); assert.equal(fees.platformFeeCents, 20); assert.equal(fees.stripeFeeCents, 59); assert.equal(fees.merchantNetCents, 921);
    assert.equal(fees.platformFundsAvailable, false);
  });
  await check('delayed application fee or balance transaction stays pending, never becomes zero', async () => {
    includeFee = false; assert.equal((await checkout.inspectSandboxCommissionFees(token)).status, 'pending'); includeFee = true;
    balanceReady = false; assert.equal((await checkout.inspectSandboxCommissionFees(token)).status, 'pending'); balanceReady = true;
  });
  await check('actual fee and merchant/platform balance discrepancies remain separate from paid status', async () => {
    feeObjectDelta = 1; assert.equal((await checkout.inspectSandboxCommissionFees(token)).status, 'mismatch'); feeObjectDelta = 0;
    balanceDelta = 1; assert.equal((await checkout.inspectSandboxCommissionFees(token)).status, 'mismatch'); balanceDelta = 0;
    platformBalanceDelta = 1; assert.equal((await checkout.inspectSandboxCommissionFees(token)).status, 'mismatch'); platformBalanceDelta = 0;
    assert.equal(row(token).status, 'paid');
  });
  await check('unexpected fee does not turn a real successful payment back into unpaid', async () => {
    db.run('UPDATE stripe_sandbox_checkout_products SET stock = 1 WHERE id = ?', [product.id]);
    const other = await checkout.createSandboxCheckoutOrder(randomUUID(), product);
    await checkout.startSandboxHostedCheckout(other);
    const badFee = sessions.get(row(other).session_id); badFee.status = 'complete'; badFee.payment_status = 'paid'; badFee.payment_intent = 'pi_FICTIONALBADFEE';
    feeOverride = 30;
    assert.equal((await request(badFee)).status, 200);
    assert.equal(row(other).status, 'paid');
    assert.equal((await checkout.getSandboxCheckoutOrder(other)).commission.feeMismatch, true);
    assert.equal((await checkout.inspectSandboxCommissionFees(other)).status, 'mismatch');
    feeOverride = null;
  });
  await check('fee checks and ordinary CNY ledger remain isolated and immutable', () => {
    assert.throws(() => db.run('UPDATE stripe_sandbox_commission_payment_checks SET status = "pending"'), /immutable/);
    for (const t of ['orders', 'products', 'financial_events', 'withdrawals']) assert.equal(count(t), 0);
  });
  db.close(); console.log(`${tests} commission test groups passed. All SDK calls mocked; no external requests or .env reads.`);
})().catch(e => { console.error(e); process.exitCode = 1; });
