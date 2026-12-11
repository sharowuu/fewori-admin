import Link from 'next/link';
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
    <main className="ops-page finance-ops-page">
      <header className="ops-header">
        <div>
          <Link className="back-link" href="/ops/finance">← 返回财务对账</Link>
          <p className="eyebrow">Financial ledger</p>
          <h1>资金流水</h1>
          <p>按时间倒序记录每一笔订单收款、佣金、费用和提现资金变化。流水写入后不可修改或删除。</p>
        </div>
        <Link className="quiet-button back-navigation-button" href="/ops/finance/withdrawals">提现队列</Link>
      </header>

      {error ? <div className="notice-banner error"><span>!</span><p>{safeDecode(error)}</p></div> : null}

      <PlatformFinancePanel admin />
      <p className="platform-description">以下为 CNY 旧模拟资金流水。</p>
      <section className="ops-stats finance-ledger-stats" aria-label="资金流水概览">
        <div><span>当前结果</span><strong>{result.total}</strong><small>符合筛选条件的流水</small></div>
        <div><span>流水类型</span><strong>{filters.length - 1}</strong><small>收款、佣金、费用与提现</small></div>
        <div><span>记录原则</span><strong>只增不改</strong><small>数据库层禁止更新和删除</small></div>
        <div><span>资金环境</span><strong>模拟</strong><small>未调用真实 Stripe 资金接口</small></div>
      </section>

      <section className="ops-card finance-table-card">
        <div className="moderation-toolbar finance-toolbar">
          <nav className="moderation-tabs finance-filter-tabs" aria-label="资金流水类型筛选">
            {filters.map(filter => (
              <Link className={filter.value === eventType ? 'active' : ''} href={buildHref({ type: filter.value, page: 1 })} key={filter.value}>
                {filter.label}
              </Link>
            ))}
          </nav>
          <form className="moderation-filter-form" action="/ops/finance/transactions">
            {eventType !== 'all' ? <input type="hidden" name="type" value={eventType} /> : null}
            <label className="moderation-search">
              <span>搜索</span>
              <input name="q" type="search" defaultValue={q} placeholder="流水号、订单号、提现号、商家或说明" />
            </label>
            <button type="submit">筛选</button>
          </form>
        </div>

        <div className="finance-ledger-head" aria-hidden="true">
          <span>时间 / 流水号</span>
          <span>类型与来源</span>
          <span>商家</span>
          <span>方向</span>
          <span>金额</span>
          <span>操作者</span>
        </div>
        <div className="finance-ledger-list">
          {result.events.map(event => {
            const sourceHref = event.orderNumber
              ? undefined
              : event.withdrawalNumber
                ? `/ops/finance/withdrawals/${event.withdrawalId}`
                : undefined;
            const content = (
              <>
                <div className="finance-ledger-time">
                  <time dateTime={event.occurredAt}>{formatFinanceDate(event.occurredAt, true)}</time>
                  <small>{event.eventNumber}</small>
                </div>
                <div className="finance-ledger-source">
                  <strong>{FINANCIAL_EVENT_LABELS[event.eventType as FinancialEventType] || event.eventType}</strong>
                  <span>{event.description}</span>
                  <small>{event.orderNumber ? `订单 ${event.orderNumber}` : event.withdrawalNumber ? `提现 ${event.withdrawalNumber}` : '系统资金记录'}</small>
                </div>
                <div className="finance-ledger-merchant"><strong>{event.merchantName}</strong><span>{event.merchantId}</span></div>
                <span className={`finance-direction ${event.direction}`}>{FINANCIAL_DIRECTION_LABELS[event.direction]}</span>
                <strong className={`finance-ledger-amount ${event.direction}`}>{event.direction === 'debit' ? '−' : event.direction === 'credit' ? '+' : ''}{formatFinanceMoney(event.amountCents, event.currency)}</strong>
                <span className="finance-ledger-actor">{event.actorType === 'system' ? '系统' : event.actorType === 'admin' ? `管理员 ${event.actorId || ''}` : `商家 ${event.actorId || ''}`}</span>
              </>
            );
            return sourceHref
              ? <Link className="finance-ledger-row" href={sourceHref} key={event.id}>{content}</Link>
              : <article className="finance-ledger-row" key={event.id}>{content}</article>;
          })}
          {result.events.length === 0 ? <div className="finance-empty"><strong>没有符合条件的资金流水</strong><p>调整搜索词或流水类型后再试。</p></div> : null}
        </div>

        {result.total > PAGE_SIZE ? (
          <nav className="moderation-pagination" aria-label="资金流水分页">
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
