'use client';

import type { ReactNode } from 'react';
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Drawer, Icon, MetricCard } from '@/components/morrow-ui';

export type KycOverviewMetric = {
  title: string;
  value: string | number;
  /** When true, value uses warning color (e.g. missing required items > 0). */
  warning?: boolean;
};

export function KycOverviewBar({
  metrics,
  records,
  showRecordsAction = true
}: {
  metrics: KycOverviewMetric[];
  records: ReactNode;
  /** When false (approved flat layout keeps records on the right), hide the drawer trigger. */
  showRecordsAction?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="mui-kyc-metrics-row" aria-label="支付资质概览">
        {metrics.map(metric => (
          <MetricCard
            key={metric.title}
            className={['mui-metric--sm', metric.warning ? 'mui-metric--warning' : null].filter(Boolean).join(' ')}
            title={metric.title}
            value={metric.value}
          />
        ))}
        {showRecordsAction ? (
          <MetricCard
            className="mui-metric--sm mui-metric--action"
            title="审核与提交记录"
            value={<Icon icon={ChevronRight} size={16} label="打开" />}
            onClick={() => setOpen(true)}
          />
        ) : null}
      </div>

      {showRecordsAction ? (
        <Drawer open={open} onClose={() => setOpen(false)} title="审核与提交记录" side="right">
          <div className="mui-kyc-records mui-kyc-records--drawer">{records}</div>
        </Drawer>
      ) : null}
    </>
  );
}
