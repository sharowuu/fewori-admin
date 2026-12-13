'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { EmptyState, Tabs } from '@/components/morrow-ui';

type FinancePanelsProps = {
  settlements: ReactNode;
  withdrawals: ReactNode;
  events: ReactNode;
  settlementCount: number;
  withdrawalCount: number;
  eventCount: number;
  settlementsEmpty: boolean;
  withdrawalsEmpty: boolean;
  eventsEmpty: boolean;
};

export function FinancePanels({
  settlements,
  withdrawals,
  events,
  settlementCount,
  withdrawalCount,
  eventCount,
  settlementsEmpty,
  withdrawalsEmpty,
  eventsEmpty
}: FinancePanelsProps) {
  const [tab, setTab] = useState('settlements');

  return (
    <section className="mui-panel mui-panel--tabs">
      <div className="mui-panel__head">
        <div className="mui-tabs-scroll">
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { id: 'settlements', label: '订单结算明细', count: settlementCount },
              { id: 'withdrawals', label: '提现记录', count: withdrawalCount },
              { id: 'events', label: '资金流水', count: eventCount }
            ]}
          />
        </div>
        {tab === 'settlements' ? (
          <div className="mui-panel__head-extra">
            <Link className="mui-link" href="/merchant/orders">
              全部订单
            </Link>
          </div>
        ) : null}
      </div>
      <div className="mui-scroll-list--table">
        {tab === 'settlements' ? (
          settlementsEmpty ? (
            <EmptyState title="还没有可结算收入" description="订单完成支付后，会在这里生成待结算记录。" />
          ) : (
            settlements
          )
        ) : null}
        {tab === 'withdrawals' ? (
          withdrawalsEmpty ? (
            <EmptyState title="还没有提现记录" description="满足最低 ¥10.00 后可申请。" />
          ) : (
            withdrawals
          )
        ) : null}
        {tab === 'events' ? (
          eventsEmpty ? (
            <EmptyState title="暂无资金流水" description="订单收款后会自动记录。" />
          ) : (
            events
          )
        ) : null}
      </div>
      {tab === 'settlements' ? (
        <div className="mui-panel__footer-link">
          <Link className="mui-link" href="/merchant/orders">
            全部订单
          </Link>
        </div>
      ) : null}
    </section>
  );
}
