'use client';

import { type ChangeEvent, type InputHTMLAttributes, useState } from 'react';

type DateInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'placeholder' | 'value' | 'defaultValue' | 'onChange'> & {
  defaultValue?: string;
  placeholder: string;
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
};

export function DateInput({
  defaultValue = '',
  placeholder,
  onChange,
  onFocus,
  onBlur,
  className,
  ...props
}: DateInputProps) {
  const [value, setValue] = useState(defaultValue);
  const [focused, setFocused] = useState(false);
  const showPlaceholder = !value && !focused;
  const inputClassName = ['mui-input', className].filter(Boolean).join(' ');

  return (
    <span className={`date-input-shell${showPlaceholder ? ' empty' : ''}${focused ? ' focused' : ''}`}>
      <input
        {...props}
        className={inputClassName}
        type="date"
        value={value}
        onChange={event => {
          setValue(event.target.value);
          onChange?.(event);
        }}
        onFocus={event => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={event => {
          setFocused(false);
          onBlur?.(event);
        }}
      />
      {showPlaceholder ? <span className="date-input-placeholder" aria-hidden="true">{placeholder}</span> : null}
    </span>
  );
}
