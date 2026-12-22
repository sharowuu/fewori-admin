const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const root = path.resolve(__dirname, '..');
if (process.cwd() !== root) throw new Error('Run from fewori-app');
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'fewori-onboarding-test-'));
Object.assign(process.env, { FEWORI_STRIPE_SANDBOX: '0', FEWORI_STRIPE_SANDBOX_CHECKOUT: '0',
  FEWORI_DB_PATH: path.join(scratch, 'test.db'), FEWORI_KYC_UPLOAD_DIR: path.join(scratch, 'files'),
  STRIPE_SECRET_KEY: 'sk_test_FICTIONAL', NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_FICTIONAL',
  STRIPE_CONNECT_COUNTRY: 'US', NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3002' });
require('./load-local-typescript.cjs')();
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...args) {
  return resolve.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, parent, ...args);
};
const database = require('../lib/db.ts');
process.env.FEWORI_STRIPE_SANDBOX = '1';
const kyc = require('../lib/kyc.ts');
const { saveKycDocumentFile, resolveKycStoragePath } = require('../lib/kyc-uploads.ts');
const connect = require('../lib/stripe-connect.ts');
const onboarding = require('../lib/stripe-embedded-onboarding.ts');
const stripe = require('../lib/stripe.ts').getStripe();
const { SANDBOX_CHECKOUT_PLATFORM_ID } = require('../lib/stripe-sandbox-checkout-config.ts');
const auth = require('../lib/auth.ts');
const adminAuth = require('../lib/admin-auth.ts');
const { POST } = require('../app/api/stripe/onboarding-session/route.ts');
const { GET } = require('../app/api/kyc/documents/[id]/route.ts');
const origin = 'http://127.0.0.1:3002';
let actor = null, admin = null, pass = 0, platformId = SANDBOX_CHECKOUT_PLATFORM_ID, sessionOverride, simulateTimeout = false;
auth.getCurrentMerchant = async () => actor;
adminAuth.getCurrentAdmin = async () => admin;
const accounts = new Map();
const createCalls = [], sessionCalls = [];
stripe.accounts.retrieve = async id => id ? accounts.get(id) : { id: platformId };
stripe.accounts.create = async (payload, options) => {
  createCalls.push({ payload, options });
  const id = `acct_FICTIONAL${payload.metadata.merchant_id.slice(-1)}`;
  const account = { id, type: 'express', metadata: payload.metadata, details_submitted: false,
    charges_enabled: false, payouts_enabled: false, requirements: { currently_due: ['individual.verification.document'], pending_verification: [], past_due: [], disabled_reason: null } };
  accounts.set(id, account);
  if (simulateTimeout) { simulateTimeout = false; throw new Error('mock_connection_interrupted'); }
  return account;
};
stripe.accountSessions.create = async input => {
  sessionCalls.push(input);
  return { account: input.account, client_secret: 'synthetic_test_session_only', livemode: false,
    components: { account_onboarding: { enabled: true } }, ...sessionOverride };
};
const request = (requestOrigin = origin, host = '127.0.0.1:3002') => new Request(`http://localhost:3002/api/stripe/onboarding-session`, {
  method: 'POST', headers: { origin: requestOrigin, host }, body: JSON.stringify({ merchantId: 'mer_B', accountId: 'acct_DO_NOT_TRUST' })
});
const file = new File(['%PDF-1.5\nFictional Fewori test business attachment only\n'], 'synthetic-business.pdf', { type: 'application/pdf' });
const business = { legalName: 'Fictional Sandbox Company LLC', tradingName: 'Fictional Studio', entityType: 'llc',
  registrationNumber: 'FEWORI-FAKE-ONLY', registeredAddress: 'Fictional registered address', operatingAddress: 'Fictional operating address',
  contactName: 'Fictional Business Contact', contactEmail: 'onboarding@example.com', contactPhone: '0000000000',
  website: 'https://example.com/store?secret=DO_NOT_FORWARD', industry: 'Crafts', businessDescription: 'Fictional e-commerce demo, no real business in operation.',
  expectedMonthlyVolumeCents: 100000, averageOrderValueCents: 1000, salesCountries: 'US', fulfillmentModel: 'self_fulfilled' };
