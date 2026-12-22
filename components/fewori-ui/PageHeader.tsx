import type { ReactNode } from 'react';

export type PageHeaderProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  className?: string;
};

export function PageHeader({ title, subtitle, actions, className }: PageHeaderProps) {
  return (
    <header className={['mui-page-header', className].filter(Boolean).join(' ')}>
      <div className="mui-page-header__text">
        <h1 className="mui-page-header__title">{title}</h1>
        {subtitle ? <p className="mui-page-header__subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="mui-page-header__actions">{actions}</div> : null}
    </header>
  );
}
