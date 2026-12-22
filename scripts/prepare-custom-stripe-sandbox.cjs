const path = require('node:path');
const net = require('node:net');
const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
if (process.cwd() !== root) throw new Error('Run from fewori-app');
if (process.argv[2] !== '--confirmed-test-only') {
  console.error('Explicit confirmation is required for the separate fictitious Custom sandbox fixture.');
  process.exit(1);
}

async function requireStopped() {
  const listening = await new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port: 3002 });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
    socket.setTimeout(1000, () => { socket.destroy(); resolve(false); });
  });
  if (listening) throw new Error('sandbox_service_running');
}

(async () => {
  await requireStopped();
  require('@next/env').loadEnvConfig(root, true, { info() {}, error() {} });
  Object.assign(process.env, {
    FEWORI_STRIPE_SANDBOX: '1', FEWORI_STRIPE_SANDBOX_CHECKOUT: '1',
    FEWORI_DB_PATH: path.join(root, 'data/stripe-sandbox.db'), NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3002'
  });
  require('./load-local-typescript.cjs')();
  const { getStripe } = require('../lib/stripe.ts');
  const { assertSandboxAccountOwnership } = require('../lib/stripe-sandbox.ts');
  const { SANDBOX_CHECKOUT_PRODUCT: product, SANDBOX_CHECKOUT_PLATFORM_ID, SANDBOX_CUSTOM_FIXTURE } = require('../lib/stripe-sandbox-checkout-config.ts');
  const { buildCustomSandboxAccount } = require('../lib/stripe-sandbox-custom-fixture.ts');
  const stripe = getStripe();
  const platform = await stripe.accounts.retrieve();
  if (platform.id !== SANDBOX_CHECKOUT_PLATFORM_ID) throw new Error('wrong_sandbox_platform');
  const { getDatabase, queryOne, persistDatabase } = require('../lib/db.ts');
  const { prepareMerchantStripeOnboarding, saveMerchantStripeAccount, syncMerchantStripeAccount } = require('../lib/stripe-connect.ts');
  const { initializeSandboxCheckout } = require('../lib/stripe-sandbox-checkout-schema.ts');
  const db = await getDatabase();
  const old = JSON.stringify(queryOne(db, 'SELECT * FROM merchant_stripe_sandbox_accounts WHERE merchant_id = ?', ['mer_stripe_sandbox']));
  const oldOrders = JSON.stringify(db.exec("SELECT * FROM stripe_sandbox_checkout_orders WHERE product_id = 'stripe_sandbox_usd10'"));
  const now = new Date().toISOString();
  db.run('INSERT OR IGNORE INTO merchants (id, name, created_at) VALUES (?, ?, ?)', [product.merchantId, 'Fewori Custom 独立测试夹具（非真实商家）', now]);
  db.run('CREATE TABLE IF NOT EXISTS stripe_sandbox_custom_preparations (merchant_id TEXT PRIMARY KEY, accepted_at INTEGER NOT NULL, created_at TEXT NOT NULL)');
  db.run('INSERT OR IGNORE INTO stripe_sandbox_custom_preparations (merchant_id, accepted_at, created_at) VALUES (?, ?, ?)', [product.merchantId, Math.floor(Date.now() / 1000), now]);
  initializeSandboxCheckout(db);
  persistDatabase(db);
  const binding = await prepareMerchantStripeOnboarding(product.merchantId);
  let account;
  if (binding.stripeAccountId) {
    account = await stripe.accounts.retrieve(binding.stripeAccountId);
  } else {
    // Reconcile an uncertain prior create before any repeat. Bounded list, same test platform.
    const matches = [];
    let examined = 0;
    for await (const item of stripe.accounts.list({ limit: 100 })) {
      if (++examined > 1000) throw new Error('reconciliation_limit');
      if (item.metadata?.merchant_id === product.merchantId && item.metadata?.fewori_fixture === SANDBOX_CUSTOM_FIXTURE) matches.push(item);
    }
    if (matches.length > 1) throw new Error('duplicate_fixture_requires_review');
    if (matches.length === 1) account = matches[0];
    else {
      const acceptedAt = Number(queryOne(db, 'SELECT accepted_at FROM stripe_sandbox_custom_preparations WHERE merchant_id = ?', [product.merchantId]).accepted_at);
      if (Math.floor(Date.now() / 1000) - acceptedAt > 23 * 60 * 60) throw new Error('old_uncertain_creation_requires_review');
      account = await stripe.accounts.create(buildCustomSandboxAccount(acceptedAt), { idempotencyKey: `fewori-custom-fixture-${binding.onboardingKey}` });
    }
    assertSandboxAccountOwnership(account, product.merchantId);
    await saveMerchantStripeAccount(product.merchantId, account);
  }
  assertSandboxAccountOwnership(account, product.merchantId);
  if (account.settings?.payouts?.schedule?.interval !== 'manual') throw new Error('manual_schedule_not_verified');
  await syncMerchantStripeAccount(account, product.merchantId);
  if (old !== JSON.stringify(queryOne(db, 'SELECT * FROM merchant_stripe_sandbox_accounts WHERE merchant_id = ?', ['mer_stripe_sandbox'])) || oldOrders !== JSON.stringify(db.exec("SELECT * FROM stripe_sandbox_checkout_orders WHERE product_id = 'stripe_sandbox_usd10'"))) throw new Error('original_fixture_changed');
  fs.chmodSync(process.env.FEWORI_DB_PATH, 0o600);
  console.log(JSON.stringify({
    accountId: account.id, type: account.type, country: account.country,
    chargesEnabled: account.charges_enabled, cardPayments: account.capabilities?.card_payments,
    detailsSubmitted: account.details_submitted, payoutSchedule: account.settings?.payouts?.schedule?.interval,
    currentlyDue: account.requirements?.currently_due || [], pendingVerification: account.requirements?.pending_verification || [],
    requirementErrors: (account.requirements?.errors || []).map(e => ({ code: e.code, requirement: e.requirement })),
    originalExpressRetained: true, originalOrdersRetained: true, paymentCreated: false
  }));
  db.close();
})().catch(error => {
  const value = error && typeof error === 'object' ? error : {};
  const safe = input => /^[a-z_.]{1,90}$/.test(String(input || '')) ? String(input) : 'unavailable';
  const local = ['sandbox_service_running', 'wrong_sandbox_platform', 'reconciliation_limit', 'duplicate_fixture_requires_review', 'old_uncertain_creation_requires_review', 'manual_schedule_not_verified', 'original_fixture_changed'];
  console.error(JSON.stringify({ result: 'failed_or_uncertain', code: local.includes(value.message) ? value.message : safe(value.code), param: safe(value.param), status: Number(value.statusCode) || null, credentialsPrinted: false, retryOnlyAfterReconciliation: true }));
  process.exitCode = 1;
});
