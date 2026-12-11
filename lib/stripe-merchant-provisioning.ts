import { getDatabase, queryOne, writeDatabase } from './db';
import { approveKyc } from './kyc';
import { merchantDirectEnabled } from './merchant-direct-config';
import { getVerifiedOnboardingAccount, OnboardingError } from './stripe-embedded-onboarding';
import { getStripeSandboxFailureCode, logStripeSandboxError } from './stripe-sandbox';

export async function getMerchantProvisioning(merchantId: string) {
  if (!merchantDirectEnabled()) return null;
  return queryOne(await getDatabase(), 'SELECT status,failure_code,updated_at FROM sandbox_merchant_provisioning WHERE merchant_id=?', [merchantId]) ?? null;
}

export async function provisionApprovedSandboxMerchant(caseId: string) {
  if (!merchantDirectEnabled()) return 'disabled' as const;
  const db = await getDatabase();
  const row = queryOne(db, `SELECT k.merchant_id FROM merchant_kyc_cases k JOIN merchants m ON m.id=k.merchant_id
    WHERE k.id=? AND k.status='approved' AND m.status='active'`, [caseId]);
  if (!row) return 'ineligible' as const;
  const merchantId = String(row.merchant_id);
  const save = (status: 'failed' | 'bound', code: string | null) => writeDatabase(db,
    `INSERT INTO sandbox_merchant_provisioning (merchant_id,case_id,status,failure_code,updated_at) VALUES (?,?,?,?,?)
    ON CONFLICT(merchant_id) DO UPDATE SET case_id=excluded.case_id,status=excluded.status,failure_code=excluded.failure_code,updated_at=excluded.updated_at
    WHERE sandbox_merchant_provisioning.status<>'bound' OR excluded.status='bound'`,
    [merchantId, caseId, status, code, new Date().toISOString()]);
  try {
    // The provisioning library reuses bindings and the original request key, and refuses stale/changed requests.
    await getVerifiedOnboardingAccount(merchantId, true);
    save('bound', null);
    return 'bound' as const;
  } catch (error) {
    logStripeSandboxError('auto_provision', error);
    save('failed', error instanceof OnboardingError ? error.code : getStripeSandboxFailureCode(error, 'account_create_failed'));
    return 'failed' as const;
  }
}

export async function approveKycAndProvision(caseId: string, adminId: string, reason?: string, note?: string) {
  const result = await approveKyc(caseId, adminId, reason, note);
  if (!result.ok || !merchantDirectEnabled()) return result;
  // The audit decision and the pending record have already been committed. A Stripe failure never reverses approval.
  try { await provisionApprovedSandboxMerchant(caseId); } catch (error) { logStripeSandboxError('provision_record', error); }
  return result;
}
