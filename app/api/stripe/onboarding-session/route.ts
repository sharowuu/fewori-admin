import { NextResponse } from 'next/server';
import { getCurrentMerchant } from '@/lib/auth';
import { getAppUrl } from '@/lib/stripe';
import { createEmbeddedSandboxSession, OnboardingError } from '@/lib/stripe-embedded-onboarding';
import { getStripeSandboxFailureCode, logStripeSandboxError } from '@/lib/stripe-sandbox';

const noCache = { 'Cache-Control': 'private, no-store' };
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const allowedOrigin = getAppUrl();
    // Next can normalize Request.url to localhost; verify the actual HTTP Host and Origin instead.
    if (request.headers.get('host') !== new URL(allowedOrigin).host || request.headers.get('origin') !== allowedOrigin) {
      return NextResponse.json({ error: 'origin_not_allowed' }, { status: 403, headers: noCache });
    }
    const merchant = await getCurrentMerchant();
    if (!merchant || merchant.merchantStatus !== 'active') {
      return NextResponse.json({ error: 'merchant_required' }, { status: 403, headers: noCache });
    }
    // Never deserialize a client-supplied account ID; the merchant session is authoritative.
    return NextResponse.json(await createEmbeddedSandboxSession(merchant.merchantId), { headers: noCache });
  } catch (error) {
    const code = error instanceof OnboardingError ? error.code : getStripeSandboxFailureCode(error, 'onboarding_session_failed');
    logStripeSandboxError('embedded_onboarding_session', error);
    return NextResponse.json({ error: code }, { status: code === 'kyc_required' ? 403 : 409, headers: noCache });
  }
}
