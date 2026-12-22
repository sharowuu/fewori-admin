import Link from 'next/link';
import { Notice, EmptyState, MetricCard, PageHeader } from '@/components/fewori-ui';
import { requireAdmin } from '@/lib/admin-auth';
import {
  FINANCIAL_DIRECTION_LABELS,
  FINANCIAL_EVENT_LABELS,
  listFinancialEvents,
  type FinancialEventType
} from '@/lib/finance';
import { formatFinanceDate, formatFinanceMoney } from '@/lib/finance-ui';
import { PlatformFinancePanel } from '@/app/platform-finance-panel';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 30;
const filters = [
  { value: 'all', label: '全部流水' },
  { value: 'order_payment', label: '订单收款' },
  { value: 'platform_commission', label: '平台佣金' },
  { value: 'payment_fee', label: '支付手续费' },
  { value: 'withdrawal_hold', label: '提现冻结' },
  { value: 'withdrawal_released', label: '冻结释放' },
  { value: 'withdrawal_paid', label: '提现到账' }
] as const;

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function safeDecode(value: string) {
  try { return decodeURIComponent(value); } catch { return value; }
}

function parsePage(value: string | string[] | undefined) {
  const page = Number.parseInt(firstParam(value) || '1', 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

export default async function OpsFinanceTransactionsPage({
  searchParams
}: {
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  await requireAdmin();
  const q = firstParam(searchParams?.q)?.trim() || '';
  const requestedType = firstParam(searchParams?.type) || 'all';
  const eventType = filters.some(filter => filter.value === requestedType) ? requestedType : 'all';
  const page = parsePage(searchParams?.page);
  const error = firstParam(searchParams?.error);

  const result = await listFinancialEvents({
    query: q,
    eventType,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE
  });
  const totalPages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const buildHref = (next: { type?: string; page?: number }) => {
    const params = new URLSearchParams();
    const nextType = next.type ?? eventType;
    if (nextType !== 'all') params.set('type', nextType);
    if (q) params.set('q', q);
    if ((next.page || 1) > 1) params.set('page', String(next.page));
    const query = params.toString();
    return query ? `/ops/finance/transactions?${query}` : '/ops/finance/transactions';
  };

  return (
    <>
      <div className="mui-breadcrumbs" style={{ marginBottom: 12 }}>
        <Link href="/ops/finance">财务对账</Link>
        <span>/</span>
        <span>资金流水</span>
      </div>
      <PageHeader title="资金流水" />

      {error ? <Notice tone="error"><p>{safeDecode(error)}</p></Notice> : null}

      <PlatformFinancePanel admin />

      <section className="mui-metrics" aria-label="资金流水概览">
        <MetricCard title="当前结果" value={result.total} />
        <MetricCard title="流水类型" value={filters.length - 1} />
        <MetricCard title="记录原则" value="只增不改" />
        <MetricCard title="资金环境" value="模拟" />
      </section>

      <section className="mui-panel mui-panel--tabs">
        <div className="mui-panel__head">
          <div className="mui-tabs mui-tabs-scroll" role="tablist" aria-label="资金流水类型筛选">
            {filters.map(filter => (
              <Link
                key={filter.value}
                className={['mui-tabs__tab', filter.value === eventType ? 'mui-tabs__tab--active' : null].filter(Boolean).join(' ')}
                href={buildHref({ type: filter.value, page: 1 })}
                role="tab"
                aria-selected={filter.value === eventType}
              >
                {filter.label}
              </Link>
            ))}
          </div>
        </div>
        <div className="mui-panel__body">
          <form className="moderation-filter-form" action="/ops/finance/transactions" style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            {eventType !== 'all' ? <input type="hidden" name="type" value={eventType} /> : null}
            <input className="mui-input" name="q" type="search" defaultValue={q} placeholder="流水号、订单号、提现号、商家或说明" style={{ flex: 1 }} />
            <button type="submit" className="mui-btn mui-btn--secondary">筛选</button>
          </form>
        </div>

        {result.events.length === 0 ? (
          <EmptyState title="没有符合条件的资金流水" description="调整搜索词或流水类型后再试。" />
        ) : (
          <div className="mui-data-table-wrap">
            <table className="mui-data-table">
              <thead>
                <tr>
                  <th>时间 / 流水号</th>
                  <th>类型与来源</th>
                  <th>商家</th>
                  <th>方向</th>
                  <th className="mui-money">金额</th>
                  <th>操作者</th>
                </tr>
              </thead>
              <tbody>
                {result.events.map(event => (
                  <tr key={event.id}>
                    <td>
                      <time dateTime={event.occurredAt}>{formatFinanceDate(event.occurredAt, true)}</time>
                      <div className="mui-tiny">{event.eventNumber}</div>
                    </td>
                    <td>
                      <p className="mui-identity__title">
                        {event.withdrawalNumber ? (
                          <Link className="mui-link" href={`/ops/finance/withdrawals/${event.withdrawalId}`}>
                            {FINANCIAL_EVENT_LABELS[event.eventType as FinancialEventType] || event.eventType}
                          </Link>
                        ) : (
                          FINANCIAL_EVENT_LABELS[event.eventType as FinancialEventType] || event.eventType
                        )}
                      </p>
                      <p className="mui-identity__sub">{event.description}</p>
                      <p className="mui-tiny">{event.orderNumber ? `订单 ${event.orderNumber}` : event.withdrawalNumber ? `提现 ${event.withdrawalNumber}` : '系统资金记录'}</p>
                    </td>
                    <td>
                      <p className="mui-identity__title">{event.merchantName}</p>
                      <p className="mui-identity__sub">{event.merchantId}</p>
                    </td>
                    <td>{FINANCIAL_DIRECTION_LABELS[event.direction]}</td>
                    <td className="mui-money">
                      {event.direction === 'debit' ? '−' : event.direction === 'credit' ? '+' : ''}{formatFinanceMoney(event.amountCents, event.currency)}
                    </td>
                    <td className="mui-tiny">{event.actorType === 'system' ? '系统' : event.actorType === 'admin' ? `管理员 ${event.actorId || ''}` : `商家 ${event.actorId || ''}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}


        {result.total > PAGE_SIZE ? (
          <nav className="moderation-pagination" aria-label="资金流水分页">
            <span>第 {safePage} / {totalPages} 页 · 共 {result.total} 条</span>
            <div className="moderation-pagination-actions">
              {safePage > 1 ? <Link className="moderation-pagination-link" href={buildHref({ page: safePage - 1 })}>上一页</Link> : <span className="moderation-pagination-link disabled">上一页</span>}
              {safePage < totalPages ? <Link className="moderation-pagination-link" href={buildHref({ page: safePage + 1 })}>下一页</Link> : <span className="moderation-pagination-link disabled">下一页</span>}
            </div>
          </nav>
        ) : null}
      </section>
    </>
  );
}
