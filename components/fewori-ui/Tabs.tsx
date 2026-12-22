import type { ReactNode } from 'react';

export type TabItem = {
  id: string;
  label: ReactNode;
  count?: number | string;
  disabled?: boolean;
};

export type TabsProps = {
  items: TabItem[];
  value: string;
  onChange?: (id: string) => void;
  className?: string;
};

export function Tabs({ items, value, onChange, className }: TabsProps) {
  return (
    <div className={['mui-tabs', className].filter(Boolean).join(' ')} role="tablist">
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={item.disabled}
            className={['mui-tabs__tab', active ? 'mui-tabs__tab--active' : null].filter(Boolean).join(' ')}
            onClick={() => onChange?.(item.id)}
          >
            {item.label}
            {item.count != null ? <span className="mui-tabs__count">{item.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
