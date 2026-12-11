// Non-production fixture. Never derive this USD price from the CNY catalog.
export const SANDBOX_CHECKOUT_PATH = '/sandbox/checkout';
export const SANDBOX_CHECKOUT_ORIGIN = 'http://127.0.0.1:3002';
// Account ID is not a credential. Pin this test harness to the verified onboarding sandbox.
export const SANDBOX_CHECKOUT_PLATFORM_ID = 'acct_1UgO5KBfFKJbY6MD';
export const SANDBOX_CHECKOUT_FLOW = 'morrow_usd10_v1';
export const SANDBOX_CHECKOUT_LEGACY_PRODUCT = {
  id: 'stripe_sandbox_usd10',
  merchantId: 'mer_stripe_sandbox',
  title: 'Morrow 沙箱测试商品（原 Express）',
  amountCents: 1000,
  currency: 'usd',
  stock: 10
} as const;
// Independent fixture: never rebind the original Express merchant or its orders.
export const SANDBOX_CUSTOM_FIXTURE = 'morrow_custom_usd10_v1';
export const SANDBOX_CHECKOUT_PRODUCT = {
  id: 'stripe_sandbox_custom_usd10',
  merchantId: 'mer_stripe_sandbox_custom',
  title: 'Morrow 沙箱测试商品（Custom）',
  amountCents: 1000,
  currency: 'usd',
  stock: 10
} as const;
export const SANDBOX_COMMISSION_PATH = `${SANDBOX_CHECKOUT_PATH}/commission`;
export const SANDBOX_COMMISSION_FIXTURE = 'morrow_standard_commission_v1';
export const SANDBOX_COMMISSION_FLOW = 'morrow_usd10_commission_v1';
export const SANDBOX_COMMISSION_RATE_BPS = 200;
export const SANDBOX_COMMISSION_POLICY = 'merchant_stripe_fee_morrow_2pct_v1';
export const SANDBOX_COMMISSION_PRODUCT = {
  id: 'stripe_sandbox_commission_usd10',
  merchantId: 'mer_stripe_sandbox_commission',
  title: 'Morrow 2% 服务费测试商品',
  amountCents: 1000,
  currency: 'usd',
  stock: 1
} as const;
export type SandboxCheckoutProduct = typeof SANDBOX_CHECKOUT_PRODUCT | typeof SANDBOX_CHECKOUT_LEGACY_PRODUCT | typeof SANDBOX_COMMISSION_PRODUCT;
export function resolveSandboxCheckoutProduct(productId: string, merchantId: string): SandboxCheckoutProduct | null {
  return [SANDBOX_CHECKOUT_PRODUCT, SANDBOX_CHECKOUT_LEGACY_PRODUCT, SANDBOX_COMMISSION_PRODUCT]
    .find(product => product.id === productId && product.merchantId === merchantId) ?? null;
}

export function isSandboxCheckoutEnabled() {
  return process.env.MORROW_STRIPE_SANDBOX === '1'
    && process.env.MORROW_STRIPE_SANDBOX_CHECKOUT === '1';
}
