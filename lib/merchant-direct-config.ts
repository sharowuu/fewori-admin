// Non-secret routing; previous platform orders keep their original payment model.
export const MERCHANT_DIRECT_FLOW = 'fewori_merchant_direct_usd_v1';
export const merchantDirectEnabled = () => process.env.FEWORI_STRIPE_SANDBOX === '1'
  && process.env.FEWORI_SANDBOX_PAYMENT_FLOW === 'merchant_direct';
