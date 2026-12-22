const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const Stripe = require('stripe');

const root = path.resolve(__dirname, '..');
if (process.cwd() !== root) throw new Error('Run this command from fewori-app');
require('./load-local-typescript.cjs')();
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...args) {
  return resolve.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, parent, ...args);
};
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'fewori-checkout-test-'));
Object.assign(process.env, {
  FEWORI_DB_PATH: path.join(temp, 'isolated.db'), FEWORI_STRIPE_SANDBOX: '0', FEWORI_STRIPE_SANDBOX_CHECKOUT: '0',
  STRIPE_SECRET_KEY: 'sk_test_FICTIONAL', NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: '', STRIPE_WEBHOOK_SECRET: 'whsec_FICTIONAL_CHECKOUT_ONLY',
  NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3002'
});
const { getDatabase, queryOne } = require('../lib/db.ts');
const { initializeSandboxCheckout } = require('../lib/stripe-sandbox-checkout-schema.ts');
const { SANDBOX_CHECKOUT_PLATFORM_ID, SANDBOX_CHECKOUT_PRODUCT, SANDBOX_CHECKOUT_LEGACY_PRODUCT, SANDBOX_CUSTOM_FIXTURE } = require('../lib/stripe-sandbox-checkout-config.ts');
const checkout = require('../lib/stripe-sandbox-checkout.ts');
const { getStripe } = require('../lib/stripe.ts');
const { POST } = require('../app/api/stripe/webhook/route.ts');
const account = {
  id: 'acct_FICTIONAL', type: 'custom', country: 'US', metadata: { merchant_id: SANDBOX_CHECKOUT_PRODUCT.merchantId, fewori_environment: 'sandbox', fewori_fixture: SANDBOX_CUSTOM_FIXTURE },
  charges_enabled: true, details_submitted: true, payouts_enabled: false, capabilities: { card_payments: 'active' }
};
const signatureSecret = process.env.STRIPE_WEBHOOK_SECRET;
const fixtures = new Map();
let platformId = SANDBOX_CHECKOUT_PLATFORM_ID;
let liveSession = false;
let creates = 0;
let passed = 0;
async function check(name, run) { await run(); passed += 1; console.log(`PASS ${name}`); }

function send(type, session, { id = `evt_${randomUUID()}`, accountId = account.id, live = false, valid = true } = {}) {
  const payload = JSON.stringify({ id, type, livemode: live, account: accountId, data: { object: session } });
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: valid ? signatureSecret : 'whsec_MISMATCH' });
  return POST(new Request('http://127.0.0.1:3002/api/stripe/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': signature } }));
}

