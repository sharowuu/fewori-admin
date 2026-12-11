import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-auth';
import { PlatformFinancePanel } from '@/app/platform-finance-panel';
export const dynamic='force-dynamic';
export default async function Settlements({searchParams}:{searchParams?:{error?:string;updated?:string}}) {
  await requireAdmin();
  return <main className="ops-page"><header className="ops-header"><div><Link className="back-link" href="/ops/finance">← 返回财务对账</Link><p className="eyebrow">Merchant settlements</p><h1>商家结算</h1><p>仅 USD 沙箱。确认收货后20个自然日、实际费用匹配、无风险冻结且平台资金可用，才可手动结算到子账户；不发起银行 Payout。</p></div></header>{searchParams?.error?<div className="notice-banner error" role="alert">{searchParams.error}</div>:null}{searchParams?.updated?<div className="notice-banner" role="status">处理已完成，请以订单和转账核验结果为准。</div>:null}<PlatformFinancePanel admin queue/></main>;
}
