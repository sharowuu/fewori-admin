import Link from 'next/link';
import { Notice, EmptyState, PageHeader } from '@/components/fewori-ui';
import { PlatformFinancePanel } from '@/app/platform-finance-panel';
import { requireAdmin } from '@/lib/admin-auth';
import { platformPaymentsEnabled } from '@/lib/platform-payments';

export const dynamic = 'force-dynamic';

export default async function Settlements({
  searchParams
}: {
  searchParams?: { error?: string; updated?: string };
}) {
  await requireAdmin();
  const enabled = platformPaymentsEnabled();

  return (
    <>
      <div className="mui-breadcrumbs" style={{ marginBottom: 12 }}>
        <Link href="/ops/finance">财务对账</Link>
        <span>/</span>
        <span>商家结算</span>
      </div>
      <PageHeader title="商家结算" />
      <details className="mui-collapse">
        <summary>结算规则</summary>
        <div className="mui-collapse__body">
          <p>仅 USD 沙箱。确认收货后20个自然日、实际费用匹配、无风险冻结且平台资金可用，才可手动结算到子账户；不发起银行 Payout。</p>
        </div>
      </details>
      {searchParams?.error ? <Notice tone="error" role="alert">{searchParams.error}</Notice> : null}
      {searchParams?.updated ? (
        <Notice tone="success" role="status">处理已完成，请以订单和转账核验结果为准。</Notice>
      ) : null}
      {enabled ? (
        <PlatformFinancePanel admin queue />
      ) : (
        <EmptyState
          title="平台代收已暂停，当前没有结算队列"
          description="当前未启用平台代收模式。开启沙箱平台支付后，符合条件的商家结算会出现在这里。"
        />
      )}
    </>
  );
}
