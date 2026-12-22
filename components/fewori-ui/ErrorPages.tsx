import type { ReactNode } from 'react';
import { ButtonLink } from './Button';

export type ErrorPageProps = {
  code?: string;
  title?: ReactNode;
  description?: ReactNode;
  actionHref?: string;
  actionLabel?: ReactNode;
};

export function NotFoundView({
  code = '404',
  title = '页面不存在',
  description = '你访问的页面不存在，或已经被移动。',
  actionHref = '/',
  actionLabel = '返回首页'
}: ErrorPageProps) {
  return (
    <div className="mui-error-page">
      <p className="mui-error-page__code">{code}</p>
      <h1 className="mui-error-page__title">{title}</h1>
      {description ? <p className="mui-error-page__desc">{description}</p> : null}
      {actionHref ? (
        <ButtonLink href={actionHref} variant="primary">
          {actionLabel}
        </ButtonLink>
      ) : null}
    </div>
  );
}

export function ForbiddenView({
  code = '403',
  title = '没有访问权限',
  description = '你的账号没有权限查看此页面。如需帮助，请联系管理员。',
  actionHref = '/',
  actionLabel = '返回首页'
}: ErrorPageProps) {
  return (
    <div className="mui-error-page">
      <p className="mui-error-page__code">{code}</p>
      <h1 className="mui-error-page__title">{title}</h1>
      {description ? <p className="mui-error-page__desc">{description}</p> : null}
      {actionHref ? (
        <ButtonLink href={actionHref} variant="secondary">
          {actionLabel}
        </ButtonLink>
      ) : null}
    </div>
  );
}
