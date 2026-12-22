'use client';

import type { ReactNode } from 'react';

export type StepItem = {
  id: string;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
};

export type StepsProps = {
  items: StepItem[];
  value: string;
  onChange?: (id: string) => void;
  className?: string;
};

/**
 * Horizontal stepper. Steps stay clickable so multi-pane forms can jump
 * between already-mounted panes without unmounting (save/validation intact).
 */
export function Steps({ items, value, onChange, className }: StepsProps) {
  const activeIndex = Math.max(0, items.findIndex(item => item.id === value));

  return (
    <ol className={['mui-steps', className].filter(Boolean).join(' ')} aria-label="步骤">
      {items.map((item, index) => {
        const active = item.id === value;
        const complete = index < activeIndex;
        const stateClass = active ? 'mui-steps__item--active' : complete ? 'mui-steps__item--complete' : null;
        return (
          <li key={item.id} className={['mui-steps__item', stateClass].filter(Boolean).join(' ')}>
            {index > 0 ? <span className="mui-steps__connector" aria-hidden="true" /> : null}
            <button
              type="button"
              className="mui-steps__button"
              aria-current={active ? 'step' : undefined}
              disabled={item.disabled}
              onClick={() => onChange?.(item.id)}
            >
              <span className="mui-steps__index" aria-hidden="true">
                {complete ? '✓' : index + 1}
              </span>
              <span className="mui-steps__copy">
                <span className="mui-steps__label">{item.label}</span>
                {item.description ? <span className="mui-steps__desc">{item.description}</span> : null}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
