import Link from 'next/link';
import { requireAdmin } from '@/lib/admin-auth';
import {
  WITHDRAWAL_STATUS_LABELS,
  getWithdrawalQueueCounts,
  listWithdrawals,
  type WithdrawalStatus
} from '@/lib/finance';
import { formatFinanceDate, formatFinanceMoney, WITHDRAWAL_STATUS_CLASS } from '@/lib/finance-ui';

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
    <main className="ops-page finance-ops-page">
      <header className="ops-header">
        <div>
          <Link className="back-link" href="/ops/finance">← 返回财务对账</Link>
          <p className="eyebrow">Withdrawal queue</p>
          <h1>提现审核</h1>
          <p>审核商家提现申请并模拟处理结果。提现冻结、到账和失败都会同步写入商家资金流水与平台审计记录。</p>
        </div>
        <Link className="quiet-button back-navigation-button" href="/ops/finance/transactions">查看资金流水</Link>
      </header>

      {error ? <div className="notice-banner error"><span>!</span><p>{error}</p></div> : null}

      <section className="ops-stats finance-queue-stats" aria-label="提现队列概览">
        <div><span>待审核</span><strong>{queue.requested}</strong><small>需要管理员作出决定</small></div>
        <div><span>已通过</span><strong>{queue.approved}</strong><small>等待标记处理中</small></div>
        <div><span>处理中</span><strong>{queue.processing}</strong><small>等待模拟成功或失败</small></div>
        <div><span>已到账</span><strong>{queue.paid}</strong><small>已完成模拟打款</small></div>
      </section>

      <section className="ops-card finance-table-card">
        <div className="moderation-toolbar finance-toolbar">
          <nav className="moderation-tabs finance-filter-tabs" aria-label="提现状态筛选">
            {statusFilters.map(filter => (
              <Link className={filter.value === status ? 'active' : ''} href={buildHref({ status: filter.value, page: 1 })} key={filter.value}>
                {filter.label}
                {filter.value !== 'all' ? <span>{queue[filter.value]}</span> : null}
              </Link>
            ))}
          </nav>
          <form className="moderation-filter-form" action="/ops/finance/withdrawals">
            {status !== 'all' ? <input type="hidden" name="status" value={status} /> : null}
            <label className="moderation-search">
              <span>搜索</span>
              <input name="q" type="search" defaultValue={query} placeholder="提现号、商家名称或邮箱" />
            </label>
            <button type="submit">筛选</button>
          </form>
        </div>

        <div className="finance-withdrawal-table-head" aria-hidden="true">
          <span>提现号</span>
          <span>商家</span>
          <span>金额</span>
          <span>状态</span>
          <span>收款账户</span>
          <span>申请时间</span>
          <span>处理时间</span>
          <span />
        </div>
        <div className="finance-withdrawal-table-list">
          {result.withdrawals.map(withdrawal => {
            const processedAt = withdrawal.completedAt || withdrawal.reviewedAt || withdrawal.processingAt;
            return (
              <Link className="finance-withdrawal-table-row" href={`/ops/finance/withdrawals/${withdrawal.id}`} key={withdrawal.id}>
                <div className="finance-withdrawal-number">
                  <strong>{withdrawal.withdrawalNumber}</strong>
                  <small>{withdrawal.id}</small>
                </div>
                <div className="finance-withdrawal-merchant">
                  <strong>{withdrawal.merchantName}</strong>
                  <small>{withdrawal.merchantEmail || withdrawal.merchantId}</small>
                </div>
                <div className="finance-withdrawal-table-amount">
                  <strong>{formatFinanceMoney(withdrawal.amountCents, withdrawal.currency)}</strong>
                  <small>到账 {formatFinanceMoney(withdrawal.netAmountCents, withdrawal.currency)}</small>
                </div>
                <span className={`finance-status-pill ${WITHDRAWAL_STATUS_CLASS[withdrawal.status]}`}><i />{WITHDRAWAL_STATUS_LABELS[withdrawal.status]}</span>
                <div className="finance-withdrawal-bank">
                  <strong>{withdrawal.bankName}</strong>
                  <small>{withdrawal.bankAccountLabel} · 尾号 {withdrawal.bankAccountLast4}</small>
                </div>
                <time>{formatFinanceDate(withdrawal.requestedAt, true)}</time>
                <time>{formatFinanceDate(processedAt, true)}</time>
                <span className="finance-withdrawal-chevron" aria-hidden="true">→</span>
              </Link>
            );
          })}
          {result.withdrawals.length === 0 ? (
            <div className="finance-empty">
              <strong>没有符合条件的提现申请</strong>
              <p>调整状态筛选或搜索词后再试。</p>
            </div>
          ) : null}
        </div>

        {result.total > PAGE_SIZE ? (
          <nav className="moderation-pagination" aria-label="提现申请分页">
            <span>第 {safePage} / {totalPages} 页 · 共 {result.total} 条</span>
            <div className="moderation-pagination-actions">
              {safePage > 1 ? <Link className="moderation-pagination-link" href={buildHref({ page: safePage - 1 })}>← 上一页</Link> : <span className="moderation-pagination-link disabled">← 上一页</span>}
              {safePage < totalPages ? <Link className="moderation-pagination-link" href={buildHref({ page: safePage + 1 })}>下一页 →</Link> : <span className="moderation-pagination-link disabled">下一页 →</span>}
            </div>
          </nav>
        ) : null}
      </section>
    </main>
  );
}
