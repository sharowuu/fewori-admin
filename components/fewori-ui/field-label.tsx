import type { ReactNode } from 'react';

/** Renders a field label; a trailing "*" becomes a red required mark. */
export function renderFieldLabel(label: ReactNode): ReactNode {
  if (typeof label !== 'string') return label;
  const match = label.match(/^(.*?)(\s*)\*$/);
  if (!match) return label;
  return (
    <>
      {match[1]}
      {match[2] || null}
      <span className="mui-req" aria-hidden="true">
        *
      </span>
    </>
  );
}

export function FieldLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={['mui-field__label', className].filter(Boolean).join(' ')}>{renderFieldLabel(children)}</span>;
}
