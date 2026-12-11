'use server';

import { redirect } from 'next/navigation';
import { requireMerchant } from '@/lib/auth';
import { getAppUrl, getStripe } from '@/lib/stripe';
import { SANDBOX_CHECKOUT_PLATFORM_ID } from '@/lib/stripe-sandbox-checkout-config';
import { merchantDirectEnabled } from '@/lib/merchant-direct-config';
import { getVerifiedOnboardingAccount, OnboardingError } from '@/lib/stripe-embedded-onboarding';
import { assertStripeSandboxConfiguration, getStripeSandboxFailureCode, logStripeSandboxError, StripeSandboxError } from '@/lib/stripe-sandbox';

export async function startStripeOnboardingAction() {
  const merchant = await requireMerchant();
  let onboardingUrl: string | null = null;
  let failure = 'account_create_failed';
  try {
    const baseUrl = getAppUrl();
    const account = await getVerifiedOnboardingAccount(merchant.merchantId, !merchantDirectEnabled());
    failure = 'onboarding_link_failed';
    const link = await getStripe().accountLinks.create({
      account: account.id,
      refresh_url: `${baseUrl}/merchant/settings/stripe?refresh=1`,
      return_url: `${baseUrl}/merchant/settings/stripe?return=1`,
      type: 'account_onboarding'
    });
    const url = new URL(link.url);
    if (url.origin !== 'https://connect.stripe.com' || url.username || url.password) throw new Error('invalid_onboarding_link');
    onboardingUrl = url.href;
  } catch (error) {
    failure = error instanceof OnboardingError ? error.code : getStripeSandboxFailureCode(error, failure);
    logStripeSandboxError('onboarding', error);
  }
  if (!onboardingUrl) redirect(`/merchant/settings/stripe?error=${failure}`);
  redirect(onboardingUrl);
}

export async function checkStripeSandboxConnectionAction() {
  await requireMerchant();
  let failure: string | null = null;
  try {
    assertStripeSandboxConfiguration();
    // Read-only authentication probe. Do not return platform identity or personal data.
    const platform = await getStripe().accounts.retrieve();
    if (platform.id !== SANDBOX_CHECKOUT_PLATFORM_ID) throw new StripeSandboxError('account_mismatch');
  } catch (error) {
    failure = getStripeSandboxFailureCode(error, 'account_sync_failed');
    logStripeSandboxError('connection_check', error);
  }
  redirect(failure ? `/merchant/settings/stripe?error=${failure}` : '/merchant/settings/stripe?connection=ok');
}

export async function refreshStripeSandboxAccountAction() {
  const merchant = await requireMerchant();
  let failure: string | null = null;
  try {
    await getVerifiedOnboardingAccount(merchant.merchantId, false);
  } catch (error) {
    logStripeSandboxError('refresh', error);
    failure = error instanceof OnboardingError ? error.code : getStripeSandboxFailureCode(error, 'account_sync_failed');
  }
  redirect(failure ? `/merchant/settings/stripe?error=${failure}` : '/merchant/settings/stripe?synced=1');
}
