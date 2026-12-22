import { randomUUID } from 'node:crypto';
import type Stripe from 'stripe';
import { getDatabase, persistDatabase, queryOne } from './db';
import { assertSandboxAccountOwnership, StripeSandboxError } from './stripe-sandbox';
import {
  labelStripeRequirementFields,
  parseRequirementLabels,
  serializeRequirementLabels
} from './stripe-requirement-labels';

export type MerchantStripeAccount = {
  merchantId: string;
  stripeAccountId: string | null;
  onboardingKey: string;
  detailsSubmitted: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  payoutSchedule: string;
  syncedAt: string | null;
};

function mapAccount(row: Record<string, unknown>): MerchantStripeAccount {
  return {
    merchantId: String(row.merchant_id),
    stripeAccountId: row.stripe_account_id ? String(row.stripe_account_id) : null,
    onboardingKey: String(row.onboarding_key),
    detailsSubmitted: Boolean(Number(row.details_submitted || 0)),
    chargesEnabled: Boolean(Number(row.charges_enabled || 0)),
    payoutsEnabled: Boolean(Number(row.payouts_enabled || 0)),
    payoutSchedule: String(row.payout_schedule || 'unknown'),
    syncedAt: row.synced_at ? String(row.synced_at) : null
  };
}

export async function getMerchantStripeAccount(merchantId: string): Promise<MerchantStripeAccount | null> {
  const database = await getDatabase();
  const row = queryOne(database, 'SELECT * FROM merchant_stripe_sandbox_accounts WHERE merchant_id = ? LIMIT 1', [merchantId]);
  return row ? mapAccount(row) : null;
}

export async function getStripeOnboardingStatus(accountId: string | null | undefined) {
  if (!accountId || process.env.FEWORI_STRIPE_SANDBOX !== '1') return null;
  const database = await getDatabase();
  const row = queryOne(
    database,
    'SELECT due_count, overdue_count, pending_count, disabled_reason, card_payments_active, due_items, pending_items FROM stripe_sandbox_onboarding_status WHERE stripe_account_id = ?',
    [accountId]
  );
  return row ? {
    dueCount: Number(row.due_count || 0),
    overdueCount: Number(row.overdue_count || 0),
    pendingCount: Number(row.pending_count || 0),
    dueItems: parseRequirementLabels(row.due_items),
    pendingItems: parseRequirementLabels(row.pending_items),
    restricted: Boolean(row.disabled_reason),
    cardPaymentsActive: row.card_payments_active == null ? null : Number(row.card_payments_active) === 1
  } : null;
}

export async function prepareMerchantStripeOnboarding(merchantId: string) {
  const database = await getDatabase();
  database.run(`INSERT OR IGNORE INTO merchant_stripe_sandbox_accounts (merchant_id, onboarding_key, created_at) VALUES (?, ?, ?)`, [merchantId, randomUUID(), new Date().toISOString()]);
  persistDatabase(database);
  const account = await getMerchantStripeAccount(merchantId);
  if (!account) throw new StripeSandboxError('binding_conflict');
  return account;
}

// A separate table prevents importing or overwriting any legacy/live account binding.
export async function saveMerchantStripeAccount(merchantId: string, account: Stripe.Account) {
  assertSandboxAccountOwnership(account, merchantId);
  const database = await getDatabase();
  const current = queryOne(database, 'SELECT stripe_account_id FROM merchant_stripe_sandbox_accounts WHERE merchant_id = ?', [merchantId]);
  if (!current || (current.stripe_account_id && String(current.stripe_account_id) !== account.id)) {
    throw new StripeSandboxError('binding_conflict');
  }
  database.run(`UPDATE merchant_stripe_sandbox_accounts SET stripe_account_id = ? WHERE merchant_id = ? AND (stripe_account_id IS NULL OR stripe_account_id = ?)`, [account.id, merchantId, account.id]);
  persistDatabase(database);
}

export async function getSandboxMerchantForAccount(accountId: string) {
  const database = await getDatabase();
  const row = queryOne(database, 'SELECT merchant_id FROM merchant_stripe_sandbox_accounts WHERE stripe_account_id = ? LIMIT 1', [accountId]);
  return row ? String(row.merchant_id) : null;
}

export async function isSandboxWebhookProcessed(eventId: string) {
  const database = await getDatabase();
  return Boolean(queryOne(database, 'SELECT event_id FROM stripe_sandbox_webhook_events WHERE event_id = ?', [eventId]));
}

export async function syncMerchantStripeAccount(account: Stripe.Account, merchantId: string, eventId?: string) {
  assertSandboxAccountOwnership(account, merchantId);
  const database = await getDatabase();
  const binding = queryOne(database, 'SELECT stripe_account_id FROM merchant_stripe_sandbox_accounts WHERE merchant_id = ?', [merchantId]);
  if (!binding || String(binding.stripe_account_id) !== account.id) throw new StripeSandboxError('account_mismatch');
  if (eventId && queryOne(database, 'SELECT event_id FROM stripe_sandbox_webhook_events WHERE event_id = ?', [eventId])) return;
  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`UPDATE merchant_stripe_sandbox_accounts SET details_submitted = ?, charges_enabled = ?, payouts_enabled = ?, payout_schedule = ?, synced_at = ? WHERE merchant_id = ? AND stripe_account_id = ?`, [account.details_submitted ? 1 : 0, account.charges_enabled ? 1 : 0, account.payouts_enabled ? 1 : 0, account.settings?.payouts?.schedule?.interval || 'unknown', now, merchantId, account.id]);
    if (account.requirements) {
      const requirements = account.requirements;
      const reason = requirements.disabled_reason;
      const dueFields = [...new Set([...(requirements.currently_due ?? []), ...(requirements.past_due ?? [])])];
      const pendingFields = [...new Set([...(requirements.pending_verification ?? [])])];
      const dueItems = serializeRequirementLabels(labelStripeRequirementFields(dueFields));
      const pendingItems = serializeRequirementLabels(labelStripeRequirementFields(pendingFields));
      database.run(`INSERT INTO stripe_sandbox_onboarding_status
        (stripe_account_id, due_count, overdue_count, pending_count, disabled_reason, synced_at, card_payments_active, due_items, pending_items) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(stripe_account_id) DO UPDATE SET due_count = excluded.due_count,
          overdue_count = excluded.overdue_count, pending_count = excluded.pending_count,
          disabled_reason = excluded.disabled_reason, synced_at = excluded.synced_at, card_payments_active = excluded.card_payments_active,
          due_items = excluded.due_items, pending_items = excluded.pending_items`, [
        account.id, requirements.currently_due?.length || 0, requirements.past_due?.length || 0,
        requirements.pending_verification?.length || 0, reason && /^[a-z_.]{1,80}$/.test(reason) ? reason : null, now,
        account.capabilities?.card_payments === 'active' ? 1 : 0,
        dueItems, pendingItems
      ]);
    } else if (process.env.FEWORI_STRIPE_SANDBOX === '1') {
      database.run('DELETE FROM stripe_sandbox_onboarding_status WHERE stripe_account_id = ?', [account.id]);
    }
    if (eventId) database.run('INSERT OR IGNORE INTO stripe_sandbox_webhook_events (event_id, stripe_account_id, processed_at) VALUES (?, ?, ?)', [eventId, account.id, now]);
    database.run('COMMIT');
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }
  persistDatabase(database);
}
