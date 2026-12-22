const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
if (process.cwd() !== root) throw new Error('Run from fewori-app');
if (!process.stdout.isTTY) {
  console.error('Run sandbox:listen yourself in a local Terminal. The webhook signing secret must not appear in assistant logs.');
  process.exit(1);
}
process.env.FEWORI_STRIPE_SANDBOX = '1';
process.env.FEWORI_STRIPE_SANDBOX_CHECKOUT = '1';
require('@next/env').loadEnvConfig(root, true, { info() {}, error() {} });
require('./load-local-typescript.cjs')();
const { getStripe } = require('../lib/stripe.ts');
const { SANDBOX_CHECKOUT_PLATFORM_ID } = require('../lib/stripe-sandbox-checkout-config.ts');

(async () => {
  const account = await getStripe().accounts.retrieve();
  if (account.id !== SANDBOX_CHECKOUT_PLATFORM_ID) throw new Error('wrong_sandbox');
  console.log('Forwarding only sandbox account and Checkout events to Fewori on port 3002.');
  console.log('Keep this Terminal open. Copy the whsec_ value yourself to STRIPE_WEBHOOK_SECRET in .env.local, then restart sandbox:dev.');
  const child = spawn('stripe', [
    'listen', '--skip-update',
    '--events', 'account.updated,capability.updated,checkout.session.completed,checkout.session.expired,checkout.session.async_payment_succeeded,charge.updated,charge.refunded,refund.created,refund.updated,charge.dispute.created,charge.dispute.closed,transfer.reversed',
    '--forward-to', 'http://127.0.0.1:3002/api/stripe/webhook',
    '--forward-connect-to', 'http://127.0.0.1:3002/api/stripe/webhook'
  ], {
    cwd: root, stdio: 'inherit',
    env: { ...process.env, STRIPE_API_KEY: process.env.STRIPE_SECRET_KEY.trim() }
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
  child.once('exit', code => { process.exitCode = code || 0; });
  child.once('error', () => { console.error('Stripe CLI could not start.'); process.exitCode = 1; });
})().catch(() => { console.error('Sandbox listener unavailable: verify test configuration and the target sandbox. No keys were printed.'); process.exitCode = 1; });
