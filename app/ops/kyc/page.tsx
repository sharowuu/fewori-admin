import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-auth';
import {
  getKycQueueCounts,
  KYC_STATUS_LABELS,
  listAdminKycCases,
  type KycStatus
} from '@/lib/kyc';

export const dynamic = 'force-dynamic';

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

const filters = [
  { value: 'all', label: '全部' },
  { value: 'pending_review', label: '待审核' },
  { value: 'in_review', label: '审核中' },
  { value: 'info_required', label: '需补充资料' },
  { value: 'approved', label: '已通过' },
  { value: 'rejected', label: '未通过' },
  { value: 'suspended', label: '已暂停' },
  { value: 'expired', label: '已过期' }
] as const;

type FilterValue = (typeof filters)[number]['value'];

const entityTypeLabels: Record<string, string> = {
  llc: '有限责任公司（LLC）',
  corporation: '股份有限公司',
  sole_proprietorship: '个人独资企业',
  other: '其他企业类型'
};

function safeDecode(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default async function OpsKycPage({
  searchParams
}: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  await requireAdmin();
  const q = typeof searchParams?.q === 'string' ? searchParams.q : '';
  const requestedStatus = typeof searchParams?.status === 'string' ? searchParams.status : 'all';
  const status = filters.find(filter => filter.value === requestedStatus)?.value ?? 'all';
  const [cases, counts] = await Promise.all([
    listAdminKycCases({ status, q }),
    getKycQueueCounts()
  ]);
  const error = typeof searchParams?.error === 'string' ? safeDecode(searchParams.error) : '';

  const buildHref = (nextStatus: FilterValue) => {
    const params = new URLSearchParams();
    if (nextStatus !== 'all') params.set('status', nextStatus);
    if (q) params.set('q', q);
    const query = params.toString();
    return query ? `/ops/kyc?${query}` : '/ops/kyc';
  };

  return (
    <main className="ops-page">
      <header className="ops-header">
        <div>
          <p className="eyebrow">Payment verification</p>
          <h1>支付资质审核</h1>
          <p>审核商家的经营档案和企业资质。这一步不代表 Stripe 收款已开通，Stripe 验证进度可在详情中查看。</p>
        </div>
        <Link className="quiet-button back-navigation-button" href="/ops">返回概览</Link>
      </header>

      {error ? <div className="notice-banner error"><span>!</span><p>{error}</p></div> : null}

      <section className="ops-stats moderation-stats" aria-label="支付资质审核统计">
        <Link href="/ops/kyc?status=pending_review"><span>待审核</span><strong>{counts.pendingReview}</strong><small>等待开始人工核验</small></Link>
        <Link href="/ops/kyc?status=in_review"><span>审核中</span><strong>{counts.inReview}</strong><small>正在核验资料</small></Link>
        <Link href="/ops/kyc?status=info_required"><span>需补充资料</span><strong>{counts.infoRequired}</strong><small>等待商家重新提交</small></Link>
        <Link href="/ops/kyc?status=suspended"><span>已暂停</span><strong>{counts.suspended}</strong><small>需要持续跟进</small></Link>
      </section>

      <section className="ops-card moderation-card">
        <div className="moderation-toolbar">
          <nav className="moderation-tabs" aria-label="支付资质状态筛选">
            {filters.map(filter => (
              <Link className={filter.value === status ? 'active' : ''} href={buildHref(filter.value)} key={filter.value}>
                {filter.label}
              </Link>
            ))}
          </nav>
          <form className="moderation-filter-form" action="/ops/kyc">
            {status !== 'all' ? <input type="hidden" name="status" value={status} /> : null}
            <label className="moderation-search">
              <span>搜索</span>
              <input name="q" type="search" defaultValue={q} placeholder="商家、邮箱、法定名称或审核记录 ID" />
            </label>
            <button type="submit">筛选</button>
          </form>
        </div>

        <div className="kyc-review-table-head" aria-hidden="true">
          <span>商家</span>
          <span>法定主体</span>
          <span>审核状态</span>
          <span>版本</span>
          <span>提交 / 更新时间</span>
          <span>商家账号</span>
          <span />
        </div>

        <div className="kyc-review-table">
          {cases.map(kycCase => {
            const timestamp = kycCase.submittedAt || kycCase.updatedAt;
            return (
              <Link className="kyc-review-row" href={`/ops/kyc/${encodeURIComponent(kycCase.id)}`} key={kycCase.id}>
                <div className="kyc-review-merchant">
                  <span className="kyc-merchant-avatar" aria-hidden="true">{kycCase.merchantName.slice(0, 1).toUpperCase()}</span>
                  <div>
                    <strong>{kycCase.merchantName}</strong>
                    <small>{kycCase.merchantEmail || '未填写商家邮箱'}</small>
                  </div>
                </div>
                <div className="kyc-review-entity">
                  <strong>{kycCase.legalName || '企业资料尚未填写'}</strong>
                  <small>{entityTypeLabels[kycCase.entityType] || kycCase.entityType || '企业类型待补充'}</small>
                </div>
                <span className={`kyc-status-pill ${kycCase.status}`}><i />{KYC_STATUS_LABELS[kycCase.status as KycStatus]}</span>
                <span className="kyc-review-version">v{kycCase.version}</span>
                <time dateTime={timestamp}>{dateFormatter.format(new Date(timestamp))}</time>
                <span className={`ops-status ${kycCase.merchantStatus}`}><i />{kycCase.merchantStatus === 'active' ? '正常' : '已暂停'}</span>
                <span className="ops-chevron">→</span>
              </Link>
            );
          })}
          {cases.length === 0 ? (
            <div className="ops-empty">没有符合当前条件的支付资质审核记录。商家打开“支付资质”页面后会自动创建草稿记录。</div>
          ) : null}
        </div>
      </section>
    </main>
  );
}