async function main() {
  const db = await getDatabase();
  const count = table => Number(queryOne(db, `SELECT COUNT(*) AS n FROM ${table}`).n);
  const getRow = token => queryOne(db, 'SELECT * FROM stripe_sandbox_checkout_orders WHERE public_token = ?', [token]);
  await check('regular DB initialization does not create checkout tables', () => {
    assert.equal(queryOne(db, "SELECT name FROM sqlite_master WHERE name = 'stripe_sandbox_checkout_orders'"), undefined);
  });
  db.run('INSERT INTO merchants (id, name, created_at) VALUES (?, ?, ?)', [SANDBOX_CHECKOUT_PRODUCT.merchantId, 'Fictional merchant', new Date().toISOString()]);
  db.run('INSERT INTO merchant_stripe_sandbox_accounts (merchant_id, stripe_account_id, onboarding_key, charges_enabled, created_at) VALUES (?, ?, ?, 1, ?)', [SANDBOX_CHECKOUT_PRODUCT.merchantId, account.id, randomUUID(), new Date().toISOString()]);
  initializeSandboxCheckout(db);
  await check('explicit sandbox and checkout flags required', async () => {
    await assert.rejects(() => checkout.createSandboxCheckoutOrder(randomUUID()), /unavailable/);
    process.env.FEWORI_STRIPE_SANDBOX = '1';
    await assert.rejects(() => checkout.createSandboxCheckoutOrder(randomUUID()), /unavailable/);
  });
  process.env.FEWORI_STRIPE_SANDBOX_CHECKOUT = '1';
  const stripe = getStripe();
  // Strict no-network guard: any SDK method that is not stubbed below fails before HTTP.
  stripe._platformFunctions.createNodeHttpClient = () => { throw new Error('External HTTP is forbidden in offline tests'); };
  stripe._requestSender._request = () => { throw new Error('External Stripe calls are forbidden in offline tests'); };
  stripe.accounts.retrieve = async id => id === undefined ? { id: platformId } : (assert.equal(id, account.id), account);
  stripe.checkout.sessions.create = async (params, opts) => {
    assert.equal(opts.stripeAccount, account.id);
    assert.equal(opts.idempotencyKey, `fewori-sandbox-checkout-${params.client_reference_id}`);
    assert.deepEqual(params.payment_method_types, ['card']);
    assert.equal(params.line_items[0].quantity, 1);
    assert.equal(params.line_items[0].price_data.unit_amount, 1000);
    assert.equal(params.line_items[0].price_data.currency, 'usd');
    assert.equal(params.payment_intent_data.application_fee_amount, undefined);
    assert.equal(params.adaptive_pricing.enabled, false);
    assert.equal(params.automatic_tax.enabled, false);
    const id = `cs_${liveSession ? 'live' : 'test'}_${++creates}`;
    const session = { id, livemode: liveSession, mode: 'payment', status: 'open', payment_status: 'unpaid',
      amount_total: 1000, currency: 'usd', expires_at: params.expires_at, client_reference_id: params.client_reference_id,
      metadata: params.metadata, url: `https://checkout.stripe.com/c/pay/${id}` };
    fixtures.set(id, session);
    return { ...session };
  };
  stripe.checkout.sessions.retrieve = async (id, opts) => {
    assert.equal(opts.stripeAccount, account.id);
    assert.ok(fixtures.has(id));
    return { ...fixtures.get(id) };
  };
  let intentOverride = {};
  stripe.paymentIntents.retrieve = async (id, opts) => {
    assert.equal(opts.stripeAccount, account.id);
    const session = [...fixtures.values()].find(s => s.payment_intent === id);
    assert.ok(session);
    return { id, livemode: false, status: 'succeeded', amount: 1000, amount_received: 1000, currency: 'usd', metadata: session.metadata, ...intentOverride };
  };
  const inventory = async () => (await checkout.getSandboxCheckoutOverview()).physicalStock;
  const initialStock = await inventory();
  let token;
  await check('fixed USD order and repeated submission do not duplicate inventory or orders', async () => {
    const submission = randomUUID();
    [token] = await Promise.all([checkout.createSandboxCheckoutOrder(submission), checkout.createSandboxCheckoutOrder(submission)]);
    assert.equal(count('stripe_sandbox_checkout_orders'), 1);
    assert.equal(getRow(token).amount_cents, 1000);
    assert.equal(getRow(token).currency, 'usd');
    assert.equal(getRow(token).expires_at, 0);
    assert.equal((await checkout.getSandboxCheckoutOverview()).stock, initialStock);
  });
  await check('missing webhook, wrong platform, live key, and unready merchant prevent session creation', async () => {
    delete process.env.STRIPE_WEBHOOK_SECRET;
    await assert.rejects(() => checkout.startSandboxHostedCheckout(token), /webhook_missing/);
    process.env.STRIPE_WEBHOOK_SECRET = signatureSecret;
    platformId = 'acct_UNRELATED';
    await assert.rejects(() => checkout.startSandboxHostedCheckout(token), /account_unavailable/);
    platformId = SANDBOX_CHECKOUT_PLATFORM_ID;
    process.env.STRIPE_SECRET_KEY = 'sk_live_FICTIONAL';
    await assert.rejects(() => checkout.startSandboxHostedCheckout(token), /test_key_required/);
    process.env.STRIPE_SECRET_KEY = 'sk_test_FICTIONAL';
    account.charges_enabled = false;
    await assert.rejects(() => checkout.startSandboxHostedCheckout(token), /account_not_ready/);
    account.charges_enabled = true;
    assert.equal(creates, 0);
    assert.equal(getRow(token).expires_at, 0);
  });
  let session;
  await check('scoped Checkout retries reuse the same signed order, URL and session', async () => {
    const url = await checkout.startSandboxHostedCheckout(token);
    session = fixtures.get(getRow(token).session_id);
    assert.equal(url, session.url);
    assert.equal(await checkout.startSandboxHostedCheckout(token), url);
    assert.equal(creates, 1);
    assert.equal(await inventory(), initialStock);
    assert.equal((await checkout.getSandboxCheckoutOverview()).stock, initialStock - 1);
  });
  await check('official g/pay Checkout is accepted but foreign hosts and wrong sessions are rejected', async () => {
    const original = session.url;
    session.url = `https://checkout.stripe.com/g/pay/${session.id}#test_fragment`;
    assert.equal(await checkout.startSandboxHostedCheckout(token), session.url);
    for (const wrong of [`https://checkout.stripe.com.evil.example/g/pay/${session.id}`, `https://checkout.stripe.com/g/pay/cs_test_WRONG`, `https://evil.example/g/pay/${session.id}`]) {
      session.url = wrong;
      await assert.rejects(() => checkout.startSandboxHostedCheckout(token), /stripe_unavailable/);
    }
    session.url = original;
    assert.equal(creates, 1);
  });
  await check('unpaid, cancelled return or payment failure never marks order paid', async () => {
    assert.equal((await send('checkout.session.completed', session)).status, 200);
    assert.equal((await send('payment_intent.payment_failed', session)).status, 200);
    assert.equal((await checkout.getSandboxCheckoutOrder(token)).status, 'awaiting_payment');
    assert.equal(count('stripe_sandbox_checkout_receipts'), 0);
    assert.equal(await inventory(), initialStock);
  });
  session.status = 'complete';
  session.payment_status = 'paid';
  session.payment_intent = 'pi_FICTIONALPAID';
  await check('rejects invalid signatures, live events, mismatched account, price, currency and session', async () => {
    const bad = [
      [session, { valid: false }], [session, { live: true }], [session, { accountId: 'acct_WRONG' }],
      [session, { accountId: undefined, live: true }],
      [{ ...session, amount_total: 999 }, {}], [{ ...session, currency: 'cny' }, {}],
      [{ ...session, id: 'cs_test_WRONG' }, {}]
    ];
    for (const [object, options] of bad) assert.equal((await send('checkout.session.completed', object, options)).status, 400);
    for (const wrongIntent of [{ amount_received: 999 }, { livemode: true }, { currency: 'cny' }, { application_fee_amount: 50 }, { transfer_data: { destination: 'acct_WRONG' } }]) {
      intentOverride = wrongIntent;
      assert.equal((await send('checkout.session.completed', session)).status, 400);
    }
    intentOverride = {};
    assert.equal(count('stripe_sandbox_checkout_receipts'), 0);
    assert.equal(await inventory(), initialStock);
  });
  await check('concurrent signed success events settle order, stock and immutable USD receipt exactly once', async () => {
    const id = 'evt_FICTIONALPAID';
    const responses = await Promise.all([send('checkout.session.completed', session, { id }), send('checkout.session.completed', session, { id }), send('checkout.session.completed', session)]);
    assert.ok(responses.every(response => response.status === 200));
    assert.equal(getRow(token).status, 'paid');
    assert.equal(await inventory(), initialStock - 1);
    assert.equal(count('stripe_sandbox_checkout_receipts'), 1);
    const receipt = queryOne(db, 'SELECT * FROM stripe_sandbox_checkout_receipts');
    assert.equal(receipt.amount_cents, 1000);
    assert.equal(receipt.currency, 'usd');
    assert.throws(() => db.run('UPDATE stripe_sandbox_checkout_receipts SET paid_at = NULL'), /immutable/);
    assert.throws(() => db.run('DELETE FROM stripe_sandbox_checkout_receipts'), /immutable/);
    assert.equal(await checkout.startSandboxHostedCheckout(token), null);
  });
  await check('signed expiry releases the reservation without stock or accounting changes', async () => {
    const other = await checkout.createSandboxCheckoutOrder(randomUUID());
    await checkout.startSandboxHostedCheckout(other);
    const otherSession = fixtures.get(getRow(other).session_id);
    assert.equal((await checkout.getSandboxCheckoutOverview()).stock, initialStock - 2);
    otherSession.status = 'expired';
    assert.equal((await send('checkout.session.expired', otherSession)).status, 200);
    assert.equal((await send('checkout.session.expired', otherSession)).status, 200);
    assert.equal(getRow(other).status, 'expired');
    assert.equal((await checkout.getSandboxCheckoutOverview()).stock, initialStock - 1);
    assert.equal(await inventory(), initialStock - 1);
    assert.equal(count('stripe_sandbox_checkout_receipts'), 1);
  });
  await check('a live Checkout response cannot be exposed or attached to a test order', async () => {
    const other = await checkout.createSandboxCheckoutOrder(randomUUID());
    liveSession = true;
    await assert.rejects(() => checkout.startSandboxHostedCheckout(other), /stripe_unavailable/);
    assert.equal(getRow(other).session_id, null);
  });
  await check('only the final unit can be reserved under simultaneous payment starts', async () => {
    liveSession = false;
    const first = await checkout.createSandboxCheckoutOrder(randomUUID());
    const second = await checkout.createSandboxCheckoutOrder(randomUUID());
    const reserved = Number(queryOne(db, "SELECT COUNT(*) AS n FROM stripe_sandbox_checkout_orders WHERE status = 'awaiting_payment' AND expires_at > 0").n);
    db.run('UPDATE stripe_sandbox_checkout_products SET stock = ?', [reserved + 1]);
    const results = await Promise.allSettled([checkout.startSandboxHostedCheckout(first), checkout.startSandboxHostedCheckout(second)]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    assert.equal(results.filter(result => result.status === 'rejected' && result.reason.code === 'sold_out').length, 1);
    assert.equal((await checkout.getSandboxCheckoutOverview()).stock, 0);
  });
  await check('inventory failure rolls payment, stock and receipt back together', async () => {
    const session = [...fixtures.values()].find(s => s.livemode === false && s.status === 'open' && s.client_reference_id !== getRow(token).id);
    assert.ok(session);
    session.status = 'complete'; session.payment_status = 'paid'; session.payment_intent = 'pi_FICTIONALNOINVENTORY';
    const before = count('stripe_sandbox_checkout_receipts');
    db.run('UPDATE stripe_sandbox_checkout_products SET stock = 0');
    const warn = console.warn;
    console.warn = () => {};
    let response;
    try { response = await send('checkout.session.completed', session); } finally { console.warn = warn; }
    assert.equal(response.status, 500);
    assert.equal(queryOne(db, 'SELECT status FROM stripe_sandbox_checkout_orders WHERE id = ?', [session.client_reference_id]).status, 'awaiting_payment');
    assert.equal(count('stripe_sandbox_checkout_receipts'), before);
  });
  await check('Custom test fixture uses only official test triggers and manual payouts', () => {
    const { buildCustomSandboxAccount } = require('../lib/stripe-sandbox-custom-fixture.ts');
    const params = buildCustomSandboxAccount(1700000000);
    assert.equal(params.type, 'custom'); assert.equal(params.country, 'US');
    assert.equal(params.individual.id_number, '222222222');
    assert.equal(params.individual.dob.year, 1902);
    assert.equal(params.individual.address.line1, 'address_full_match');
    assert.equal(params.external_account.account_number, '000123456789');
    assert.equal(params.settings.payouts.schedule.interval, 'manual');
    assert.equal(params.metadata.consent_simulation, 'test_only');
    assert.throws(() => buildCustomSandboxAccount(0));
    const { assertSandboxAccountOwnership } = require('../lib/stripe-sandbox.ts');
    assert.doesNotThrow(() => assertSandboxAccountOwnership(account, SANDBOX_CHECKOUT_PRODUCT.merchantId));
    for (const incorrect of [{ ...account, type: 'express' }, { ...account, country: 'SG' }, { ...account, metadata: { ...account.metadata, fewori_fixture: 'unrelated' } }]) {
      assert.throws(() => assertSandboxAccountOwnership(incorrect, SANDBOX_CHECKOUT_PRODUCT.merchantId));
    }
    assert.throws(() => assertSandboxAccountOwnership(account, SANDBOX_CHECKOUT_LEGACY_PRODUCT.merchantId));
  });
  await check('previous Express binding, product and pending order are retained and readable', async () => {
    const legacy = SANDBOX_CHECKOUT_LEGACY_PRODUCT;
    const now = new Date().toISOString();
    db.run('INSERT INTO merchants (id, name, created_at) VALUES (?, ?, ?)', [legacy.merchantId, 'Old Express fixture', now]);
    db.run('INSERT INTO merchant_stripe_sandbox_accounts (merchant_id, stripe_account_id, onboarding_key, created_at) VALUES (?, ?, ?, ?)', [legacy.merchantId, 'acct_OLDEXPRESS', randomUUID(), now]);
    db.run('INSERT INTO stripe_sandbox_checkout_products (id, merchant_id, title, price_cents, currency, stock) VALUES (?, ?, ?, 1000, ?, 10)', [legacy.id, legacy.merchantId, legacy.title, legacy.currency]);
    db.run("INSERT INTO stripe_sandbox_checkout_orders (id, public_token, submission_id, product_id, merchant_id, stripe_account_id, amount_cents, currency, status, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, 1000, 'usd', 'awaiting_payment', 0, ?)", ['sandbox_legacy', 'a'.repeat(32), randomUUID(), legacy.id, legacy.merchantId, 'acct_OLDEXPRESS', now]);
    initializeSandboxCheckout(db);
    const old = await checkout.getSandboxCheckoutOrder('a'.repeat(32));
    assert.equal(old.title, legacy.title); assert.equal(old.accountBound, true);
    assert.equal(queryOne(db, 'SELECT stripe_account_id FROM merchant_stripe_sandbox_accounts WHERE merchant_id = ?', [legacy.merchantId]).stripe_account_id, 'acct_OLDEXPRESS');
    assert.equal(queryOne(db, 'SELECT stock FROM stripe_sandbox_checkout_products WHERE id = ?', [legacy.id]).stock, 10);
    assert.equal(getRow('a'.repeat(32)).stripe_account_id, 'acct_OLDEXPRESS');
  });
  await check('normal product, order and settlement tables are untouched', () => {
    for (const table of ['products', 'orders', 'financial_events', 'withdrawals']) assert.equal(count(table), 0);
  });
  db.close();
  console.log(`${passed} sandbox Checkout checks passed with synthetic requests only.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
