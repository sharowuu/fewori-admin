import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Icon } from './Icon';

export type EmptyStateProps = {
  title: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ title, description, icon, action, className }: EmptyStateProps) {
  return (
    <div className={['mui-empty', className].filter(Boolean).join(' ')}>
      {icon ? (
        <div className="mui-empty__icon">
          <Icon icon={icon} size="empty" />
        </div>
      ) : null}
      <h2 className="mui-empty__title">{title}</h2>
      {description ? <p className="mui-empty__desc">{description}</p> : null}
      {action}
    </div>
  );
}
