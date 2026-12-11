import type Stripe from 'stripe';
import { isSandboxCheckoutEnabled, SANDBOX_CHECKOUT_PRODUCT, SANDBOX_CUSTOM_FIXTURE, SANDBOX_COMMISSION_PRODUCT, SANDBOX_COMMISSION_FIXTURE } from './stripe-sandbox-checkout-config';

export type StripeSandboxConfigStatus = 'disabled' | 'missing' | 'invalid' | 'ready';

export class StripeSandboxError extends Error {
  constructor(public readonly code: 'sandbox_required' | 'not_configured' | 'test_key_required' | 'invalid_app_url' | 'account_mismatch' | 'binding_conflict') {
    super(code);
    this.name = 'StripeSandboxError';
  }
}

// Never return credential values to pages or log them. The runtime alone uses them.
export function getStripeSandboxConfiguration() {
  const enabled = process.env.MORROW_STRIPE_SANDBOX === '1';
  const secret = process.env.STRIPE_SECRET_KEY?.trim() || '';
  const publishable = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() || '';
  let status: StripeSandboxConfigStatus = 'ready';
  if (!enabled) status = 'disabled';
  else if (!secret) status = 'missing';
  else if (!/^sk_test_[A-Za-z0-9]+$/.test(secret) || (publishable && !/^pk_test_[A-Za-z0-9]+$/.test(publishable))) status = 'invalid';
  return { status, enabled, webhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()) };
}

export function assertStripeSandboxConfiguration() {
  const { status } = getStripeSandboxConfiguration();
  if (status === 'disabled') throw new StripeSandboxError('sandbox_required');
  if (status === 'missing') throw new StripeSandboxError('not_configured');
  if (status !== 'ready') throw new StripeSandboxError('test_key_required');
}

export function getSandboxAppUrl() {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_APP_URL || 'http://127.0.0.1:3002');
    if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
      || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('invalid');
    }
    return url.origin;
  } catch {
    throw new StripeSandboxError('invalid_app_url');
  }
}

export function hasCommissionAccountResponsibilities(account: Stripe.Account) {
  return account.controller?.is_controller === true
    && account.controller.fees?.payer === 'account'
    && account.controller.losses?.payments === 'stripe'
    && account.controller.requirement_collection === 'stripe'
    && account.controller.stripe_dashboard?.type === 'full';
}

export function assertSandboxAccountOwnership(account: Stripe.Account, merchantId: string) {
  if (merchantId === SANDBOX_COMMISSION_PRODUCT.merchantId) {
    if (!isSandboxCheckoutEnabled() || account.country !== 'US' || account.default_currency !== 'usd'
      || !hasCommissionAccountResponsibilities(account) || account.metadata?.merchant_id !== merchantId
      || account.metadata?.morrow_environment !== 'sandbox' || account.metadata?.morrow_fixture !== SANDBOX_COMMISSION_FIXTURE) {
      throw new StripeSandboxError('account_mismatch');
    }
    return;
  }
  const customFixture = merchantId === SANDBOX_CHECKOUT_PRODUCT.merchantId;
  const expectedType = customFixture ? 'custom' : 'express';
  if (account.type !== expectedType || account.metadata?.merchant_id !== merchantId
    || account.metadata?.morrow_environment !== 'sandbox'
    || (customFixture && (!isSandboxCheckoutEnabled() || account.country !== 'US'
      || account.metadata?.morrow_fixture !== SANDBOX_CUSTOM_FIXTURE))) {
    throw new StripeSandboxError('account_mismatch');
  }
}

export function getStripeSandboxFailureCode(error: unknown, fallback: string) {
  if (error instanceof StripeSandboxError) return error.code;
  if (!error || typeof error !== 'object') return fallback;
  const candidate = error as { type?: unknown; message?: unknown; code?: unknown; statusCode?: unknown };
  if (candidate.type === 'StripeAuthenticationError' || candidate.statusCode === 401) return 'test_auth_failed';
  if (candidate.type === 'StripeConnectionError') return 'stripe_connection_failed';
  if (candidate.type === 'StripePermissionError') return 'test_permission_required';
  if (candidate.type === 'StripeInvalidRequestError' && typeof candidate.message === 'string') {
    if (/signed up for Connect|enable Connect|sign up for Connect|connect platform/i.test(candidate.message)) return 'connect_setup_required';
    if (/cross.border|different.*countr|country.*not.*support|cannot.*country|not.*available.*country/i.test(candidate.message)) return 'connect_country_not_supported';
    if (/business_profile|business profile|platform profile|platform.*onboarding/i.test(candidate.message)) return 'platform_profile_required';
  }
  return fallback;
}

// No raw Stripe error objects, request headers, URLs, keys or personal data in logs.
export function logStripeSandboxError(context: string, error: unknown) {
  const candidate = error && typeof error === 'object' ? error as { code?: unknown; type?: unknown; statusCode?: unknown } : {};
  const code = String(candidate.code || '');
  const safeCode = /^[a-z_]{1,60}$/.test(code) ? code : 'stripe_request_failed';
  const allowedTypes = ['StripeConnectionError', 'StripeAuthenticationError', 'StripeInvalidRequestError', 'StripePermissionError', 'StripeRateLimitError', 'StripeAPIError'];
  const type = allowedTypes.includes(String(candidate.type)) ? String(candidate.type) : 'unknown';
  const status = typeof candidate.statusCode === 'number' && candidate.statusCode >= 400 && candidate.statusCode <= 599 ? candidate.statusCode : 'unknown';
  console.warn(`[Morrow sandbox] ${context}: ${safeCode}; type=${type}; status=${status}`);
}

export function hasUnexpiredKyc(kyc: { approved: boolean; expiresAt: string | null }) {
  return kyc.approved && (!kyc.expiresAt || (Number.isFinite(Date.parse(kyc.expiresAt)) && Date.parse(kyc.expiresAt) > Date.now()));
}
