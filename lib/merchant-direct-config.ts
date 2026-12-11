// Non-secret routing; previous platform orders keep their original payment model.
export const MERCHANT_DIRECT_FLOW = 'morrow_merchant_direct_usd_v1';
export const merchantDirectEnabled = () => process.env.MORROW_STRIPE_SANDBOX === '1'
  && process.env.MORROW_SANDBOX_PAYMENT_FLOW === 'merchant_direct';
