import Stripe from 'stripe';
import { assertStripeSandboxConfiguration, getSandboxAppUrl, getStripeSandboxConfiguration } from './stripe-sandbox';

let stripeClient: Stripe | null = null;

export function isStripeConfigured() {
  return getStripeSandboxConfiguration().status === 'ready';
}

export function getStripe() {
  assertStripeSandboxConfiguration();
  if (!stripeClient) {
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY!.trim(), {
      maxNetworkRetries: 1,
      timeout: 15_000,
      appInfo: {
        name: 'Morrow',
        version: '0.1.0'
      }
    });
  }
  return stripeClient;
}

export function getAppUrl() {
  return getSandboxAppUrl();
}

export function getPlatformFeePercent() {
  const value = Number(process.env.STRIPE_PLATFORM_FEE_PERCENT || 5);
  return Number.isFinite(value) && value >= 0 && value <= 100 ? value : 5;
}

export function getConnectCountry() {
  return (process.env.STRIPE_CONNECT_COUNTRY || 'US').toUpperCase();
}
