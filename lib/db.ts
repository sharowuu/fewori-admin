import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import initSqlJs, { type Database } from 'sql.js';
export type { Database } from 'sql.js';
import { hashPassword } from './password';
import { normalizeChinaPhone, normalizeContactPhone } from './phone';
import { isSandboxCheckoutEnabled } from './stripe-sandbox-checkout-config';
import { initializeSandboxCheckout } from './stripe-sandbox-checkout-schema';
import { initializePlatformPayments } from './platform-payments-schema';

const databasePath = path.resolve(process.env.MORROW_DB_PATH || path.join(process.cwd(), 'data/morrow.db'));
if (process.env.MORROW_STRIPE_SANDBOX === '1' && databasePath !== path.resolve(process.cwd(), 'data/stripe-sandbox.db')) {
  throw new Error('Stripe sandbox must use its dedicated data/stripe-sandbox.db database');
}
const wasmPath = path.join(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm');

const globalForDatabase = globalThis as unknown as {
  morrowDatabasePromise?: Promise<Database>;
};

export function persistDatabase(database: Database) {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const temporaryPath = `${databasePath}.tmp`;
  fs.writeFileSync(temporaryPath, Buffer.from(database.export()), { mode: 0o600 });
  fs.renameSync(temporaryPath, databasePath);
}

async function createDatabase() {
  const SQL = await initSqlJs({ locateFile: () => wasmPath });
  const existing = fs.existsSync(databasePath) ? fs.readFileSync(databasePath) : undefined;
  const database = new SQL.Database(existing);

  database.run(`
    CREATE TABLE IF NOT EXISTS merchants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'suspended')),
      stripe_account_id TEXT UNIQUE,
      stripe_details_submitted INTEGER NOT NULL DEFAULT 0,
      stripe_charges_enabled INTEGER NOT NULL DEFAULT 0,
      stripe_payouts_enabled INTEGER NOT NULL DEFAULT 0,
      stripe_onboarded_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS merchant_stripe_sandbox_accounts (
      merchant_id TEXT PRIMARY KEY,
      stripe_account_id TEXT UNIQUE,
      onboarding_key TEXT NOT NULL UNIQUE,
      details_submitted INTEGER NOT NULL DEFAULT 0,
      charges_enabled INTEGER NOT NULL DEFAULT 0,
      payouts_enabled INTEGER NOT NULL DEFAULT 0,
      payout_schedule TEXT NOT NULL DEFAULT 'unknown',
      synced_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id)
    );

    CREATE TABLE IF NOT EXISTS stripe_sandbox_webhook_events (
      event_id TEXT PRIMARY KEY,
      stripe_account_id TEXT NOT NULL,
      processed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS merchant_kyc_cases (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL UNIQUE,
      version INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'pending_review', 'in_review', 'info_required', 'approved', 'rejected', 'suspended', 'expired')),
      submitted_at TEXT,
      in_review_at TEXT,
      reviewed_at TEXT,
      reviewed_by_admin_id TEXT,
      merchant_visible_reason TEXT,
      internal_note TEXT,
      approved_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS merchant_kyc_cases_status_submitted_idx
      ON merchant_kyc_cases (status, submitted_at ASC);

    CREATE TABLE IF NOT EXISTS merchant_kyc_business_profiles (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL UNIQUE,
      legal_name TEXT NOT NULL DEFAULT '',
      trading_name TEXT NOT NULL DEFAULT '',
      entity_type TEXT NOT NULL DEFAULT 'llc',
      registration_country TEXT NOT NULL DEFAULT 'US',
      registration_number TEXT NOT NULL DEFAULT '',
      tax_id TEXT,
      tax_id_masked TEXT,
      incorporation_date TEXT,
      registered_address TEXT NOT NULL DEFAULT '',
      operating_address TEXT NOT NULL DEFAULT '',
      contact_name TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      website TEXT,
      industry TEXT NOT NULL DEFAULT '',
      business_description TEXT NOT NULL DEFAULT '',
      expected_monthly_volume_cents INTEGER NOT NULL DEFAULT 0,
      average_order_value_cents INTEGER NOT NULL DEFAULT 0,
      settlement_currency TEXT NOT NULL DEFAULT 'USD',
      sales_countries TEXT NOT NULL DEFAULT '',
      fulfillment_model TEXT NOT NULL DEFAULT 'self_fulfilled',
      terms_accepted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (case_id) REFERENCES merchant_kyc_cases(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS merchant_kyc_people (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL,
      role TEXT NOT NULL,
      name TEXT NOT NULL,
      date_of_birth TEXT,
      nationality TEXT NOT NULL DEFAULT '',
      residence_country TEXT NOT NULL DEFAULT '',
      residential_address TEXT NOT NULL DEFAULT '',
      title TEXT,
      ownership_percentage REAL,
      is_pep INTEGER NOT NULL DEFAULT 0 CHECK (is_pep IN (0, 1)),
      sanctions_declaration INTEGER NOT NULL DEFAULT 0 CHECK (sanctions_declaration IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (case_id) REFERENCES merchant_kyc_cases(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS merchant_kyc_people_case_idx
      ON merchant_kyc_people (case_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS merchant_kyc_documents (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      person_id TEXT,
      document_type TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      storage_key TEXT NOT NULL UNIQUE,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'uploaded'
        CHECK (status IN ('uploaded', 'submitted', 'approved', 'rejected', 'replaced')),
      uploaded_at TEXT NOT NULL,
      reviewed_at TEXT,
      review_note TEXT,
      FOREIGN KEY (case_id) REFERENCES merchant_kyc_cases(id) ON DELETE CASCADE,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE,
      FOREIGN KEY (person_id) REFERENCES merchant_kyc_people(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS merchant_kyc_documents_case_idx
      ON merchant_kyc_documents (case_id, uploaded_at DESC);

    CREATE TABLE IF NOT EXISTS merchant_kyc_events (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      actor_type TEXT NOT NULL,
      actor_id TEXT,
      action TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT,
      merchant_visible_reason TEXT,
      internal_note TEXT,
      metadata_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (case_id) REFERENCES merchant_kyc_cases(id) ON DELETE CASCADE,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS merchant_kyc_events_case_idx
      ON merchant_kyc_events (case_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS merchant_kyc_submissions (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      decision TEXT NOT NULL DEFAULT 'pending'
        CHECK (decision IN ('pending', 'info_required', 'approved', 'rejected', 'withdrawn')),
      snapshot_json TEXT NOT NULL,
      submitted_by_user_id TEXT,
      submitted_at TEXT NOT NULL,
      reviewed_at TEXT,
      reviewed_by_admin_id TEXT,
      merchant_visible_reason TEXT,
      internal_note TEXT,
      UNIQUE (case_id, version),
      FOREIGN KEY (case_id) REFERENCES merchant_kyc_cases(id) ON DELETE CASCADE,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS merchant_kyc_submissions_case_idx
      ON merchant_kyc_submissions (case_id, submitted_at DESC);

    CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      admin_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (admin_id) REFERENCES admin_users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS admin_sessions_token_hash_idx ON admin_sessions (token_hash);

    CREATE TABLE IF NOT EXISTS merchant_users (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS buyer_users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      phone_e164 TEXT,
      phone_verified_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS buyer_sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      buyer_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (buyer_id) REFERENCES buyer_users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS buyer_sessions_token_hash_idx ON buyer_sessions (token_hash);

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES merchant_users(id) ON DELETE CASCADE,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS sessions_token_hash_idx ON sessions (token_hash);

    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
      stock INTEGER NOT NULL CHECK (stock >= 0),
      slug TEXT NOT NULL,
      image_url TEXT,
      shipping_template_id TEXT,
      refund_policy_id TEXT,
      status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'published', 'offline', 'blocked')),
      review_status TEXT NOT NULL DEFAULT 'not_submitted',
      submitted_at TEXT,
      reviewed_at TEXT,
      reviewed_by_admin_id TEXT,
      rejection_reason TEXT,
      review_internal_note TEXT,
      blocked_reason TEXT,
      blocked_at TEXT,
      blocked_by_admin_id TEXT,
      approved_shipping_snapshot TEXT,
      approved_refund_snapshot TEXT,
      intro_template TEXT NOT NULL DEFAULT 'standard',
      intro_json TEXT,
      enhanced_image_url TEXT,
      display_image_mode TEXT NOT NULL DEFAULT 'original',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      published_at TEXT,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS products_merchant_slug_unique
      ON products (merchant_id, slug);

    CREATE UNIQUE INDEX IF NOT EXISTS products_global_slug_unique
      ON products (slug);

    CREATE INDEX IF NOT EXISTS products_merchant_created_idx
      ON products (merchant_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS product_reviews (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      submitted_by_user_id TEXT,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
      snapshot_json TEXT NOT NULL,
      rejection_reason TEXT,
      review_note TEXT,
      submitted_at TEXT NOT NULL,
      reviewed_at TEXT,
      reviewed_by_admin_id TEXT,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS product_reviews_one_pending_idx
      ON product_reviews (product_id) WHERE status = 'pending';

    CREATE INDEX IF NOT EXISTS product_reviews_status_submitted_idx
      ON product_reviews (status, submitted_at ASC);

    CREATE INDEX IF NOT EXISTS product_reviews_product_submitted_idx
      ON product_reviews (product_id, submitted_at DESC);

    CREATE TABLE IF NOT EXISTS product_moderation_events (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      merchant_id TEXT NOT NULL,
      admin_id TEXT,
      merchant_user_id TEXT,
      action TEXT NOT NULL,
      from_status TEXT,
      to_status TEXT,
      reason TEXT,
      metadata_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS product_moderation_events_product_idx
      ON product_moderation_events (product_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS merchant_notifications (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL,
      product_id TEXT,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link TEXT,
      read_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS merchant_notifications_merchant_created_idx
      ON merchant_notifications (merchant_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS shipping_templates (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL,
      name TEXT NOT NULL,
      rate_type TEXT NOT NULL
        CHECK (rate_type IN ('flat', 'free', 'free_over')),
      fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
      free_over_cents INTEGER CHECK (free_over_cents IS NULL OR free_over_cents >= 0),
      is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
      archived_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS shipping_templates_merchant_idx
      ON shipping_templates (merchant_id, is_default DESC, created_at ASC);

    CREATE UNIQUE INDEX IF NOT EXISTS shipping_templates_one_default_idx
      ON shipping_templates (merchant_id) WHERE is_default = 1;

    CREATE TABLE IF NOT EXISTS merchant_refund_policies (
      merchant_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      return_window_days INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS refund_policies (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      return_window_days INTEGER,
      is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
      archived_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS refund_policies_merchant_idx
      ON refund_policies (merchant_id, is_default DESC, created_at ASC);

    CREATE UNIQUE INDEX IF NOT EXISTS refund_policies_one_default_idx
      ON refund_policies (merchant_id) WHERE is_default = 1;

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL,
      order_number TEXT NOT NULL UNIQUE,
      public_token TEXT NOT NULL UNIQUE,
      product_id TEXT NOT NULL,
      product_title TEXT NOT NULL,
      product_image_url TEXT,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
      subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
      shipping_cents INTEGER NOT NULL DEFAULT 0,
      total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
      currency TEXT NOT NULL DEFAULT 'CNY',
      platform_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (platform_fee_cents >= 0),
      payment_fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (payment_fee_cents >= 0),
      merchant_net_cents INTEGER NOT NULL DEFAULT 0 CHECK (merchant_net_cents >= 0),
      paid_at TEXT,
      buyer_id TEXT,
      customer_email TEXT NOT NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_phone_e164 TEXT,
      shipping_country TEXT NOT NULL,
      shipping_province TEXT NOT NULL,
      shipping_city TEXT NOT NULL,
      shipping_address TEXT NOT NULL,
      shipping_postal TEXT,
      status TEXT NOT NULL DEFAULT 'awaiting_payment'
        CHECK (status IN ('awaiting_payment', 'paid', 'cancelled', 'refunded')),
      fulfillment_status TEXT NOT NULL DEFAULT 'unfulfilled'
        CHECK (fulfillment_status IN ('unfulfilled', 'fulfilled')),
      carrier TEXT,
      tracking_number TEXT,
      shipped_at TEXT,
      confirmed_at TEXT,
      settlement_available_at TEXT,
      claimed_at TEXT,
      shipping_template_id TEXT,
      shipping_template_name TEXT,
      shipping_rule_snapshot TEXT,
      refund_policy_snapshot TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(id)
    );

    CREATE INDEX IF NOT EXISTS orders_merchant_created_idx
      ON orders (merchant_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS financial_events (
      id TEXT PRIMARY KEY,
      event_number TEXT NOT NULL UNIQUE,
      merchant_id TEXT NOT NULL,
      order_id TEXT,
      withdrawal_id TEXT,
      event_type TEXT NOT NULL,
      direction TEXT NOT NULL
        CHECK (direction IN ('credit', 'debit', 'hold', 'release')),
      amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
      currency TEXT NOT NULL DEFAULT 'CNY',
      status TEXT NOT NULL DEFAULT 'recorded'
        CHECK (status IN ('recorded', 'pending', 'completed', 'failed')),
      description TEXT NOT NULL DEFAULT '',
      actor_type TEXT NOT NULL DEFAULT 'system'
        CHECK (actor_type IN ('system', 'merchant', 'admin')),
      actor_id TEXT,
      metadata TEXT,
      occurred_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      idempotency_key TEXT NOT NULL UNIQUE,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE,
      FOREIGN KEY (order_id) REFERENCES orders(id),
      FOREIGN KEY (withdrawal_id) REFERENCES withdrawals(id)
    );

    CREATE INDEX IF NOT EXISTS financial_events_merchant_occurred_idx
      ON financial_events (merchant_id, occurred_at DESC);
    CREATE INDEX IF NOT EXISTS financial_events_order_idx
      ON financial_events (order_id, occurred_at ASC);
    CREATE INDEX IF NOT EXISTS financial_events_type_occurred_idx
      ON financial_events (event_type, occurred_at DESC);

    CREATE TABLE IF NOT EXISTS withdrawals (
      id TEXT PRIMARY KEY,
      withdrawal_number TEXT NOT NULL UNIQUE,
      merchant_id TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      fee_cents INTEGER NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
      net_amount_cents INTEGER NOT NULL CHECK (net_amount_cents > 0),
      currency TEXT NOT NULL DEFAULT 'CNY',
      status TEXT NOT NULL DEFAULT 'requested'
        CHECK (status IN ('requested', 'approved', 'processing', 'paid', 'rejected', 'failed', 'cancelled')),
      bank_name TEXT NOT NULL,
      bank_account_holder TEXT NOT NULL,
      bank_account_last4 TEXT NOT NULL,
      bank_account_label TEXT NOT NULL,
      merchant_note TEXT,
      review_note TEXT,
      rejection_reason TEXT,
      failure_reason TEXT,
      requested_by_user_id TEXT NOT NULL,
      reviewed_by_admin_id TEXT,
      requested_at TEXT NOT NULL,
      reviewed_at TEXT,
      processing_at TEXT,
      completed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (merchant_id) REFERENCES merchants(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS withdrawals_merchant_requested_idx
      ON withdrawals (merchant_id, requested_at DESC);
    CREATE INDEX IF NOT EXISTS withdrawals_status_requested_idx
      ON withdrawals (status, requested_at ASC);

    CREATE TABLE IF NOT EXISTS withdrawal_events (
      id TEXT PRIMARY KEY,
      withdrawal_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      status TEXT NOT NULL,
      note TEXT,
      actor_type TEXT NOT NULL
        CHECK (actor_type IN ('system', 'merchant', 'admin')),
      actor_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (withdrawal_id) REFERENCES withdrawals(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS withdrawal_events_withdrawal_idx
      ON withdrawal_events (withdrawal_id, created_at ASC);

    CREATE TABLE IF NOT EXISTS finance_audit_logs (
      id TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      previous_status TEXT,
      next_status TEXT,
      note TEXT,
      metadata TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (admin_id) REFERENCES admin_users(id)
    );

    CREATE INDEX IF NOT EXISTS finance_audit_logs_created_idx
      ON finance_audit_logs (created_at DESC);

    CREATE TRIGGER IF NOT EXISTS financial_events_prevent_update
    BEFORE UPDATE ON financial_events
    BEGIN
      SELECT RAISE(ABORT, 'financial_events are immutable');
    END;

    CREATE TRIGGER IF NOT EXISTS financial_events_prevent_delete
    BEFORE DELETE ON financial_events
    BEGIN
      SELECT RAISE(ABORT, 'financial_events are immutable');
    END;

    CREATE TRIGGER IF NOT EXISTS finance_audit_logs_prevent_update
    BEFORE UPDATE ON finance_audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'finance_audit_logs are immutable');
    END;

    CREATE TRIGGER IF NOT EXISTS finance_audit_logs_prevent_delete
    BEFORE DELETE ON finance_audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'finance_audit_logs are immutable');
    END;

  `);

  if (process.env.MORROW_STRIPE_SANDBOX === '1') {
    database.run(`
      CREATE TABLE IF NOT EXISTS stripe_sandbox_onboarding_prefills (
        merchant_id TEXT PRIMARY KEY REFERENCES merchants(id),
        submission_id TEXT NOT NULL REFERENCES merchant_kyc_submissions(id),
        requested_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS stripe_sandbox_onboarding_status (
        stripe_account_id TEXT PRIMARY KEY REFERENCES merchant_stripe_sandbox_accounts(stripe_account_id),
        due_count INTEGER NOT NULL,
        overdue_count INTEGER NOT NULL,
        pending_count INTEGER NOT NULL,
        disabled_reason TEXT,
        synced_at TEXT NOT NULL,
        card_payments_active INTEGER,
        due_items TEXT,
        pending_items TEXT
      );
    `);
    const onboardingColumns = database.exec('PRAGMA table_info(stripe_sandbox_onboarding_status)')[0]?.values || [];
    const onboardingColumnNames = new Set(onboardingColumns.map(column => String(column[1])));
    if (!onboardingColumnNames.has('card_payments_active')) {
      database.run('ALTER TABLE stripe_sandbox_onboarding_status ADD COLUMN card_payments_active INTEGER');
    }
    if (!onboardingColumnNames.has('due_items')) {
      database.run('ALTER TABLE stripe_sandbox_onboarding_status ADD COLUMN due_items TEXT');
    }
    if (!onboardingColumnNames.has('pending_items')) {
      database.run('ALTER TABLE stripe_sandbox_onboarding_status ADD COLUMN pending_items TEXT');
    }
  }

  const merchantColumns = database.exec('PRAGMA table_info(merchants)')[0]?.values || [];
  const merchantColumnNames = new Set(merchantColumns.map(column => String(column[1])));
  if (!merchantColumnNames.has('status')) {
    database.run("ALTER TABLE merchants ADD COLUMN status TEXT NOT NULL DEFAULT 'active'");
  }

  const stripeMerchantColumns = [
    ['stripe_account_id', 'TEXT'],
    ['stripe_details_submitted', 'INTEGER NOT NULL DEFAULT 0'],
    ['stripe_charges_enabled', 'INTEGER NOT NULL DEFAULT 0'],
    ['stripe_payouts_enabled', 'INTEGER NOT NULL DEFAULT 0'],
    ['stripe_onboarded_at', 'TEXT']
  ];
  for (const [name, definition] of stripeMerchantColumns) {
    if (!merchantColumnNames.has(name)) {
      database.run(`ALTER TABLE merchants ADD COLUMN ${name} ${definition}`);
    }
  }
  database.run('CREATE UNIQUE INDEX IF NOT EXISTS merchants_stripe_account_unique ON merchants (stripe_account_id) WHERE stripe_account_id IS NOT NULL');

  const kycBusinessColumns = database.exec('PRAGMA table_info(merchant_kyc_business_profiles)')[0]?.values || [];
  const kycBusinessColumnNames = new Set(kycBusinessColumns.map(column => String(column[1])));
  if (!kycBusinessColumnNames.has('tax_id')) {
    database.run('ALTER TABLE merchant_kyc_business_profiles ADD COLUMN tax_id TEXT');
  }

  const productColumns = database.exec('PRAGMA table_info(products)')[0]?.values || [];
  const productColumnNames = new Set(productColumns.map(column => String(column[1])));
  const hasImageUrl = productColumnNames.has('image_url');
  if (!hasImageUrl) {
    database.run('ALTER TABLE products ADD COLUMN image_url TEXT');
  }
  if (!productColumnNames.has('shipping_template_id')) {
    database.run('ALTER TABLE products ADD COLUMN shipping_template_id TEXT');
  }
  if (!productColumnNames.has('refund_policy_id')) {
    database.run('ALTER TABLE products ADD COLUMN refund_policy_id TEXT');
  }
  const productReviewColumns = [
    ['review_status', "TEXT NOT NULL DEFAULT 'not_submitted'"],
    ['submitted_at', 'TEXT'],
    ['reviewed_at', 'TEXT'],
    ['reviewed_by_admin_id', 'TEXT'],
    ['rejection_reason', 'TEXT'],
    ['review_internal_note', 'TEXT'],
    ['blocked_reason', 'TEXT'],
    ['blocked_at', 'TEXT'],
    ['blocked_by_admin_id', 'TEXT'],
    ['approved_shipping_snapshot', 'TEXT'],
    ['approved_refund_snapshot', 'TEXT'],
    ['intro_template', "TEXT NOT NULL DEFAULT 'standard'"],
    ['intro_json', 'TEXT'],
    ['enhanced_image_url', 'TEXT'],
    ['display_image_mode', "TEXT NOT NULL DEFAULT 'original'"]
  ];
  for (const [name, definition] of productReviewColumns) {
    if (!productColumnNames.has(name)) {
      database.run(`ALTER TABLE products ADD COLUMN ${name} ${definition}`);
    }
  }
  database.run(`
    UPDATE products
    SET review_status = 'approved'
    WHERE review_status = 'not_submitted' AND status IN ('published', 'blocked')
  `);
  database.run(`
    CREATE UNIQUE INDEX IF NOT EXISTS product_reviews_one_pending_idx
    ON product_reviews (product_id) WHERE status = 'pending'
  `);
  database.run(`
    CREATE INDEX IF NOT EXISTS product_reviews_status_submitted_idx
    ON product_reviews (status, submitted_at ASC)
  `);
  database.run(`
    CREATE INDEX IF NOT EXISTS product_reviews_product_submitted_idx
    ON product_reviews (product_id, submitted_at DESC)
  `);
  database.run(`
    CREATE INDEX IF NOT EXISTS product_moderation_events_product_idx
    ON product_moderation_events (product_id, created_at DESC)
  `);
  database.run(`
    CREATE INDEX IF NOT EXISTS merchant_notifications_merchant_created_idx
    ON merchant_notifications (merchant_id, created_at DESC)
  `);

  // 清理历史上绕过支付资质门禁发布的商品。只处理仍为 published 的记录，
  // 因此迁移可重复执行；被下架后不会再次生成事件或通知。
  const now = new Date().toISOString();
  const invalidPublishedProducts = queryAll(database, `
    SELECT p.id, p.merchant_id, p.title, p.slug
    FROM products p
    LEFT JOIN merchant_kyc_cases k ON k.merchant_id = p.merchant_id
    WHERE p.status = 'published'
      AND NOT (
        k.status = 'approved'
        AND (k.expires_at IS NULL OR k.expires_at > ?)
      )
    ORDER BY p.created_at ASC
  `, [now]);
  for (const product of invalidPublishedProducts) {
    const productId = String(product.id);
    const merchantId = String(product.merchant_id);
    const title = String(product.title);
    database.run(`
      UPDATE products
      SET status = 'offline', review_status = 'not_submitted',
          submitted_at = NULL, reviewed_at = NULL, reviewed_by_admin_id = NULL,
          rejection_reason = NULL, review_internal_note = NULL, updated_at = ?
      WHERE id = ? AND merchant_id = ? AND status = 'published'
    `, [now, productId, merchantId]);
    database.run(`
      INSERT INTO product_moderation_events (
        id, product_id, merchant_id, admin_id, merchant_user_id,
        action, from_status, to_status, reason, metadata_json, created_at
      ) VALUES (?, ?, ?, NULL, NULL, 'kyc_gate_offline', 'published/approved', 'offline/not_submitted', ?, ?, ?)
    `, [
      `pme_${randomUUID().replaceAll('-', '').slice(0, 20)}`,
      productId,
      merchantId,
      '历史数据迁移：商家支付资质未通过或已过期，商品已自动下架。',
      JSON.stringify({ source: 'kyc_publish_gate_migration' }),
      now
    ]);
    database.run(`
      INSERT INTO merchant_notifications (
        id, merchant_id, product_id, type, title, body, link, created_at
      ) VALUES (?, ?, ?, 'product_kyc_gate_offline', '商品已因支付资质失效下架', ?, ?, ?)
    `, [
      `ntf_${randomUUID().replaceAll('-', '').slice(0, 20)}`,
      merchantId,
      productId,
      `「${title}」已停止展示。请先完成支付资质审核，再重新提交商品审核。`,
      `/merchant/products/${encodeURIComponent(productId)}/edit`,
      now
    ]);
  }

  const shippingTemplateColumns = database.exec('PRAGMA table_info(shipping_templates)')[0]?.values || [];
  const shippingTemplateColumnNames = new Set(shippingTemplateColumns.map(column => String(column[1])));
  if (!shippingTemplateColumnNames.has('archived_at')) {
    database.run('ALTER TABLE shipping_templates ADD COLUMN archived_at TEXT');
  }

  const refundPolicyColumns = database.exec('PRAGMA table_info(refund_policies)')[0]?.values || [];
  const refundPolicyColumnNames = new Set(refundPolicyColumns.map(column => String(column[1])));
  if (!refundPolicyColumnNames.has('archived_at')) {
    database.run('ALTER TABLE refund_policies ADD COLUMN archived_at TEXT');
  }

  const legacyRefundPolicies = queryAll(database, `
    SELECT * FROM merchant_refund_policies
  `);
  for (const legacy of legacyRefundPolicies) {
    const merchantId = String(legacy.merchant_id);
    const existingPolicy = queryOne(database, `
      SELECT id FROM refund_policies WHERE merchant_id = ? LIMIT 1
    `, [merchantId]);
    if (existingPolicy) continue;

    const now = new Date().toISOString();
    database.run(`
      INSERT INTO refund_policies (
        id, merchant_id, title, content, return_window_days, is_default, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `, [
      `rfp_${randomUUID().replaceAll('-', '').slice(0, 20)}`,
      merchantId,
      String(legacy.title),
      String(legacy.content),
      legacy.return_window_days === null || legacy.return_window_days === undefined
        ? null
        : Number(legacy.return_window_days),
      legacy.created_at ? String(legacy.created_at) : now,
      legacy.updated_at ? String(legacy.updated_at) : now
    ]);
  }

  const defaultRefundPolicies = queryAll(database, `
    SELECT id, merchant_id FROM refund_policies WHERE is_default = 1
  `);
  for (const policy of defaultRefundPolicies) {
    database.run(`
      UPDATE products SET refund_policy_id = ?, updated_at = ?
      WHERE merchant_id = ? AND (refund_policy_id IS NULL OR refund_policy_id = '')
    `, [String(policy.id), new Date().toISOString(), String(policy.merchant_id)]);
  }

  const buyerColumns = database.exec('PRAGMA table_info(buyer_users)')[0]?.values || [];
  const buyerColumnNames = new Set(buyerColumns.map(column => String(column[1])));
  if (!buyerColumnNames.has('phone_e164')) {
    database.run('ALTER TABLE buyer_users ADD COLUMN phone_e164 TEXT');
  }
  if (!buyerColumnNames.has('phone_verified_at')) {
    database.run('ALTER TABLE buyer_users ADD COLUMN phone_verified_at TEXT');
  }
  database.run('CREATE UNIQUE INDEX IF NOT EXISTS buyer_users_phone_unique ON buyer_users (phone_e164) WHERE phone_e164 IS NOT NULL');

  const orderColumns = database.exec('PRAGMA table_info(orders)')[0]?.values || [];
  const orderColumnNamesForBuyer = new Set(orderColumns.map(column => String(column[1])));
  if (!orderColumnNamesForBuyer.has('buyer_id')) {
    database.run('ALTER TABLE orders ADD COLUMN buyer_id TEXT');
  }
  const orderColumnNames = new Set(orderColumns.map(column => String(column[1])));
  const financeOrderColumns = [
    ['currency', "TEXT NOT NULL DEFAULT 'CNY'"],
    ['platform_fee_cents', 'INTEGER NOT NULL DEFAULT 0'],
    ['payment_fee_cents', 'INTEGER NOT NULL DEFAULT 0'],
    ['merchant_net_cents', 'INTEGER NOT NULL DEFAULT 0'],
    ['paid_at', 'TEXT']
  ];
  for (const [name, definition] of financeOrderColumns) {
    if (!orderColumnNames.has(name)) {
      database.run(`ALTER TABLE orders ADD COLUMN ${name} ${definition}`);
    }
  }
  if (!orderColumnNames.has('customer_phone_e164')) {
    database.run('ALTER TABLE orders ADD COLUMN customer_phone_e164 TEXT');
  }
  if (!orderColumnNames.has('fulfillment_status')) {
    database.run("ALTER TABLE orders ADD COLUMN fulfillment_status TEXT NOT NULL DEFAULT 'unfulfilled'");
  }
  if (!orderColumnNames.has('carrier')) {
    database.run('ALTER TABLE orders ADD COLUMN carrier TEXT');
  }
  if (!orderColumnNames.has('tracking_number')) {
    database.run('ALTER TABLE orders ADD COLUMN tracking_number TEXT');
  }
  if (!orderColumnNames.has('shipped_at')) {
    database.run('ALTER TABLE orders ADD COLUMN shipped_at TEXT');
  }
  if (!orderColumnNames.has('confirmed_at')) {
    database.run('ALTER TABLE orders ADD COLUMN confirmed_at TEXT');
  }
  if (!orderColumnNames.has('settlement_available_at')) {
    database.run('ALTER TABLE orders ADD COLUMN settlement_available_at TEXT');
  }
  if (!orderColumnNames.has('claimed_at')) {
    database.run('ALTER TABLE orders ADD COLUMN claimed_at TEXT');
  }
  if (!orderColumnNames.has('shipping_template_id')) {
    database.run('ALTER TABLE orders ADD COLUMN shipping_template_id TEXT');
  }
  if (!orderColumnNames.has('shipping_template_name')) {
    database.run('ALTER TABLE orders ADD COLUMN shipping_template_name TEXT');
  }
  if (!orderColumnNames.has('shipping_rule_snapshot')) {
    database.run('ALTER TABLE orders ADD COLUMN shipping_rule_snapshot TEXT');
  }
  if (!orderColumnNames.has('refund_policy_snapshot')) {
    database.run('ALTER TABLE orders ADD COLUMN refund_policy_snapshot TEXT');
  }

  database.run('CREATE INDEX IF NOT EXISTS orders_customer_phone_idx ON orders (customer_phone_e164, created_at DESC)');
  database.run('CREATE INDEX IF NOT EXISTS orders_customer_email_idx ON orders (customer_email COLLATE NOCASE, created_at DESC)');

  const ordersMissingNormalizedPhone = queryAll(database, `
    SELECT id, customer_phone FROM orders WHERE customer_phone_e164 IS NULL
  `);
  for (const order of ordersMissingNormalizedPhone) {
    const phone = normalizeContactPhone(String(order.customer_phone || '')) || normalizeChinaPhone(String(order.customer_phone || ''));
    if (phone) {
      database.run('UPDATE orders SET customer_phone_e164 = ? WHERE id = ?', [phone, String(order.id)]);
    }
  }
  database.run("UPDATE orders SET claimed_at = created_at WHERE buyer_id IS NOT NULL AND claimed_at IS NULL");

  database.run(`
    INSERT OR IGNORE INTO merchants (id, name, created_at)
    VALUES (?, ?, ?)
  `, ['mer_1', 'Morrow Studio', new Date().toISOString()]);

  const demoUser = database.prepare(`
    SELECT id FROM merchant_users WHERE merchant_id = 'mer_1' LIMIT 1
  `);
  const hasDemoUser = demoUser.step();
  demoUser.free();

  if (!hasDemoUser) {
    const now = new Date().toISOString();
    database.run(`
      INSERT INTO merchant_users (id, merchant_id, email, password_hash, name, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [
      'usr_demo_merchant',
      'mer_1',
      'demo@morrow.local',
      hashPassword('morrow1234'),
      'Morrow 演示商家',
      now
    ]);
  }

  const demoAdmin = database.prepare(`
    SELECT id FROM admin_users WHERE email = 'admin@morrow.local' LIMIT 1
  `);
  const hasDemoAdmin = demoAdmin.step();
  demoAdmin.free();

  if (!hasDemoAdmin) {
    const now = new Date().toISOString();
    database.run(`
      INSERT INTO admin_users (id, email, password_hash, name, created_at)
      VALUES (?, ?, ?, ?, ?)
    `, [
      'adm_demo_platform',
      'admin@morrow.local',
      hashPassword('admin1234'),
      'Morrow 平台管理员',
      now
    ]);
  }

  const demoBuyer = database.prepare(`
    SELECT id FROM buyer_users WHERE email = 'buyer@morrow.local' LIMIT 1
  `);
  const hasDemoBuyer = demoBuyer.step();
  demoBuyer.free();

  if (!hasDemoBuyer) {
    const now = new Date().toISOString();
    database.run(`
      INSERT INTO buyer_users (id, email, password_hash, name, created_at)
      VALUES (?, ?, ?, ?, ?)
    `, [
      'buy_demo_buyer',
      'buyer@morrow.local',
      hashPassword('buyer1234'),
      'Morrow 演示买家',
      now
    ]);
  }

  if (isSandboxCheckoutEnabled()) initializeSandboxCheckout(database);
  if (process.env.MORROW_STRIPE_SANDBOX === '1') initializePlatformPayments(database);
  persistDatabase(database);
  return database;
}

function ensureSandboxOnboardingItemColumns(database: Database) {
  if (process.env.MORROW_STRIPE_SANDBOX !== '1') return;
  const tables = database.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'stripe_sandbox_onboarding_status'")[0]?.values || [];
  if (!tables.length) return;
  const onboardingColumns = database.exec('PRAGMA table_info(stripe_sandbox_onboarding_status)')[0]?.values || [];
  const onboardingColumnNames = new Set(onboardingColumns.map(column => String(column[1])));
  let changed = false;
  if (!onboardingColumnNames.has('due_items')) {
    database.run('ALTER TABLE stripe_sandbox_onboarding_status ADD COLUMN due_items TEXT');
    changed = true;
  }
  if (!onboardingColumnNames.has('pending_items')) {
    database.run('ALTER TABLE stripe_sandbox_onboarding_status ADD COLUMN pending_items TEXT');
    changed = true;
  }
  if (changed) persistDatabase(database);
}

export async function getDatabase() {
  if (!globalForDatabase.morrowDatabasePromise) {
    globalForDatabase.morrowDatabasePromise = createDatabase();
  }
  const database = await globalForDatabase.morrowDatabasePromise;
  // Dev servers keep the opened sql.js database on globalThis across hot reloads.
  // A process started before these columns existed would otherwise query them and fail.
  ensureSandboxOnboardingItemColumns(database);
  return database;
}

export function queryAll(
  database: Database,
  sql: string,
  params: (string | number | null)[] = []
) {
  const statement = database.prepare(sql);
  try {
    statement.bind(params);
    const rows: Record<string, unknown>[] = [];
    while (statement.step()) rows.push(statement.getAsObject());
    return rows;
  } finally {
    statement.free();
  }
}

export function queryOne(
  database: Database,
  sql: string,
  params: (string | number | null)[] = []
) {
  return queryAll(database, sql, params)[0];
}

export function writeDatabase(database: Database, sql: string, params: (string | number | null)[] = []) {
  database.run(sql, params);
  persistDatabase(database);
}
