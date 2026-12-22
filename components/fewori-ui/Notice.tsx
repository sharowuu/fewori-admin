import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';

export type NoticeTone = 'info' | 'warning' | 'error' | 'success';

export type NoticeProps = {
  children: ReactNode;
  tone?: NoticeTone;
  className?: string;
  role?: HTMLAttributes<HTMLDivElement>['role'];
  'aria-label'?: string;
  style?: CSSProperties;
};

const TONE_FILL: Record<NoticeTone, string> = {
  info: 'var(--primary)',
  warning: 'var(--warning-icon)',
  error: 'var(--error-icon)',
  success: 'var(--success-icon)'
};

function NoticeGlyph({ tone }: { tone: NoticeTone }) {
  const fill = TONE_FILL[tone];
  if (tone === 'warning') {
    return (
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path
          d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"
          fill={fill}
        />
        <path d="M12 9v4" fill="none" stroke="#fff" strokeWidth="2.25" strokeLinecap="round" />
        <path d="M12 17h.01" fill="none" stroke="#fff" strokeWidth="2.25" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill={fill} />
      {tone === 'success' ? (
        <path d="m16 9-5.5 5.5L8 12" fill="none" stroke="#fff" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
      ) : null}
      {tone === 'error' ? (
        <>
          <path d="m15 9-6 6" fill="none" stroke="#fff" strokeWidth="2.25" strokeLinecap="round" />
          <path d="m9 9 6 6" fill="none" stroke="#fff" strokeWidth="2.25" strokeLinecap="round" />
        </>
      ) : null}
      {tone === 'info' ? (
        <>
          <path d="M12 16v-4" fill="none" stroke="#fff" strokeWidth="2.25" strokeLinecap="round" />
          <path d="M12 8h.01" fill="none" stroke="#fff" strokeWidth="2.25" strokeLinecap="round" />
        </>
      ) : null}
    </svg>
  );
}

/** In-page notice bar (§7.8). Tones: info, warning, error, success. */
export function Notice({
  children,
  tone = 'info',
  className,
  role,
  style,
  'aria-label': ariaLabel
}: NoticeProps) {
  return (
    <div
      className={['mui-notice', `mui-notice--${tone}`, className].filter(Boolean).join(' ')}
      role={role}
      aria-label={ariaLabel}
      style={style}
    >
      <span className="mui-notice__icon">
        <NoticeGlyph tone={tone} />
      </span>
      <div className="mui-notice__body">{children}</div>
    </div>
  );
}
