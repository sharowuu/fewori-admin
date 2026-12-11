import Link from 'next/link';
import { adminLogoutAction } from '@/app/actions/admin-auth';
import { getCurrentAdmin } from '@/lib/admin-auth';
import { getPendingWithdrawalCount } from '@/lib/finance';
import { getKycQueueCounts } from '@/lib/kyc';
import { getModerationCounts } from '@/lib/product-moderation';
import { OpsNav } from './ops-nav';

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
    <div className="ops-shell">
      <aside className="ops-sidebar">
        <Link className="ops-brand" href="/ops"><span className="brand-mark">m</span><span>morrow <b>ops</b></span></Link>
        <OpsNav
          pendingCount={moderation.pending}
          kycPendingCount={kyc.pendingReview}
          withdrawalPendingCount={withdrawalPendingCount}
        />
        <div className="ops-account"><span>{admin.name}</span><small>{admin.email}</small><form action={adminLogoutAction}><button type="submit">退出</button></form></div>
      </aside>
      <div className="ops-main">{children}</div>
    </div>
  );
}
