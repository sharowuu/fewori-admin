import type { CheckoutIssue } from '@/lib/stripe-sandbox-checkout';

const messages: Record<CheckoutIssue, string> = {
  unavailable: '此入口仅在本机 Stripe 沙箱中可用。',
  webhook_missing: '尚未配置付款回调的签名密钥。付款暂不可开始。',
  account_unavailable: '当前测试商家没有可用的 Stripe 沙箱绑定，或密钥已切换环境。',
  account_not_ready: 'Stripe 尚未启用该测试商家的卡支付能力。请先处理测试入驻。',
  commission_terms_mismatch: '账户未通过抽佣责任校验。仅允许商家承担 Stripe 处理费、Stripe 承担无法追回的关联账户负余额。',
  sold_out: '测试库存暂不可用，请勿重复下单。',
  expired: '此付款链接已失效或临近过期。请等待状态确认，不要在旧链接继续付款。',
  session_pending: 'Stripe 结账链接暂不可用，请稍后在本订单重试。',
  stripe_unavailable: '暂时无法打开 Stripe 测试收银台。请稍后在本订单重试。'
};

export function checkoutErrorMessage(code: string | string[] | undefined) {
  if (typeof code !== 'string') return null;
  return Object.prototype.hasOwnProperty.call(messages, code) ? messages[code as CheckoutIssue] : null;
}
