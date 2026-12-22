import type Stripe from 'stripe';
import { SANDBOX_CHECKOUT_PRODUCT, SANDBOX_CUSTOM_FIXTURE } from './stripe-sandbox-checkout-config';

// Official sandbox trigger values only. Never use this fixture in a live account.
// Sources: https://docs.stripe.com/connect/testing?accounts-namespace=v1
//          https://docs.stripe.com/api/accounts/create
export function buildCustomSandboxAccount(acceptedAt: number): Stripe.AccountCreateParams {
  if (!Number.isSafeInteger(acceptedAt) || acceptedAt <= 0) throw new Error('invalid_fixture_time');
  return {
    type: 'custom', country: 'US', default_currency: 'usd', business_type: 'individual',
    email: 'sandbox-custom@example.com',
    capabilities: { card_payments: { requested: true }, transfers: { requested: true } },
    metadata: {
      merchant_id: SANDBOX_CHECKOUT_PRODUCT.merchantId,
      fewori_environment: 'sandbox', fewori_fixture: SANDBOX_CUSTOM_FIXTURE,
      fictitious_data: 'true', consent_simulation: 'test_only'
    },
    business_profile: {
      name: 'Fewori Sandbox Fixture', mcc: '5399',
      url: 'https://accessible.stripe.com',
      product_description: 'Fictitious retail merchandise for a local ten dollar sandbox payment only.',
      support_email: 'sandbox-custom@example.com', support_phone: '0000000000'
    },
    individual: {
      first_name: 'Jenny', last_name: 'Rosen', email: 'sandbox-custom@example.com', phone: '0000000000',
      dob: { day: 1, month: 1, year: 1902 }, id_number: '222222222',
      address: { line1: 'address_full_match', city: 'San Francisco', state: 'CA', postal_code: '94103', country: 'US' }
    },
    // Explicitly authorized fictitious test acceptance, not a real person's consent or signature.
    tos_acceptance: { date: acceptedAt, ip: '10.0.0.1', user_agent: 'Fewori fictitious sandbox fixture - not real consent' },
    external_account: {
      object: 'bank_account', country: 'US', currency: 'usd',
      routing_number: '110000000', account_number: '000123456789', account_holder_name: 'Jenny Rosen', account_holder_type: 'individual'
    },
    settings: { payouts: { schedule: { interval: 'manual' } }, payments: { statement_descriptor: 'FEWORI SANDBOX' } }
  };
}
