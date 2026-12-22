import type { ReactNode } from 'react';

export type MetricCardProps = {
  title: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  href?: string;
  onClick?: () => void;
  className?: string;
};

export function MetricCard({ title, value, hint, href, onClick, className }: MetricCardProps) {
  const clickable = Boolean(href || onClick);
  const classes = ['mui-metric', clickable ? 'mui-metric--clickable' : null, className].filter(Boolean).join(' ');
  const body = (
    <>
      <p className="mui-metric__title">{title}</p>
      <p className="mui-metric__value">{value}</p>
      {hint ? <p className="mui-metric__hint">{hint}</p> : null}
    </>
  );
  if (href) {
    return (
      <a className={classes} href={href}>
        {body}
      </a>
    );
  }
  if (onClick) {
    return (
      <button type="button" className={classes} onClick={onClick}>
        {body}
      </button>
    );
  }
  return <div className={classes}>{body}</div>;
}
