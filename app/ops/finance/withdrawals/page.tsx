import Link from 'next/link';
import { Notice, EmptyState, MetricCard, PageHeader, StatusBadge, DataTableRow } from '@/components/fewori-ui';
import { requireAdmin } from '@/lib/admin-auth';
import {
  WITHDRAWAL_STATUS_LABELS,
  getWithdrawalQueueCounts,
  listWithdrawals,
  type WithdrawalStatus
} from '@/lib/finance';
import { formatFinanceDate, formatFinanceMoney } from '@/lib/finance-ui';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 30;
const statusFilters: Array<{ value: 'all' | WithdrawalStatus; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'requested', label: '待审核' },
  { value: 'approved', label: '已通过' },
  { value: 'processing', label: '处理中' },
  { value: 'paid', label: '已到账' },
  { value: 'rejected', label: '已驳回' },
  { value: 'failed', label: '处理失败' },
  { value: 'cancelled', label: '已取消' }
];

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function safeDecode(value: string | undefined) {
  if (!value) return '';
  try { return decodeURIComponent(value); } catch { return value; }
}

function parsePage(value: string | string[] | undefined) {
  const page = Number.parseInt(firstParam(value) || '1', 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

export default async function OpsWithdrawalsPage({
  searchParams
}: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  await requireAdmin();
  const requestedStatus = firstParam(searchParams?.status) || 'all';
  const status = statusFilters.some(filter => filter.value === requestedStatus) ? requestedStatus : 'all';
  const query = firstParam(searchParams?.q)?.trim() || '';
  const page = parsePage(searchParams?.page);
  const error = safeDecode(firstParam(searchParams?.error));

  const [result, queue] = await Promise.all([
    listWithdrawals({ status, query, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
    getWithdrawalQueueCounts()
  ]);
  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const buildHref = (next: { status?: string; page?: number }) => {
    const params = new URLSearchParams();
    const nextStatus = next.status ?? status;
    if (nextStatus !== 'all') params.set('status', nextStatus);
    if (query) params.set('q', query);
    if ((next.page || 1) > 1) params.set('page', String(next.page));
    const suffix = params.toString();
    return suffix ? `/ops/finance/withdrawals?${suffix}` : '/ops/finance/withdrawals';
  };

  return (
    <>
      <div className="mui-breadcrumbs" style={{ marginBottom: 12 }}>
        <Link href="/ops/finance">财务对账</Link>
        <span>/</span>
        <span>处理提现</span>
      </div>
      <PageHeader title="处理提现" />

      {error ? <Notice tone="error"><p>{error}</p></Notice> : null}

      <section className="mui-metrics" aria-label="提现队列">
        <MetricCard title="待审核" value={queue.requested} />
        <MetricCard title="已通过" value={queue.approved} />
        <MetricCard title="处理中" value={queue.processing} />
        <MetricCard title="已到账" value={queue.paid} />
      </section>

      <section className="mui-panel mui-panel--tabs">
        <div className="mui-panel__head">
          <div className="mui-tabs mui-tabs-scroll" role="tablist" aria-label="提现状态筛选">
            {statusFilters.map(filter => (
              <Link
                key={filter.value}
                className={['mui-tabs__tab', filter.value === status ? 'mui-tabs__tab--active' : null].filter(Boolean).join(' ')}
                href={buildHref({ status: filter.value, page: 1 })}
                role="tab"
                aria-selected={filter.value === status}
              >
                {filter.label}
                {filter.value !== 'all' ? <span className="mui-tabs__count">{queue[filter.value]}</span> : null}
              </Link>
            ))}
          </div>
        </div>
        <div className="mui-panel__body">
          <form className="moderation-filter-form" action="/ops/finance/withdrawals" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            {status !== 'all' ? <input type="hidden" name="status" value={status} /> : null}
            <input className="mui-input" name="q" type="search" defaultValue={query} placeholder="提现号、商家名称或邮箱" style={{ flex: 1 }} />
            <button type="submit" className="mui-btn mui-btn--secondary">筛选</button>
          </form>
        </div>
        {result.withdrawals.length === 0 ? (
          <EmptyState title="没有符合条件的提现申请" description="调整状态筛选或搜索词后再试。" />
        ) : (
          <div className="mui-data-table-wrap">
            <table className="mui-data-table">
              <thead>
                <tr>
                  <th>提现号</th>
                  <th>商家</th>
                  <th className="mui-money">金额</th>
                  <th>状态</th>
                  <th>收款账户</th>
                  <th>申请时间</th>
                  <th>处理时间</th>
                </tr>
              </thead>
              <tbody>
                {result.withdrawals.map(withdrawal => {
                  const processedAt = withdrawal.completedAt || withdrawal.reviewedAt || withdrawal.processingAt;
                  return (
                    <DataTableRow key={withdrawal.id} href={`/ops/finance/withdrawals/${withdrawal.id}`}>
                      <td>
                        <Link className="mui-link" href={`/ops/finance/withdrawals/${withdrawal.id}`}>
                          {withdrawal.withdrawalNumber}
                        </Link>
                      </td>
                      <td>
                        <p className="mui-identity__title">{withdrawal.merchantName}</p>
                        <p className="mui-identity__sub">{withdrawal.merchantEmail || withdrawal.merchantId}</p>
                      </td>
                      <td className="mui-money">
                        {formatFinanceMoney(withdrawal.amountCents, withdrawal.currency)}
                        <div className="mui-tiny">到账 {formatFinanceMoney(withdrawal.netAmountCents, withdrawal.currency)}</div>
                      </td>
                      <td>
                        <StatusBadge tone={withdrawal.status === 'paid' || withdrawal.status === 'approved' ? 'success' : withdrawal.status === 'rejected' || withdrawal.status === 'cancelled' || withdrawal.status === 'failed' ? 'error' : 'warning'}>
                          {WITHDRAWAL_STATUS_LABELS[withdrawal.status]}
                        </StatusBadge>
                      </td>
                      <td>
                        <p className="mui-identity__title">{withdrawal.bankName}</p>
                        <p className="mui-identity__sub">{withdrawal.bankAccountLabel} · 尾号 {withdrawal.bankAccountLast4}</p>
                      </td>
                      <td className="mui-tiny">{formatFinanceDate(withdrawal.requestedAt, true)}</td>
                      <td className="mui-tiny">{formatFinanceDate(processedAt, true)}</td>
                    </DataTableRow>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {result.total > PAGE_SIZE ? (
          <nav className="moderation-pagination" aria-label="提现申请分页" style={{ padding: 16 }}>
            <span>第 {safePage} / {totalPages} 页 · 共 {result.total} 条</span>
            <div className="moderation-pagination-actions">
              {safePage > 1 ? <Link className="mui-link" href={buildHref({ page: safePage - 1 })}>上一页</Link> : <span className="mui-muted">上一页</span>}
              {safePage < totalPages ? <Link className="mui-link" href={buildHref({ page: safePage + 1 })}>下一页</Link> : <span className="mui-muted">下一页</span>}
            </div>
          </nav>
        ) : null}
      </section>
    </>
  );
}
