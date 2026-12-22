import { randomUUID } from 'node:crypto';
import type Stripe from 'stripe';
import { getDatabase, persistDatabase, queryOne } from './db';
import { getApprovedBusinessForStripe, getMerchantKycEligibility, type KycBusinessProfile } from './kyc';
import { getConnectCountry, getStripe } from './stripe';
import { getMerchantStripeAccount, saveMerchantStripeAccount, syncMerchantStripeAccount } from './stripe-connect';
import { assertSandboxAccountOwnership, assertStripeSandboxConfiguration, hasUnexpiredKyc, StripeSandboxError } from './stripe-sandbox';
import { SANDBOX_CHECKOUT_PLATFORM_ID } from './stripe-sandbox-checkout-config';
import { merchantDirectEnabled } from './merchant-direct-config';

export class OnboardingError extends Error {
  constructor(readonly code: 'kyc_required' | 'profile_required' | 'profile_changed' | 'retry_review' | 'publishable_key_required') {
    super(code);
  }
}

export function getOnboardingPublishableKey() {
  const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() || '';
  return /^pk_test_[A-Za-z0-9]+$/.test(key) ? key : null;
}

export function buildOnboardingBusinessPrefill(profile: KycBusinessProfile) {
  let website: string | undefined;
  try {
    const url = new URL(profile.website || '');
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) {
      // Remove queries and fragments that may contain tracking tokens or personal information.
      website = `${url.origin}${url.pathname}`;
    }
  } catch { /* Stripe can collect the website as a missing requirement. */ }
  const businessProfile: Stripe.AccountCreateParams.BusinessProfile = {
    name: (profile.tradingName || profile.legalName).trim(),
    product_description: profile.businessDescription.trim(),
    ...(website ? { url: website } : {})
  };
  const isCompany = profile.entityType === 'llc' || profile.entityType === 'corporation';
  return {
    email: profile.contactEmail.trim(),
    business_profile: businessProfile,
    ...(isCompany ? { business_type: 'company' as const, company: { name: profile.legalName.trim() } } : {})
  };
}

export async function getVerifiedOnboardingAccount(merchantId: string, allowCreate: boolean) {
  assertStripeSandboxConfiguration();
  const eligibility = await getMerchantKycEligibility(merchantId);
  if (!hasUnexpiredKyc(eligibility)) throw new OnboardingError('kyc_required');
  const stripe = getStripe();
  if ((await stripe.accounts.retrieve()).id !== SANDBOX_CHECKOUT_PLATFORM_ID) throw new StripeSandboxError('account_mismatch');

  const existing = await getMerchantStripeAccount(merchantId);
  if (existing?.stripeAccountId) {
    const account = await stripe.accounts.retrieve(existing.stripeAccountId);
    if (account.id !== existing.stripeAccountId) throw new StripeSandboxError('account_mismatch');
    assertSandboxAccountOwnership(account, merchantId);
    await syncMerchantStripeAccount(account, merchantId);
    return account;
  }
  if (!allowCreate) throw new StripeSandboxError('account_mismatch');
  const approved = await getApprovedBusinessForStripe(merchantId);
  if (!approved || !approved.profile.legalName || !approved.profile.contactEmail
    || approved.profile.registrationCountry !== 'US' || getConnectCountry() !== 'US') {
    throw new OnboardingError('profile_required');
  }
  const database = await getDatabase();
  if (queryOne(database, 'SELECT status FROM merchants WHERE id=?', [merchantId])?.status !== 'active') throw new OnboardingError('kyc_required');
  const binding = queryOne(database, 'SELECT stripe_account_id, onboarding_key FROM merchant_stripe_sandbox_accounts WHERE merchant_id = ?', [merchantId]);
  if (binding?.stripe_account_id) return getVerifiedOnboardingAccount(merchantId, false);
  const onboardingKey = binding ? String(binding.onboarding_key) : randomUUID();
  const now = new Date().toISOString();
  const request = queryOne(database, `SELECT submission_id, requested_at FROM stripe_sandbox_onboarding_prefills WHERE merchant_id = ?`, [merchantId]);
  if (!binding && request) throw new StripeSandboxError('binding_conflict');
  if (request) {
    if (request.submission_id !== approved.id) throw new OnboardingError('profile_changed');
    const requestedAt = Date.parse(String(request.requested_at));
    if (!Number.isFinite(requestedAt) || Date.now() - requestedAt >= 23 * 3600_000) throw new OnboardingError('retry_review');
  } else {
    // Do not silently retry any legacy creation with an unknown result or different request parameters.
    if (binding) throw new OnboardingError('retry_review');
    database.run('BEGIN');
    try {
      database.run('INSERT INTO merchant_stripe_sandbox_accounts (merchant_id, onboarding_key, created_at) VALUES (?, ?, ?)', [merchantId, onboardingKey, now]);
      database.run('INSERT INTO stripe_sandbox_onboarding_prefills (merchant_id, submission_id, requested_at) VALUES (?, ?, ?)', [merchantId, approved.id, now]);
      database.run('COMMIT');
    } catch (error) {
      database.run('ROLLBACK');
      throw error;
    }
    persistDatabase(database);
  }
  const freshEligibility = await getMerchantKycEligibility(merchantId);
  if (!hasUnexpiredKyc(freshEligibility)
    || queryOne(database, 'SELECT status FROM merchants WHERE id=?', [merchantId])?.status !== 'active') throw new OnboardingError('kyc_required');
  const current = queryOne(database, `SELECT s.id FROM merchant_kyc_cases c JOIN merchant_kyc_submissions s
    ON s.case_id=c.id AND s.merchant_id=c.merchant_id AND s.version=c.version WHERE c.merchant_id=? AND c.status='approved' AND s.decision='approved'`, [merchantId]);
  if (current?.id !== approved.id) throw new OnboardingError('profile_changed');
  const account = await stripe.accounts.create({
    type: 'express',
    country: 'US',
    ...buildOnboardingBusinessPrefill(approved.profile),
    capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
    settings: { payouts: { schedule: { interval: 'manual' } } },
    metadata: { merchant_id: merchantId, fewori_environment: 'sandbox' }
  }, { idempotencyKey: `fewori-sandbox-account-${onboardingKey}` });
  await saveMerchantStripeAccount(merchantId, account);
  await syncMerchantStripeAccount(account, merchantId);
  return account;
}

export async function createEmbeddedSandboxSession(merchantId: string) {
  const publishableKey = getOnboardingPublishableKey();
  if (!publishableKey) throw new OnboardingError('publishable_key_required');
  const account = await getVerifiedOnboardingAccount(merchantId, !merchantDirectEnabled());
  const eligibility = await getMerchantKycEligibility(merchantId);
  if (!hasUnexpiredKyc(eligibility)) throw new OnboardingError('kyc_required');
  const session = await getStripe().accountSessions.create({ account: account.id, components: { account_onboarding: { enabled: true } } });
  if (session.livemode !== false || session.account !== account.id || !session.components.account_onboarding.enabled || !session.client_secret) {
    throw new StripeSandboxError('account_mismatch');
  }
  return { clientSecret: session.client_secret };
}
