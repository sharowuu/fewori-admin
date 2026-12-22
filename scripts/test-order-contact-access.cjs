// Isolated offline test for overseas phone + email lookup/claim. No network, no secrets.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const root = path.resolve(__dirname, '..');
assert.equal(process.cwd(), root);
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'fewori-contact-test-'));
Object.assign(process.env, {
  FEWORI_DB_PATH: path.join(scratch, 'test.db'),
  FEWORI_KYC_UPLOAD_DIR: path.join(scratch, 'files'),
  FEWORI_STRIPE_SANDBOX: '0',
  FEWORI_STRIPE_SANDBOX_CHECKOUT: '0',
  NODE_ENV: 'test',
  FEWORI_TEST_VERIFICATION_CODE: '123456'
});
require('./load-local-typescript.cjs')();
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...args) {
  return resolve.call(this, request.startsWith('@/') ? path.join(root, request.slice(2)) : request, parent, ...args);
};

async function main() {
  const phone = require('../lib/phone.ts');
  assert.equal(phone.normalizeChinaPhone('13800138000'), '+8613800138000');
  assert.equal(phone.normalizeContactPhone('+14155552671'), '+14155552671');
  assert.equal(phone.normalizeContactPhone('+442071838750'), '+442071838750');
  assert.equal(phone.normalizeContactPhone('21255501234'), null);
  assert.equal(phone.normalizeLookupEmail(' Buyer@Example.COM '), 'buyer@example.com');

  const { getDatabase, queryOne, writeDatabase } = require('../lib/db.ts');
  const { createBuyerUser } = require('../lib/buyer-auth.ts');
  const { hashPassword } = require('../lib/password.ts');
  const orders = require('../lib/orders.ts');
  const { createProduct } = require('../lib/products.ts');
  const { getMerchantShippingTemplates, getMerchantRefundPolicies } = require('../lib/shipping.ts');

  const db = await getDatabase();
  const templates = await getMerchantShippingTemplates('mer_1');
  const policies = await getMerchantRefundPolicies('mer_1');
  const productId = await createProduct({
    merchantId: 'mer_1',
    title: 'Contact access fixture',
    description: 'offline',
    priceCents: 1200,
    stock: 5,
    imageUrl: 'data:image/svg+xml,%3Csvg/%3E',
    shippingTemplateId: templates[0].id,
    refundPolicyId: policies[0]?.id || null
  });
  writeDatabase(db, "UPDATE products SET status='published', review_status='approved' WHERE id=?", [productId]);
  // Ensure demo merchant KYC allows published checkout.
  const expiresAt = new Date(Date.now() + 86400000 * 30).toISOString();
  const existingKyc = queryOne(db, "SELECT id FROM merchant_kyc_cases WHERE merchant_id='mer_1' LIMIT 1");
  if (existingKyc) {
    writeDatabase(db, "UPDATE merchant_kyc_cases SET status='approved', expires_at=? WHERE merchant_id='mer_1'", [expiresAt]);
  } else {
    writeDatabase(db, "INSERT INTO merchant_kyc_cases (id, merchant_id, status, expires_at, created_at, updated_at) VALUES (?, 'mer_1', 'approved', ?, ?, ?)", [
      'kyc_contact_fixture', expiresAt, expiresAt, expiresAt
    ]);
  }
  const slug = String(queryOne(db, 'SELECT slug FROM products WHERE id=?', [productId]).slug);

  const overseas = await orders.createOrderFromProduct({
    productSlug: slug,
    customerEmail: 'guest-overseas@example.com',
    customerName: 'Overseas Guest',
    customerPhone: '+14155552671',
    shippingCountry: 'US',
    shippingProvince: 'CA',
    shippingCity: 'SF',
    shippingAddress: '1 Market St'
  });
  assert.equal(overseas.customerPhoneE164, '+14155552671');

  const china = await orders.createOrderFromProduct({
    productSlug: slug,
    customerEmail: 'guest-china@example.com',
    customerName: 'China Guest',
    customerPhone: '13900001111',
    shippingCountry: '中国大陆',
    shippingProvince: '上海市',
    shippingCity: '上海市',
    shippingAddress: '测试路 1 号'
  });
  assert.equal(china.customerPhoneE164, '+8613900001111');

  const byPhone = await orders.listOrdersByPhone('+14155552671');
  assert.equal(byPhone.length, 1);
  assert.equal(byPhone[0].orderNumber, overseas.orderNumber);

  const byEmail = await orders.listOrdersByEmail('guest-overseas@example.com');
  assert.equal(byEmail.length, 1);

  const passwordHash = hashPassword('fewori1234');
  const buyer = await createBuyerUser({
    email: 'guest-overseas@example.com',
    passwordHash,
    name: 'Overseas Buyer'
  });
  const wrongEmailClaim = await orders.claimOrdersByEmail(buyer.id, 'other@example.com');
  assert.equal(wrongEmailClaim.ok, false);

  const emailClaim = await orders.claimOrdersByEmail(buyer.id, 'guest-overseas@example.com');
  assert.equal(emailClaim.ok, true);
  assert.equal(emailClaim.claimedCount, 1);
  assert.equal((await orders.getOrderByToken(overseas.publicToken)).buyerId, buyer.id);

  const otherBuyer = await createBuyerUser({
    email: 'other-buyer@example.com',
    passwordHash,
    name: 'Other Buyer'
  });
  const bindPhone = await orders.claimOrdersByPhone(buyer.id, '+14155552671');
  assert.equal(bindPhone.ok, true);
  const conflict = await orders.claimOrdersByPhone(otherBuyer.id, '+14155552671');
  assert.equal(conflict.ok, false);

  const cancelCny = await orders.cancelAwaitingPaymentOrder({ token: china.publicToken });
  assert.equal(cancelCny.ok, false);
  assert.match(String(cancelCny.error || ''), /商家直收/);
  assert.equal((await orders.getOrderByToken(china.publicToken)).status, 'awaiting_payment');

  assert.equal((await orders.getOrderByToken(overseas.publicToken)).status, 'awaiting_payment');
  const cancelOverseasCny = await orders.cancelAwaitingPaymentOrder({ token: overseas.publicToken });
  assert.equal(cancelOverseasCny.ok, false);
  assert.match(String(cancelOverseasCny.error || ''), /商家直收/);

  console.log('order contact access offline checks passed');
}

main().catch(error => { console.error(error.stack); process.exitCode = 1; });
