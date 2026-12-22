const path = require('node:path');
const net = require('node:net');
const root = path.resolve(__dirname, '..');
if (process.cwd() !== root) throw new Error('Run from fewori-app');
if (process.argv[2] !== '--confirmed-test-only') {
  console.error('This prepares a separate Standard sandbox account. Explicit test-only confirmation required.');
  process.exit(1);
}

(async () => {
  const listening = await new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port: 3002 });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
    socket.setTimeout(1000, () => { socket.destroy(); resolve(false); });
  });
  if (listening) throw new Error('stop_sandbox_first');
  require('@next/env').loadEnvConfig(root, true, { info() {}, error() {} });
  Object.assign(process.env, { FEWORI_STRIPE_SANDBOX: '1', FEWORI_STRIPE_SANDBOX_CHECKOUT: '1',
    FEWORI_DB_PATH: path.join(root, 'data/stripe-sandbox.db'), NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3002' });
  require('./load-local-typescript.cjs')();
  const { getStripe } = require('../lib/stripe.ts');
  const { assertSandboxAccountOwnership } = require('../lib/stripe-sandbox.ts');
  const { SANDBOX_CHECKOUT_PLATFORM_ID, SANDBOX_COMMISSION_PRODUCT: product, SANDBOX_COMMISSION_FIXTURE } = require('../lib/stripe-sandbox-checkout-config.ts');
  const stripe = getStripe();
  if ((await stripe.accounts.retrieve()).id !== SANDBOX_CHECKOUT_PLATFORM_ID) throw new Error('wrong_sandbox');
  const { getDatabase, persistDatabase } = require('../lib/db.ts');
  const { prepareMerchantStripeOnboarding, saveMerchantStripeAccount, syncMerchantStripeAccount } = require('../lib/stripe-connect.ts');
  const { initializeSandboxCheckout } = require('../lib/stripe-sandbox-checkout-schema.ts');
  const db = await getDatabase();
  const legacySql = "SELECT * FROM merchant_stripe_sandbox_accounts WHERE merchant_id <> 'mer_stripe_sandbox_commission';SELECT * FROM stripe_sandbox_checkout_orders WHERE product_id <> 'stripe_sandbox_commission_usd10';SELECT * FROM stripe_sandbox_checkout_products WHERE id <> 'stripe_sandbox_commission_usd10';SELECT * FROM stripe_sandbox_checkout_receipts;";
  const legacy = JSON.stringify(db.exec(legacySql));
  db.run('INSERT OR IGNORE INTO merchants (id, name, created_at) VALUES (?, ?, ?)', [product.merchantId, 'Fewori Standard 2% 沙箱商家（虚构）', new Date().toISOString()]);
  initializeSandboxCheckout(db); persistDatabase(db);
  const binding = await prepareMerchantStripeOnboarding(product.merchantId);
  let account;
  if (binding.stripeAccountId) account = await stripe.accounts.retrieve(binding.stripeAccountId);
  else {
    const found = [];
    let examined = 0;
    for await (const item of stripe.accounts.list({ limit: 100 })) {
      if (++examined > 1000) throw new Error('reconciliation_limit');
      if (item.metadata?.merchant_id === product.merchantId && item.metadata?.fewori_fixture === SANDBOX_COMMISSION_FIXTURE) found.push(item);
    }
    if (found.length > 1) throw new Error('ambiguous_fixture');
    if (found.length === 1) account = found[0];
    else {
      // Standard account maps to fees=account, losses=stripe, requirement_collection=stripe, dashboard=full.
      // Source: https://docs.stripe.com/connect/migrate-to-controller-properties
      // Prefill only fictional test fields. Never API-accept terms for a Stripe-collected account.
      account = await stripe.accounts.create({
        type: 'standard', country: 'US', default_currency: 'usd', business_type: 'individual',
        email: 'sandbox-commission@example.com',
        metadata: { merchant_id: product.merchantId, fewori_environment: 'sandbox', fewori_fixture: SANDBOX_COMMISSION_FIXTURE, fictitious_data: 'true' },
        business_profile: { name: 'Fewori Commission Sandbox', url: 'https://accessible.stripe.com', mcc: '5399', product_description: 'Fictional merchandise for a local ten dollar commission test.' },
        individual: { first_name: 'Jenny', last_name: 'Rosen', email: 'sandbox-commission@example.com', phone: '0000000000',
          dob: { day: 1, month: 1, year: 1902 }, id_number: '222222222',
          address: { line1: 'address_full_match', city: 'San Francisco', state: 'CA', postal_code: '94103', country: 'US' } }
      }, { idempotencyKey: `fewori-standard-commission-${binding.onboardingKey}` });
    }
    assertSandboxAccountOwnership(account, product.merchantId);
    await saveMerchantStripeAccount(product.merchantId, account);
  }
  assertSandboxAccountOwnership(account, product.merchantId);
  await syncMerchantStripeAccount(account, product.merchantId);
  if (legacy !== JSON.stringify(db.exec(legacySql))) throw new Error('legacy_changed');
  console.log(JSON.stringify({ accountId: account.id, country: account.country, type: account.type,
    feesPayer: account.controller?.fees?.payer, unrecoverableLossesPayer: account.controller?.losses?.payments,
    chargesEnabled: account.charges_enabled, cardPayments: account.capabilities?.card_payments,
    detailsSubmitted: account.details_submitted, currentlyDue: account.requirements?.currently_due || [],
    legacyUnchanged: true, paymentCreated: false, termsAcceptedByAPI: false, payoutCreated: false }));
  db.close();
})().catch(error => {
  const e = error && typeof error === 'object' ? error : {};
  const safe = input => /^[a-z_\.]{1,90}$/.test(String(input || '')) ? String(input) : 'unavailable';
  const known = ['stop_sandbox_first', 'wrong_sandbox', 'reconciliation_limit', 'ambiguous_fixture', 'legacy_changed'];
  console.error(JSON.stringify({ result: 'failed_or_uncertain', code: known.includes(e.message) ? e.message : safe(e.code), param: safe(e.param), status: Number(e.statusCode) || null, credentialsPrinted: false, reconcileBeforeRetry: true }));
  process.exitCode = 1;
});
