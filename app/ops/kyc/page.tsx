import Link from 'next/link';
import { Notice, EmptyState, MetricCard, PageHeader, StatusBadge, DataTableRow } from '@/components/morrow-ui';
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

  const tabCounts: Record<FilterValue, number> = {
    all: counts.total,
    pending_review: counts.pendingReview,
    in_review: counts.inReview,
    info_required: counts.infoRequired,
    approved: counts.approved,
    rejected: counts.rejected,
    suspended: counts.suspended,
    expired: counts.expired
  };

  const buildHref = (nextStatus: FilterValue) => {
    const params = new URLSearchParams();
    if (nextStatus !== 'all') params.set('status', nextStatus);
    if (q) params.set('q', q);
    const query = params.toString();
    return query ? `/ops/kyc?${query}` : '/ops/kyc';
  };

  return (
    <>
      <PageHeader title="支付资质审核" />
      {error ? <Notice tone="error"><p>{error}</p></Notice> : null}

      <section className="mui-metrics" aria-label="支付资质队列">
        <MetricCard title="待审核" value={counts.pendingReview} />
        <MetricCard title="审核中" value={counts.inReview} />
        <MetricCard title="需补充" value={counts.infoRequired} />
        <MetricCard title="当前结果" value={cases.length} />
      </section>

      <section className="mui-panel mui-panel--tabs">
        <div className="mui-panel__head">
          <div className="mui-tabs mui-tabs-scroll" role="tablist">
            {filters.map(filter => {
              const href = filter.value === 'all'
                ? (q ? `/ops/kyc?q=${encodeURIComponent(q)}` : '/ops/kyc')
                : `/ops/kyc?status=${filter.value}${q ? `&q=${encodeURIComponent(q)}` : ''}`;
              return (
                <Link
                  key={filter.value}
                  className={['mui-tabs__tab', filter.value === status ? 'mui-tabs__tab--active' : null].filter(Boolean).join(' ')}
                  href={href}
                  role="tab"
                  aria-selected={filter.value === status}
                >
                  {filter.label}
                  <span className="mui-tabs__count">{tabCounts[filter.value]}</span>
                </Link>
              );
            })}
          </div>
        </div>
        <div className="mui-panel__body">
          <form action="/ops/kyc" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            {status !== 'all' ? <input type="hidden" name="status" value={status} /> : null}
            <input className="mui-input" name="q" type="search" defaultValue={q} placeholder="商家名称或邮箱" style={{ flex: 1 }} />
            <button type="submit" className="mui-btn mui-btn--secondary">筛选</button>
          </form>
        </div>
        {cases.length === 0 ? (
          <EmptyState title="没有符合条件的支付资质申请。" />
        ) : (
          <div className="mui-data-table-wrap">
            <table className="mui-data-table">
              <thead>
                <tr>
                  <th>商家</th>
                  <th>状态</th>
                  <th>企业类型</th>
                  <th>更新时间</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {cases.map(item => (
                  <DataTableRow key={item.id} href={`/ops/kyc/${encodeURIComponent(item.id)}`}>
                    <td>
                      <p className="mui-identity__title">{item.merchantName}</p>
                      <p className="mui-identity__sub">{item.merchantEmail}</p>
                    </td>
                    <td>
                      <StatusBadge tone={
                        item.status === 'approved' ? 'success'
                          : item.status === 'rejected' || item.status === 'suspended' ? 'error'
                            : item.status === 'pending_review' || item.status === 'in_review' || item.status === 'info_required' ? 'warning'
                              : 'neutral'
                      }>
                        {KYC_STATUS_LABELS[item.status]}
                      </StatusBadge>
                    </td>
                    <td className="mui-tiny">{entityTypeLabels[item.entityType] || item.entityType || '—'}</td>
                    <td className="mui-tiny">{dateFormatter.format(new Date(item.updatedAt))}</td>
                    <td>
                      <Link className="mui-link" href={`/ops/kyc/${encodeURIComponent(item.id)}`}>详情</Link>
                    </td>
                  </DataTableRow>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
