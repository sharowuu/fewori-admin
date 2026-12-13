'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { EmptyState, Tabs } from '@/components/morrow-ui';

export function FinanceOverviewPanels({
  events,
  withdrawals,
  audits,
  eventCount,
  withdrawalCount,
  auditCount,
  eventsEmpty,
  withdrawalsEmpty,
  auditsEmpty
}: {
  events: ReactNode;
  withdrawals: ReactNode;
  audits: ReactNode;
  eventCount: number;
  withdrawalCount: number;
  auditCount: number;
  eventsEmpty: boolean;
  withdrawalsEmpty: boolean;
  auditsEmpty: boolean;
}) {
  const [tab, setTab] = useState('events');
  return (
    <section className="mui-panel mui-panel--tabs">
      <div className="mui-panel__head">
        <div className="mui-tabs-scroll">
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { id: 'events', label: '最近资金流水', count: eventCount },
              { id: 'withdrawals', label: '最近提现', count: withdrawalCount },
              { id: 'audits', label: '财务审计日志', count: auditCount }
            ]}
          />
        </div>
        <div className="mui-panel__head-extra">
          {tab === 'events' ? <Link className="mui-link" href="/ops/finance/transactions">全部流水</Link> : null}
          {tab === 'withdrawals' ? <Link className="mui-link" href="/ops/finance/withdrawals">全部提现</Link> : null}
        </div>
      </div>
      <div className="mui-scroll-list--table">
        {tab === 'events' ? (eventsEmpty ? <EmptyState title="暂无资金流水" description="订单收款后会自动生成。" /> : events) : null}
        {tab === 'withdrawals' ? (withdrawalsEmpty ? <EmptyState title="还没有提现申请" description="商家提交后会进入审核队列。" /> : withdrawals) : null}
        {tab === 'audits' ? (auditsEmpty ? <EmptyState title="暂无财务审计记录" description="管理员处理提现后会在这里留痕。" /> : audits) : null}
      </div>
    </section>
  );
}
