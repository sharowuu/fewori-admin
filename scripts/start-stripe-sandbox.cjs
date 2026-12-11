const path = require('node:path');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
if (process.cwd() !== root) throw new Error('Run this command from morrow-app');

// Next.js loads .env.local itself. This launcher does not open or print that file.
// Non-secret overrides keep the sandbox away from the original DB and port 3001.
const child = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'dev', '-H', '127.0.0.1', '-p', '3002'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    MORROW_STRIPE_SANDBOX: '1',
    MORROW_STRIPE_SANDBOX_CHECKOUT: '1',
    MORROW_SANDBOX_PAYMENT_FLOW: process.env.MORROW_SANDBOX_PAYMENT_FLOW === 'platform' ? 'platform' : 'merchant_direct',
    MORROW_DB_PATH: path.join(root, 'data/stripe-sandbox.db'),
    MORROW_UPLOAD_DIR: path.join(root, 'data/stripe-sandbox-uploads'),
    MORROW_KYC_UPLOAD_DIR: path.join(root, 'data/stripe-sandbox-kyc'),
    MORROW_SECURE_COOKIE: '0',
    NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3002'
  }
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.once('exit', code => { process.exitCode = code || 0; });
child.once('error', () => { console.error('Sandbox server could not start.'); process.exitCode = 1; });
