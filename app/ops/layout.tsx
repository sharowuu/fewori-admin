import { getCurrentAdmin } from '@/lib/admin-auth';
import { getPendingWithdrawalCount } from '@/lib/finance';
import { getKycQueueCounts } from '@/lib/kyc';
import { getModerationCounts } from '@/lib/product-moderation';
import { OpsShell } from './ops-shell';

export const dynamic = 'force-dynamic';

export default async function OpsLayout({ children }: { children: React.ReactNode }) {
  const admin = await getCurrentAdmin();

  // Authentication pages must render without the protected ops chrome.
  if (!admin) return <>{children}</>;

  const [moderation, kyc, withdrawalPendingCount] = await Promise.all([
    getModerationCounts(),
    getKycQueueCounts(),
    getPendingWithdrawalCount()
  ]);

  return (
    <OpsShell
      adminName={admin.name}
      adminEmail={admin.email}
      pendingCount={moderation.pending}
      kycPendingCount={kyc.pendingReview}
      withdrawalPendingCount={withdrawalPendingCount}
    >
      {children}
    </OpsShell>
  );
}
