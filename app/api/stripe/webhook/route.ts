import { NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';
import { applyVerifiedSandboxCheckoutEvent } from '@/lib/stripe-sandbox-checkout';
import { getSandboxMerchantForAccount, isSandboxWebhookProcessed, syncMerchantStripeAccount } from '@/lib/stripe-connect';
import { getStripeSandboxConfiguration, logStripeSandboxError, StripeSandboxError } from '@/lib/stripe-sandbox';
import type Stripe from 'stripe';
import { applyPlatformEvent } from '@/lib/platform-payments';
import { applyMerchantDirectEvent, DirectPaymentError } from '@/lib/merchant-direct-payments';
import { applyMerchantDirectRefundEvent, AfterSaleError } from '@/lib/merchant-direct-after-sales';
import { MERCHANT_DIRECT_FLOW } from '@/lib/merchant-direct-config';

export async function POST(request: Request) {
  const config = getStripeSandboxConfiguration();
  if (config.status !== 'ready' || !config.webhookConfigured) return new NextResponse('Sandbox webhook not configured', { status: 503 });
  const signature = request.headers.get('stripe-signature');
  if (!signature) return new NextResponse('Missing signature', { status: 400 });
  const stripe = getStripe();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await request.text(), signature, process.env.STRIPE_WEBHOOK_SECRET!.trim());
  } catch {
    return new NextResponse('Invalid signature', { status: 400 });
  }
  if (event.livemode !== false) return new NextResponse('Live events are not allowed', { status: 400 });
  if (['checkout.session.completed','checkout.session.expired'].includes(event.type)
    && (event.data.object as Stripe.Checkout.Session).metadata?.fewori_flow === MERCHANT_DIRECT_FLOW) {
    try {
      const result = await applyMerchantDirectEvent(event);
      return NextResponse.json({ received: true, [result]: true });
    } catch (error) {
      logStripeSandboxError('merchant_direct_webhook', error);
      return new NextResponse('Merchant payment verification failed', { status: error instanceof DirectPaymentError ? 409 : 500 });
    }
  }
  if (event.account && ['charge.refunded', 'refund.updated', 'charge.updated'].includes(event.type)) {
    try {
      const result = await applyMerchantDirectRefundEvent(event);
      if (result !== 'ignored') return NextResponse.json({ received: true, [result]: true });
    } catch (error) {
      logStripeSandboxError('merchant_direct_refund_webhook', error);
      return new NextResponse('Merchant refund verification failed', {
        status: error instanceof AfterSaleError || error instanceof DirectPaymentError ? 409 : 500
      });
    }
  }
  if (!event.account && ['checkout.session.completed','checkout.session.expired','checkout.session.async_payment_succeeded','charge.refunded','charge.dispute.created','charge.dispute.closed','charge.updated','refund.created','refund.updated','transfer.reversed'].includes(event.type)) {
    try {
      const result = await applyPlatformEvent(event);
      return NextResponse.json({ received: true, [result]: true });
    } catch (error) {
      logStripeSandboxError('platform_webhook', error);
      return new NextResponse('Platform payment verification failed', { status: 500 });
    }
  }
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.expired') {
    try {
      const result = await applyVerifiedSandboxCheckoutEvent(event);
      if (result === 'mismatch') return new NextResponse('Checkout binding mismatch', { status: 400 });
      return NextResponse.json({ received: true, [result]: true });
    } catch (error) {
      logStripeSandboxError('sandbox_checkout_webhook', error);
      return new NextResponse('Checkout verification failed', { status: 500 });
    }
  }
  if (event.type !== 'account.updated' && event.type !== 'capability.updated') {
    return NextResponse.json({ received: true, ignored: true });
  }
  // Account events can carry the account ID in data.object even without event.account.
  const object = event.data.object as { id?: string; account?: string };
  const accountId = event.type === 'account.updated' ? object.id : object.account;
  if (!accountId || (event.account && event.account !== accountId)) return new NextResponse('Account mismatch', { status: 400 });
  try {
    const merchantId = await getSandboxMerchantForAccount(accountId);
    if (!merchantId) return NextResponse.json({ received: true, ignored: true });
    if (await isSandboxWebhookProcessed(event.id)) return NextResponse.json({ received: true, duplicate: true });
    const account = await stripe.accounts.retrieve(accountId);
    await syncMerchantStripeAccount(account, merchantId, event.id);
    return NextResponse.json({ received: true });
  } catch (error) {
    logStripeSandboxError('webhook', error);
    return new NextResponse(error instanceof StripeSandboxError ? 'Account mismatch' : 'Webhook handling failed', { status: error instanceof StripeSandboxError ? 400 : 500 });
  }
}