async function check(name, fn) { await fn(); pass++; console.log(`PASS ${name}`); }

async function main() {
  const db = await database.getDatabase();
  const testAdmin = database.queryOne(db, 'SELECT id FROM admin_users LIMIT 1').id;
  for (const id of ['mer_A', 'mer_B', 'mer_C']) db.run('INSERT INTO merchants (id, name, created_at) VALUES (?, ?, ?)', [id, 'Fictional merchant', new Date().toISOString()]);
  await check('Session API rejects anonymous, suspended and foreign-origin requests', async () => {
    assert.equal((await POST(request())).status, 403);
    actor = { merchantId: 'mer_A', merchantStatus: 'suspended' };
    assert.equal((await POST(request())).status, 403);
    actor.merchantStatus = 'active';
    assert.equal((await POST(request('https://example.com'))).status, 403);
    assert.equal((await POST(request())).status, 403);
    assert.equal(sessionCalls.length, 0);
  });
  const a = (await kyc.getMerchantKycDetail('mer_A')).case.id;
  let id;
  await check('Reject different document purposes and accept only company attachments', async () => {
    assert.equal(await kyc.saveMerchantKycBusiness('mer_A', business), 'saved');
    const saved = await saveKycDocumentFile(file, a);
    assert.equal(await kyc.addMerchantKycDocument('mer_A', { ...saved, documentType: 'owner_identity' }), 'invalid_document');
    assert.equal(await kyc.addMerchantKycDocument('mer_A', { ...saved, documentType: 'business_registration', personId: 'kyp_FAKE' }), 'invalid_document');
    assert.equal(await kyc.addMerchantKycDocument('mer_A', { ...saved, documentType: 'business_registration' }), 'uploaded');
    id = (await kyc.getMerchantKycDetail('mer_A')).documents[0].id;
    assert.equal((fs.statSync(resolveKycStoragePath(saved.storageKey)).mode & 0o777), 0o600);
  });
  await check('Document download denies strangers and allows owner and platform reviewer', async () => {
    const fetchDoc = () => GET(new Request(`${origin}/api/kyc/documents/${id}`), { params: { id } });
    actor = null;
    assert.equal((await fetchDoc()).status, 401);
    actor = { merchantId: 'mer_B', merchantStatus: 'active' };
    assert.equal((await fetchDoc()).status, 403);
    admin = { id: testAdmin };
    assert.equal((await fetchDoc()).status, 200);
    admin = null;
    actor = { merchantId: 'mer_A', merchantStatus: 'active' };
    const own = await fetchDoc();
    assert.equal(own.status, 200);
    assert.match(own.headers.get('content-disposition'), /^attachment/);
    assert.equal(await own.text(), await file.text());
  });
  await check('Submission needs retention acknowledgement but not personal documents; keep submitted version on removal', async () => {
    assert.equal((await kyc.submitMerchantKyc('mer_A', null, false)).ok, false);
    assert.deepEqual(await kyc.submitMerchantKyc('mer_A', null, true), { ok: true, version: 1 });
    assert.equal((await kyc.getMerchantKycDetail('mer_A')).submissions[0].snapshot.people.length, 0);
    await kyc.requestKycInfo(a, testAdmin, '请补充企业附件');
    const priorFile = await kyc.getKycDocumentForAccess(id);
    assert.equal((await kyc.deleteMerchantKycDocument('mer_A', id)).storageKey, null);
    assert.equal((await kyc.getKycDocumentForAccess(id)).status, 'replaced');
    assert.ok(fs.existsSync(resolveKycStoragePath(priorFile.storageKey)));
    const replacement = await saveKycDocumentFile(file, a);
    await kyc.addMerchantKycDocument('mer_A', { ...replacement, documentType: 'business_registration' });
    assert.deepEqual(await kyc.submitMerchantKyc('mer_A', null, true), { ok: true, version: 2 });
    assert.equal((await kyc.approveKyc(a, testAdmin)).ok, true);
    const versions = (await kyc.getAdminKycDetail(a)).submissions;
    assert.equal(versions.length, 2);
    assert.equal(versions[0].snapshot.documents.length, 1);
    assert.equal(versions[1].snapshot.documents[0].id, id);
    assert.equal(versions[0].snapshot.businessProfile.taxId, null);
  });
  await check('Wrong platform and live keys never create accounts', async () => {
    platformId = 'acct_OTHER_SANDBOX';
    await assert.rejects(onboarding.getVerifiedOnboardingAccount('mer_A', true), /account_mismatch/);
    platformId = SANDBOX_CHECKOUT_PLATFORM_ID;
    process.env.STRIPE_SECRET_KEY = 'sk_live_FICTIONAL';
    await assert.rejects(onboarding.getVerifiedOnboardingAccount('mer_A', true), /test_key_required/);
    process.env.STRIPE_SECRET_KEY = 'sk_test_FICTIONAL';
    assert.equal(createCalls.length, 0);
  });
  await check('Retries reuse one onboarding key and send only approved prefill fields', async () => {
    simulateTimeout = true;
    await assert.rejects(onboarding.getVerifiedOnboardingAccount('mer_A', true), /mock_connection_interrupted/);
    const response = await POST(request());
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(await response.json(), { clientSecret: 'synthetic_test_session_only' });
    assert.equal(createCalls.length, 2);
    assert.deepEqual(createCalls[0], createCalls[1]);
    const { payload } = createCalls[0];
    assert.equal(payload.metadata.merchant_id, 'mer_A');
    assert.equal(payload.company.name, business.legalName);
    assert.equal(payload.business_profile.url, 'https://example.com/store');
    assert.doesNotMatch(JSON.stringify(payload), /DO_NOT_FORWARD|FEWORI-FAKE-ONLY|tax_id|tos_acceptance|external_account|document/);
    assert.deepEqual(sessionCalls[0], { account: 'acct_FICTIONALA', components: { account_onboarding: { enabled: true } } });
    const status = await connect.getStripeOnboardingStatus('acct_FICTIONALA');
    assert.equal(status.dueCount, 1);
    assert.deepEqual(status.dueItems, ['身份证明文件']);
  });
  await check('Existing bindings are not recreated; wrong-account or live sessions are not returned', async () => {
    sessionOverride = { account: 'acct_WRONG' };
    assert.equal((await POST(request())).status, 409);
    sessionOverride = { livemode: true };
    const response = await POST(request());
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: 'account_mismatch' });
    sessionOverride = undefined;
    assert.equal(createCalls.length, 2);
    assert.equal((await connect.getMerchantStripeAccount('mer_A')).stripeAccountId, 'acct_FICTIONALA');
  });
  await check('Previous accounts and ordinary ledger are unchanged; snapshot survives reload', async () => {
    assert.equal(database.queryOne(db, 'SELECT COUNT(*) AS count FROM financial_events').count, 0);
    assert.equal(database.queryOne(db, 'SELECT COUNT(*) AS count FROM orders').count, 0);
    const SQL = await require('sql.js')({ locateFile: () => path.join(root, 'node_modules/sql.js/dist/sql-wasm.wasm') });
    const reloaded = new SQL.Database(fs.readFileSync(process.env.FEWORI_DB_PATH));
    assert.equal(database.queryOne(reloaded, 'SELECT COUNT(*) AS count FROM merchant_kyc_submissions WHERE merchant_id = ?', ['mer_A']).count, 2);
    assert.equal(database.queryOne(reloaded, 'SELECT stripe_account_id FROM merchant_stripe_sandbox_accounts WHERE merchant_id = ?', ['mer_A']).stripe_account_id, 'acct_FICTIONALA');
    reloaded.close();
  });
  console.log(`${pass} onboarding check groups passed. No external Stripe calls or credential reads.`);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
