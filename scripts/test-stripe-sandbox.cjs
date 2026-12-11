const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { spawnSync } = require('node:child_process');
const initSqlJs = require('sql.js');
const Stripe = require('stripe');

const root = path.resolve(__dirname, '..');
if (process.cwd() !== root) throw new Error('Run this command from morrow-app');
require('./load-local-typescript.cjs')();
// Only fictional test values. Never load .env.local or make external requests.
for (const name of ['STRIPE_SECRET_KEY', 'NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', 'STRIPE_WEBHOOK_SECRET']) delete process.env[name];
const sandbox = require('../lib/stripe-sandbox.ts');
let passed = 0;
function check(name, run) { run(); passed += 1; console.log(`PASS ${name}`); }
async function asyncCheck(name, run) { await run(); passed += 1; console.log(`PASS ${name}`); }

async function main() {
  process.env.MORROW_STRIPE_SANDBOX = '0';
  check('Explicit opt-in required', () => assert.equal(sandbox.getStripeSandboxConfiguration().status, 'disabled'));
  process.env.MORROW_STRIPE_SANDBOX = '1';
  check('Missing key blocks requests', () => assert.throws(sandbox.assertStripeSandboxConfiguration, /not_configured/));
  process.env.STRIPE_SECRET_KEY = 'sk_live_FICTIONAL';
  check('Live key rejected', () => assert.throws(sandbox.assertStripeSandboxConfiguration, /test_key_required/));
  process.env.STRIPE_SECRET_KEY = 'sk_test_FICTIONAL';
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = 'pk_live_FICTIONAL';
  check('Live public key rejected', () => assert.equal(sandbox.getStripeSandboxConfiguration().status, 'invalid'));
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY = 'pk_test_FICTIONAL';
  check('Test configuration reveals no keys', () => assert.deepEqual(sandbox.getStripeSandboxConfiguration(), { enabled: true, status: 'ready', webhookConfigured: false }));
  for (const url of ['https://example.com', 'http://127.0.0.1:3002/path', 'http://user:pass@127.0.0.1:3002', 'http://127.0.0.1:3002/?secret=x']) {
    process.env.NEXT_PUBLIC_APP_URL = url;
    check('Unsafe callback rejected', () => assert.throws(sandbox.getSandboxAppUrl, /invalid_app_url/));
  }
  process.env.NEXT_PUBLIC_APP_URL = 'http://127.0.0.1:3002';
  check('Local callback accepted', () => assert.equal(sandbox.getSandboxAppUrl(), 'http://127.0.0.1:3002'));
  check('Stripe error mapping never exposes key or raw message', () => {
    assert.equal(sandbox.getStripeSandboxFailureCode({ type: 'StripeConnectionError', message: 'private details' }, 'fallback'), 'stripe_connection_failed');
    assert.equal(sandbox.getStripeSandboxFailureCode({ type: 'StripeAuthenticationError', message: 'private details' }, 'fallback'), 'test_auth_failed');
    assert.equal(sandbox.getStripeSandboxFailureCode({ type: 'StripeInvalidRequestError', message: 'You must sign up for Connect' }, 'fallback'), 'connect_setup_required');
  });
  check('Safe logs redact arbitrary response content', () => {
    const original = console.warn;
    let output = '';
    try {
      console.warn = value => { output += value; };
      sandbox.logStripeSandboxError('test', { type: 'StripeAuthenticationError', statusCode: 401, code: 'invalid_key', message: 'DO_NOT_LOG', headers: { authorization: 'DO_NOT_LOG' } });
    } finally { console.warn = original; }
    assert.doesNotMatch(output, /DO_NOT_LOG/);
    assert.match(output, /StripeAuthenticationError/);
  });
  check('Expired and malformed KYC rejected', () => {
    assert.equal(sandbox.hasUnexpiredKyc({ approved: true, expiresAt: '2000-01-01' }), false);
    assert.equal(sandbox.hasUnexpiredKyc({ approved: true, expiresAt: 'bad-date' }), false);
    assert.equal(sandbox.hasUnexpiredKyc({ approved: false, expiresAt: null }), false);
    assert.equal(sandbox.hasUnexpiredKyc({ approved: true, expiresAt: null }), true);
  });
  const account = { id: 'acct_FAKE', type: 'express', metadata: { merchant_id: 'mer_1', morrow_environment: 'sandbox' }, details_submitted: true, charges_enabled: true, payouts_enabled: true, settings: { payouts: { schedule: { interval: 'manual' } } } };
  check('Cross-merchant and legacy accounts rejected', () => {
    assert.throws(() => sandbox.assertSandboxAccountOwnership(account, 'mer_2'), /account_mismatch/);
    assert.throws(() => sandbox.assertSandboxAccountOwnership({ ...account, metadata: {} }, 'mer_1'), /account_mismatch/);
  });
  check('Sandbox cannot use original database', () => {
    const child = spawnSync(process.execPath, ['-e', "require('./scripts/load-local-typescript.cjs')(); require('./lib/db.ts')"], { cwd: root, env: { ...process.env, MORROW_DB_PATH: path.join(root, 'data/morrow.db') }, encoding: 'utf8' });
    assert.notEqual(child.status, 0);
    assert.match(child.stderr, /dedicated/);
  });

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'morrow-sandbox-tests-'));
  // Load DB with a scratch path while disabled, then inject an in-memory test DB.
  process.env.MORROW_STRIPE_SANDBOX = '0';
  process.env.MORROW_DB_PATH = path.join(temp, 'isolated.db');
  const SQL = await initSqlJs({ locateFile: () => path.join(root, 'node_modules/sql.js/dist/sql-wasm.wasm') });
  const database = new SQL.Database();
  database.run(`CREATE TABLE merchant_stripe_sandbox_accounts (merchant_id TEXT PRIMARY KEY, stripe_account_id TEXT UNIQUE, onboarding_key TEXT NOT NULL UNIQUE, details_submitted INTEGER DEFAULT 0, charges_enabled INTEGER DEFAULT 0, payouts_enabled INTEGER DEFAULT 0, payout_schedule TEXT DEFAULT 'unknown', synced_at TEXT, created_at TEXT);
    CREATE TABLE stripe_sandbox_webhook_events (event_id TEXT PRIMARY KEY, stripe_account_id TEXT, processed_at TEXT);
    CREATE TABLE stripe_sandbox_onboarding_status (stripe_account_id TEXT PRIMARY KEY, due_count INTEGER, overdue_count INTEGER, pending_count INTEGER, disabled_reason TEXT, synced_at TEXT);
    CREATE TABLE merchants (id TEXT PRIMARY KEY, stripe_account_id TEXT);
    INSERT INTO merchants VALUES ('mer_1', 'acct_LEGACY');`);
  globalThis.morrowDatabasePromise = Promise.resolve(database);
  require('../lib/db.ts');
  process.env.MORROW_STRIPE_SANDBOX = '1';
  const connect = require('../lib/stripe-connect.ts');
  await asyncCheck('Onboarding key persists across retries', async () => {
    const first = await connect.prepareMerchantStripeOnboarding('mer_1');
    const second = await connect.prepareMerchantStripeOnboarding('mer_1');
    assert.equal(first.onboardingKey, second.onboardingKey);
  });
  await asyncCheck('Sandbox binding preserves legacy account', async () => {
    await connect.saveMerchantStripeAccount('mer_1', account);
    assert.equal(database.exec("SELECT stripe_account_id FROM merchants WHERE id = 'mer_1'")[0].values[0][0], 'acct_LEGACY');
    await assert.rejects(() => connect.saveMerchantStripeAccount('mer_1', { ...account, id: 'acct_OTHER' }), /binding_conflict/);
  });
  await asyncCheck('Duplicate event processed once; manual schedule recorded', async () => {
    await connect.syncMerchantStripeAccount(account, 'mer_1', 'evt_FAKE');
    await connect.syncMerchantStripeAccount({ ...account, charges_enabled: false }, 'mer_1', 'evt_FAKE');
    assert.equal((await connect.getMerchantStripeAccount('mer_1')).chargesEnabled, true);
    assert.equal((await connect.getMerchantStripeAccount('mer_1')).payoutSchedule, 'manual');
    assert.equal(database.exec('SELECT COUNT(*) FROM stripe_sandbox_webhook_events')[0].values[0][0], 1);
  });

  const resolve = Module._resolveFilename;
  Module._resolveFilename = function (request, parent, ...args) {
    return resolve.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, parent, ...args);
  };
  const { getStripe } = require('../lib/stripe.ts');
  const sdk = getStripe();
  let requests = 0;
  sdk.accounts.retrieve = async () => { requests += 1; return account; };
  const { POST } = require('../app/api/stripe/webhook/route.ts');
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_FICTIONAL_TEST_ONLY';
  function request(event, valid = true) {
    const payload = JSON.stringify(event);
    const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: valid ? process.env.STRIPE_WEBHOOK_SECRET : 'whsec_WRONG' });
    return new Request('http://127.0.0.1:3002/api/stripe/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': signature } });
  }
  const event = { id: 'evt_NEW', type: 'account.updated', object: 'event', livemode: false, account: account.id, data: { object: account } };
  await asyncCheck('Webhook signature and live events rejected', async () => {
    assert.equal((await POST(request(event, false))).status, 400);
    assert.equal((await POST(request({ ...event, livemode: true }))).status, 400);
    assert.equal(requests, 0);
  });
  await asyncCheck('Webhook verifies binding and skips duplicates', async () => {
    assert.equal((await POST(request(event))).status, 200);
    assert.equal(requests, 1);
    const duplicate = await POST(request(event));
    assert.equal((await duplicate.json()).duplicate, true);
    assert.equal(requests, 1);
    assert.equal((await POST(request({ ...event, id: 'evt_UNBOUND', account: 'acct_UNBOUND', data: { object: { ...account, id: 'acct_UNBOUND' } } }))).status, 200);
    assert.equal(requests, 1);
  });
  await asyncCheck('No payment event can change mock orders', async () => {
    const result = await POST(request({ ...event, id: 'evt_PAYMENT', type: 'payment_intent.succeeded' }));
    assert.equal((await result.json()).ignored, true);
    assert.equal(requests, 1);
  });
  database.close();
  console.log(`${passed} sandbox safety checks passed. No external Stripe calls or .env reads.`);
}
main().catch(error => { console.error('Sandbox safety test failed:', error.message); process.exitCode = 1; });
