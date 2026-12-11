const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { randomUUID } = require('node:crypto');

const root = path.resolve(__dirname, '..');
if (process.cwd() !== root) throw new Error('Run this command from morrow-app');
process.env.MORROW_STRIPE_SANDBOX = '1';
process.env.MORROW_DB_PATH = path.join(root, 'data/stripe-sandbox.db');
require('./load-local-typescript.cjs')();

async function assertSandboxStopped() {
  const listening = await new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port: 3002 });
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
    socket.setTimeout(1000, () => { socket.destroy(); resolve(false); });
  });
  if (listening) throw new Error('Stop the sandbox service before seeding its single-process database');
}

function ensureSyntheticProfile(database, caseId) {
  const now = new Date().toISOString();
  database.run(`INSERT OR IGNORE INTO merchant_kyc_business_profiles (id, case_id, legal_name, trading_name, business_description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`, ['kyc_profile_stripe_sandbox', caseId, 'Morrow Sandbox Fictional Business', 'Morrow Sandbox', '仅用于本机联调的虚构占位资料；无真实证件，不是实际平台审核结论。', now, now]);
}

async function seed() {
  await assertSandboxStopped();
  const { getDatabase, queryOne, persistDatabase } = require('../lib/db.ts');
  const { hashPassword } = require('../lib/password.ts');
  const database = await getDatabase();
  const merchantId = 'mer_stripe_sandbox';
  const caseId = 'kyc_stripe_sandbox';
  if (queryOne(database, 'SELECT id FROM merchants WHERE id = ?', [merchantId])) {
    ensureSyntheticProfile(database, caseId);
    persistDatabase(database);
    console.log('Sandbox merchant retained; missing fictional profile added without resetting records.');
    return;
  }
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  database.run('BEGIN');
  try {
    database.run('INSERT INTO merchants (id, name, created_at) VALUES (?, ?, ?)', [merchantId, 'Morrow Stripe 沙箱商家（虚构）', now]);
    database.run('INSERT INTO merchant_users (id, merchant_id, email, password_hash, name, created_at) VALUES (?, ?, ?, ?, ?, ?)', ['usr_stripe_sandbox', merchantId, 'sandbox-merchant@example.com', hashPassword('sandbox1234'), 'Morrow 沙箱测试商家', now]);
    database.run(`INSERT INTO merchant_kyc_cases (id, merchant_id, status, approved_at, expires_at, internal_note, created_at, updated_at) VALUES (?, ?, 'approved', ?, ?, ?, ?, ?)`, [caseId, merchantId, now, expiresAt, '仅为独立 Stripe 沙箱联调预置，不是实际平台审核或法定 KYC；无真实证件。', now, now]);
    database.run(`INSERT INTO merchant_kyc_events (id, case_id, merchant_id, actor_type, action, to_status, internal_note, metadata_json, created_at) VALUES (?, ?, ?, 'system', 'sandbox_seed', 'approved', ?, ?, ?)`, [`kyc_evt_${randomUUID()}`, caseId, merchantId, '独立测试数据库虚构预审状态', JSON.stringify({ synthetic: true, environment: 'sandbox', noDocuments: true }), now]);
    ensureSyntheticProfile(database, caseId);
    database.run('COMMIT');
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }
  persistDatabase(database);
  fs.chmodSync(process.env.MORROW_DB_PATH, 0o600);
  console.log('Created a fictional sandbox merchant and a synthetic platform pre-review state. No documents or real funds were used.');
}
seed().catch(() => {
  console.error('Sandbox seed failed. No credentials were loaded. Check schema and confirm port 3002 is stopped.');
  process.exitCode = 1;
});
