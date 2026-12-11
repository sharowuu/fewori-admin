import type { Database } from 'sql.js';
import { SANDBOX_CHECKOUT_PRODUCT, SANDBOX_COMMISSION_PRODUCT, SANDBOX_COMMISSION_POLICY } from './stripe-sandbox-checkout-config';

export function initializeSandboxCheckout(database: Database) {
  database.run(`
    CREATE TABLE IF NOT EXISTS stripe_sandbox_checkout_products (
      id TEXT PRIMARY KEY,
      merchant_id TEXT NOT NULL REFERENCES merchants(id),
      title TEXT NOT NULL,
      price_cents INTEGER NOT NULL CHECK (price_cents = 1000),
      currency TEXT NOT NULL CHECK (currency = 'usd'),
      stock INTEGER NOT NULL CHECK (stock >= 0)
    );
    CREATE TABLE IF NOT EXISTS stripe_sandbox_checkout_orders (
      id TEXT PRIMARY KEY,
      public_token TEXT NOT NULL UNIQUE,
      submission_id TEXT NOT NULL UNIQUE,
      product_id TEXT NOT NULL REFERENCES stripe_sandbox_checkout_products(id),
      merchant_id TEXT NOT NULL REFERENCES merchants(id),
      stripe_account_id TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents = 1000),
      currency TEXT NOT NULL CHECK (currency = 'usd'),
      status TEXT NOT NULL CHECK (status IN ('awaiting_payment', 'paid', 'expired')),
      session_id TEXT UNIQUE,
      expires_at INTEGER NOT NULL DEFAULT 0 CHECK (expires_at >= 0),
      created_at TEXT NOT NULL,
      paid_at TEXT,
      CHECK (status <> 'paid' OR (session_id IS NOT NULL AND paid_at IS NOT NULL))
    );
    CREATE TABLE IF NOT EXISTS stripe_sandbox_checkout_receipts (
      order_id TEXT PRIMARY KEY REFERENCES stripe_sandbox_checkout_orders(id),
      stripe_account_id TEXT NOT NULL,
      session_id TEXT NOT NULL UNIQUE,
      payment_intent_id TEXT NOT NULL UNIQUE,
      event_id TEXT NOT NULL UNIQUE,
      amount_cents INTEGER NOT NULL CHECK (amount_cents = 1000),
      currency TEXT NOT NULL CHECK (currency = 'usd'),
      paid_at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS sandbox_checkout_receipts_no_update
      BEFORE UPDATE ON stripe_sandbox_checkout_receipts
      BEGIN SELECT RAISE(ABORT, 'Sandbox payment receipts are immutable'); END;
    CREATE TRIGGER IF NOT EXISTS sandbox_checkout_receipts_no_delete
      BEFORE DELETE ON stripe_sandbox_checkout_receipts
      BEGIN SELECT RAISE(ABORT, 'Sandbox payment receipts are immutable'); END;
    CREATE TABLE IF NOT EXISTS stripe_sandbox_commission_orders (
      order_id TEXT PRIMARY KEY REFERENCES stripe_sandbox_checkout_orders(id),
      policy TEXT NOT NULL CHECK (policy = '${SANDBOX_COMMISSION_POLICY}'),
      fee_payer TEXT NOT NULL CHECK (fee_payer = 'account'),
      loss_payer TEXT NOT NULL CHECK (loss_payer = 'stripe'),
      fee_base_cents INTEGER NOT NULL CHECK (fee_base_cents = 1000),
      rate_bps INTEGER NOT NULL CHECK (rate_bps = 200),
      expected_fee_cents INTEGER NOT NULL CHECK (expected_fee_cents = 20),
      currency TEXT NOT NULL CHECK (currency = 'usd')
    );
    CREATE TABLE IF NOT EXISTS stripe_sandbox_commission_payment_checks (
      order_id TEXT PRIMARY KEY REFERENCES stripe_sandbox_commission_orders(order_id),
      charge_id TEXT UNIQUE,
      intent_fee_cents INTEGER,
      status TEXT NOT NULL CHECK (status IN ('pending', 'mismatch'))
    );
    CREATE TRIGGER IF NOT EXISTS sandbox_commission_orders_no_update
      BEFORE UPDATE ON stripe_sandbox_commission_orders
      BEGIN SELECT RAISE(ABORT, 'Sandbox commission snapshots are immutable'); END;
    CREATE TRIGGER IF NOT EXISTS sandbox_commission_orders_no_delete
      BEFORE DELETE ON stripe_sandbox_commission_orders
      BEGIN SELECT RAISE(ABORT, 'Sandbox commission snapshots are immutable'); END;
    CREATE TRIGGER IF NOT EXISTS sandbox_commission_checks_no_update
      BEFORE UPDATE ON stripe_sandbox_commission_payment_checks
      BEGIN SELECT RAISE(ABORT, 'Sandbox commission payment checks are immutable'); END;
    CREATE TRIGGER IF NOT EXISTS sandbox_commission_checks_no_delete
      BEFORE DELETE ON stripe_sandbox_commission_payment_checks
      BEGIN SELECT RAISE(ABORT, 'Sandbox commission payment checks are immutable'); END;
  `);
  for (const product of [SANDBOX_CHECKOUT_PRODUCT, SANDBOX_COMMISSION_PRODUCT]) {
    database.run(`INSERT OR IGNORE INTO stripe_sandbox_checkout_products (id, merchant_id, title, price_cents, currency, stock)
      SELECT ?, id, ?, ?, ?, ? FROM merchants WHERE id = ?`, [product.id, product.title, product.amountCents, product.currency, product.stock, product.merchantId]);
  }
}
