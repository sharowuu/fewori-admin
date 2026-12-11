'use server';

import { redirect } from 'next/navigation';
import { CheckoutError, createSandboxCheckoutOrder, inspectSandboxPaymentReadiness, startSandboxHostedCheckout } from '@/lib/stripe-sandbox-checkout';
import { SANDBOX_CHECKOUT_PATH, SANDBOX_COMMISSION_PATH, SANDBOX_COMMISSION_PRODUCT } from '@/lib/stripe-sandbox-checkout-config';
import { getStripeSandboxConfiguration, logStripeSandboxError } from '@/lib/stripe-sandbox';

function safeFailure(context: string, error: unknown) {
  if (error instanceof CheckoutError) return error.code;
  logStripeSandboxError(context, error);
  return 'stripe_unavailable';
}

export async function createSandboxOrderAction(formData: FormData) {
  let location: string;
  try {
    const value = formData.get('submissionId');
    if (typeof value !== 'string') throw new CheckoutError('unavailable');
    const token = await createSandboxCheckoutOrder(value);
    location = `${SANDBOX_CHECKOUT_PATH}/${token}`;
  } catch (error) {
    location = `${SANDBOX_CHECKOUT_PATH}?error=${safeFailure('sandbox_order_create', error)}`;
  }
  redirect(location);
}

export async function createSandboxCommissionOrderAction(formData: FormData) {
  let location: string;
  try {
    const submission = formData.get('submissionId');
    if (typeof submission !== 'string') throw new CheckoutError('unavailable');
    if (!getStripeSandboxConfiguration().webhookConfigured) throw new CheckoutError('webhook_missing');
    const readiness = await inspectSandboxPaymentReadiness(SANDBOX_COMMISSION_PRODUCT);
    if (!readiness.ready) throw new CheckoutError('account_not_ready');
    const token = await createSandboxCheckoutOrder(submission, SANDBOX_COMMISSION_PRODUCT);
    location = `${SANDBOX_CHECKOUT_PATH}/${token}`;
  } catch (error) {
    location = `${SANDBOX_COMMISSION_PATH}?error=${safeFailure('sandbox_commission_order_create', error)}`;
  }
  redirect(location);
}

export async function startSandboxPaymentAction(token: string) {
  if (!/^[a-f0-9]{32}$/.test(token)) redirect(SANDBOX_CHECKOUT_PATH);
  const fallback = `${SANDBOX_CHECKOUT_PATH}/${token}`;
  let location: string;
  try {
    const hosted = await startSandboxHostedCheckout(token);
    location = hosted ?? `${fallback}?checkout=returned`;
  } catch (error) {
    location = `${fallback}?error=${safeFailure('sandbox_checkout_open', error)}`;
  }
  redirect(location);
}
