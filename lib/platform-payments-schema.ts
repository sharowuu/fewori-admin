import type { Database } from './db';

// Only the dedicated sandbox database is migrated. Legacy CNY books stay untouched.
export function initializePlatformPayments(db: Database) {
  db.run(`
    CREATE TABLE IF NOT EXISTS platform_product_prices (
      product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
      merchant_id TEXT NOT NULL REFERENCES merchants(id),
      usd_cents INTEGER NOT NULL CHECK (usd_cents BETWEEN 50 AND 1000000),
      shipping_usd_cents INTEGER NOT NULL CHECK (shipping_usd_cents BETWEEN 0 AND 1000000),
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sandbox_merchant_direct_orders (
      order_id TEXT PRIMARY KEY REFERENCES orders(id),
      merchant_id TEXT NOT NULL REFERENCES merchants(id),
      stripe_account_id TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK(amount_cents BETWEEN 50 AND 2000000),
      currency TEXT NOT NULL DEFAULT 'usd' CHECK(currency='usd'),
      session_id TEXT UNIQUE,
      expires_at INTEGER,
      inventory_state TEXT NOT NULL DEFAULT 'none' CHECK(inventory_state IN ('none','reserved','consumed','released')),
      payment_intent_id TEXT UNIQUE,
      charge_id TEXT UNIQUE,
      verified_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS sandbox_direct_snapshot_immutable BEFORE UPDATE ON sandbox_merchant_direct_orders
    WHEN OLD.order_id != NEW.order_id OR OLD.merchant_id != NEW.merchant_id OR OLD.stripe_account_id != NEW.stripe_account_id
      OR OLD.amount_cents != NEW.amount_cents OR OLD.currency != NEW.currency OR OLD.created_at != NEW.created_at
      OR (OLD.session_id IS NOT NULL AND NEW.session_id IS NOT OLD.session_id)
      OR (OLD.payment_intent_id IS NOT NULL AND NEW.payment_intent_id IS NOT OLD.payment_intent_id)
      OR (OLD.charge_id IS NOT NULL AND NEW.charge_id IS NOT OLD.charge_id)
    BEGIN SELECT RAISE(ABORT, 'Sandbox direct payment snapshot is immutable'); END;
    CREATE TABLE IF NOT EXISTS sandbox_merchant_direct_events (
      event_id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES sandbox_merchant_direct_orders(order_id),
      event_type TEXT NOT NULL,
      processed_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sandbox_merchant_provisioning (
      merchant_id TEXT PRIMARY KEY REFERENCES merchants(id),
      case_id TEXT NOT NULL REFERENCES merchant_kyc_cases(id),
      status TEXT NOT NULL CHECK(status IN ('pending','failed','bound')),
      failure_code TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS platform_merchant_rates (
      merchant_id TEXT PRIMARY KEY REFERENCES merchants(id),
      rate_bps INTEGER NOT NULL CHECK (rate_bps BETWEEN 0 AND 10000),
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS platform_payment_orders (
      order_id TEXT PRIMARY KEY REFERENCES orders(id),
      merchant_id TEXT NOT NULL REFERENCES merchants(id),
      connected_account_id TEXT NOT NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      currency TEXT NOT NULL DEFAULT 'usd' CHECK (currency = 'usd'),
      rate_bps INTEGER NOT NULL CHECK (rate_bps BETWEEN 0 AND 10000),
      service_fee_cents INTEGER NOT NULL CHECK (service_fee_cents >= 0),
      settlement_days INTEGER NOT NULL DEFAULT 20 CHECK (settlement_days = 20),
      policy_version TEXT NOT NULL,
      session_id TEXT UNIQUE,
      expires_at INTEGER,
      inventory_state TEXT NOT NULL DEFAULT 'none' CHECK (inventory_state IN ('none','reserved','consumed','released')),
      charge_id TEXT UNIQUE,
      payment_intent_id TEXT UNIQUE,
      balance_transaction_id TEXT,
      processing_fee_cents INTEGER,
      net_cents INTEGER,
      available_on INTEGER,
      reconciliation_status TEXT NOT NULL DEFAULT 'pending' CHECK (reconciliation_status IN ('pending','matched','mismatch')),
      refunded_cents INTEGER NOT NULL DEFAULT 0,
      refund_in_progress INTEGER NOT NULL DEFAULT 0,
      disputed INTEGER NOT NULL DEFAULT 0,
      manual_hold TEXT,
      risk_checked_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS platform_order_snapshot_immutable BEFORE UPDATE ON platform_payment_orders
    WHEN OLD.merchant_id != NEW.merchant_id OR OLD.connected_account_id != NEW.connected_account_id
      OR OLD.amount_cents != NEW.amount_cents OR OLD.currency != NEW.currency OR OLD.rate_bps != NEW.rate_bps
      OR OLD.service_fee_cents != NEW.service_fee_cents OR OLD.settlement_days != NEW.settlement_days
      OR OLD.policy_version != NEW.policy_version OR OLD.created_at != NEW.created_at
    BEGIN SELECT RAISE(ABORT, 'Payment snapshot is immutable'); END;
    CREATE TABLE IF NOT EXISTS platform_payment_events (
      event_id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      event_type TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS platform_payment_ledger (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      kind TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      currency TEXT NOT NULL CHECK (currency = 'usd'),
      reference TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(order_id,kind,reference)
    );
    CREATE TRIGGER IF NOT EXISTS platform_ledger_no_update BEFORE UPDATE ON platform_payment_ledger
      BEGIN SELECT RAISE(ABORT,'Ledger is append-only'); END;
    CREATE TRIGGER IF NOT EXISTS platform_ledger_no_delete BEFORE DELETE ON platform_payment_ledger
      BEGIN SELECT RAISE(ABORT,'Ledger is append-only'); END;
    CREATE TABLE IF NOT EXISTS platform_settlement_transfers (
      order_id TEXT PRIMARY KEY REFERENCES platform_payment_orders(order_id),
      request_key TEXT NOT NULL UNIQUE,
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      destination TEXT NOT NULL,
      source_charge TEXT NOT NULL,
      transfer_group TEXT NOT NULL,
      requested_at TEXT NOT NULL,
      transfer_id TEXT UNIQUE,
      status TEXT NOT NULL CHECK (status IN ('requesting','unknown','transferred','mismatch','reversed')),
      admin_id TEXT NOT NULL,
      reversed_cents INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS platform_transfer_snapshot_immutable BEFORE UPDATE ON platform_settlement_transfers
    WHEN OLD.request_key != NEW.request_key OR OLD.amount_cents != NEW.amount_cents
      OR OLD.destination != NEW.destination OR OLD.source_charge != NEW.source_charge
      OR OLD.transfer_group != NEW.transfer_group OR OLD.requested_at != NEW.requested_at
    BEGIN SELECT RAISE(ABORT,'Transfer request is immutable'); END;
    CREATE TABLE IF NOT EXISTS platform_payment_audits (
      id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, order_id TEXT,
      admin_id TEXT NOT NULL, action TEXT NOT NULL, before_value TEXT, after_value TEXT,
      reason TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS platform_audits_no_update BEFORE UPDATE ON platform_payment_audits
      BEGIN SELECT RAISE(ABORT,'Audit is append-only'); END;
    CREATE TRIGGER IF NOT EXISTS platform_audits_no_delete BEFORE DELETE ON platform_payment_audits
      BEGIN SELECT RAISE(ABORT,'Audit is append-only'); END;
  `);
  const columns = db.exec('PRAGMA table_info(platform_payment_orders)')[0]?.values ?? [];
  if (!columns.some(column => column[1] === 'refund_in_progress')) {
    db.run('ALTER TABLE platform_payment_orders ADD COLUMN refund_in_progress INTEGER NOT NULL DEFAULT 0');
  }

  // Stage 4–6: merchant-direct refund sync, reconciliation, after-sales, shipping edits, buyer notices.
  const directColumns = db.exec('PRAGMA table_info(sandbox_merchant_direct_orders)')[0]?.values ?? [];
  const directNames = new Set(directColumns.map(column => String(column[1])));
  const directAlters: Array<[string, string]> = [
    ['balance_transaction_id', 'TEXT'],
    ['processing_fee_cents', 'INTEGER'],
    ['net_cents', 'INTEGER'],
    ['refunded_cents', 'INTEGER NOT NULL DEFAULT 0'],
    ['reconciliation_status', "TEXT NOT NULL DEFAULT 'pending'"],
    ['inventory_restored_at', 'TEXT'],
    ['fee_checked_at', 'TEXT']
  ];
  for (const [name, ddl] of directAlters) {
    if (!directNames.has(name)) db.run(`ALTER TABLE sandbox_merchant_direct_orders ADD COLUMN ${name} ${ddl}`);
  }

  db.run(`
    CREATE TABLE IF NOT EXISTS sandbox_direct_after_sales (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES sandbox_merchant_direct_orders(order_id),
      merchant_id TEXT NOT NULL REFERENCES merchants(id),
      kind TEXT NOT NULL CHECK (kind IN ('refund', 'return')),
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      currency TEXT NOT NULL DEFAULT 'usd' CHECK (currency = 'usd'),
      reason TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('requested', 'approved_waiting_stripe', 'rejected', 'closed')),
      decision_by TEXT CHECK (decision_by IS NULL OR decision_by IN ('merchant', 'admin')),
      decision_actor_id TEXT,
      decision_reason TEXT,
      decided_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sandbox_direct_after_sales_order_idx
      ON sandbox_direct_after_sales (order_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS sandbox_direct_after_sales_merchant_idx
      ON sandbox_direct_after_sales (merchant_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS sandbox_direct_after_sale_events (
      id TEXT PRIMARY KEY,
      after_sale_id TEXT NOT NULL REFERENCES sandbox_direct_after_sales(id),
      order_id TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      actor_id TEXT,
      action TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS sandbox_direct_after_sale_events_no_update
      BEFORE UPDATE ON sandbox_direct_after_sale_events
      BEGIN SELECT RAISE(ABORT, 'After-sale audit is append-only'); END;
    CREATE TRIGGER IF NOT EXISTS sandbox_direct_after_sale_events_no_delete
      BEFORE DELETE ON sandbox_direct_after_sale_events
      BEGIN SELECT RAISE(ABORT, 'After-sale audit is append-only'); END;

    CREATE TABLE IF NOT EXISTS sandbox_direct_shipping_edits (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      merchant_id TEXT NOT NULL REFERENCES merchants(id),
      previous_carrier TEXT,
      previous_tracking TEXT,
      new_carrier TEXT NOT NULL,
      new_tracking TEXT NOT NULL,
      edited_at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS sandbox_direct_shipping_edits_no_update
      BEFORE UPDATE ON sandbox_direct_shipping_edits
      BEGIN SELECT RAISE(ABORT, 'Shipping edit log is append-only'); END;
    CREATE TRIGGER IF NOT EXISTS sandbox_direct_shipping_edits_no_delete
      BEFORE DELETE ON sandbox_direct_shipping_edits
      BEGIN SELECT RAISE(ABORT, 'Shipping edit log is append-only'); END;

    CREATE TABLE IF NOT EXISTS buyer_notifications (
      id TEXT PRIMARY KEY,
      buyer_id TEXT NOT NULL REFERENCES buyer_users(id) ON DELETE CASCADE,
      order_id TEXT REFERENCES orders(id),
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      link TEXT,
      read_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS buyer_notifications_buyer_created_idx
      ON buyer_notifications (buyer_id, created_at DESC);
  `);
}
