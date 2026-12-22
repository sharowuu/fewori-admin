import type { InputHTMLAttributes, ReactNode } from 'react';

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label: ReactNode;
};

export function Checkbox({ label, className, id, ...rest }: CheckboxProps) {
  const inputId = id || rest.name;
  return (
    <label className={['mui-checkbox', className].filter(Boolean).join(' ')}>
      <input id={inputId} type="checkbox" className="mui-checkbox__input" {...rest} />
      <span className="mui-checkbox__box" aria-hidden />
      <span className="mui-checkbox__label">{label}</span>
    </label>
  );
}
