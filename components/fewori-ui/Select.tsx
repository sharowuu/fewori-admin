'use client';

import type { KeyboardEvent, ReactNode, SelectHTMLAttributes } from 'react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { Icon } from './Icon';
import { renderFieldLabel } from './field-label';
import { MOTION_EXIT_MS, usePresence } from './presence';

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  options: Array<{ value: string; label: string; disabled?: boolean }>;
  placeholder?: string;
};

function asString(value: SelectHTMLAttributes<HTMLSelectElement>['value'] | SelectHTMLAttributes<HTMLSelectElement>['defaultValue']) {
  if (value == null) return '';
  if (Array.isArray(value)) return String(value[0] ?? '');
  return String(value);
}

type PanelCoords = { top: number; left: number; width: number };

export function Select({
  label,
  hint,
  error,
  options,
  placeholder,
  className,
  id,
  value,
  defaultValue,
  onChange,
  disabled,
  required,
  name,
  ...rest
}: SelectProps) {
  const generatedId = useId().replaceAll(':', '');
  const inputId = id || name || `mui-select-${generatedId}`;
  const listboxId = `${inputId}-listbox`;
  const controlled = value !== undefined;
  const fallback = placeholder ? '' : options[0]?.value ?? '';
  const [internalValue, setInternalValue] = useState(() => asString(defaultValue ?? fallback));
  const currentValue = controlled ? asString(value) : internalValue;
  const [open, setOpen] = useState(false);
  const { mounted: present, entered, leaving } = usePresence(open, MOTION_EXIT_MS.pop);
  const [coords, setCoords] = useState<PanelCoords | null>(null);
  const [dropUp, setDropUp] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [mounted, setMounted] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const nativeRef = useRef<HTMLSelectElement>(null);
  const panelRef = useRef<HTMLUListElement>(null);

  const items = [
    ...(placeholder ? [{ value: '', label: placeholder, disabled: true }] : []),
    ...options
  ];
  const selected = items.find(item => item.value === currentValue);
  const selectedIndex = items.findIndex(item => item.value === currentValue);
  const showPlaceholder = !selected || (Boolean(placeholder) && currentValue === '');

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const form = nativeRef.current?.form;
    if (!form || controlled) return;
    const onReset = () => setInternalValue(asString(defaultValue ?? fallback));
    form.addEventListener('reset', onReset);
    return () => form.removeEventListener('reset', onReset);
  }, [controlled, defaultValue, fallback]);

  function updateCoords() {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const panelHeight = panelRef.current?.getBoundingClientRect().height ?? 0;
    const gap = 4;
    const gutter = 8;
    let top = rect.bottom + gap;
    let above = false;
    if (panelHeight > 0 && top + panelHeight > window.innerHeight - gutter && rect.top - gap - panelHeight >= gutter) {
      top = rect.top - gap - panelHeight;
      above = true;
    }
    setDropUp(above);
    const minWidth = Math.max(rect.width, 180);
    let contentWidth = minWidth;
    const panel = panelRef.current;
    if (panel) {
      const previousWidth = panel.style.width;
      panel.style.width = 'max-content';
      contentWidth = Math.ceil(panel.getBoundingClientRect().width);
      panel.style.width = previousWidth;
    }
    const width = Math.min(
      Math.max(minWidth, contentWidth),
      Math.max(minWidth, window.innerWidth - gutter * 2)
    );
    const left = Math.min(Math.max(gutter, rect.left), Math.max(gutter, window.innerWidth - gutter - width));
    setCoords({ top, left, width });
  }

  useLayoutEffect(() => {
    if (!present) return;
    updateCoords();
    const onMove = () => updateCoords();
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [present]);


  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  function commit(next: string) {
    const native = nativeRef.current;
    if (native && native.value !== next) {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
      setter?.call(native, next);
      native.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (!controlled) {
      setInternalValue(next);
    }
    if (!controlled) setInternalValue(next);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function openPanel() {
    if (disabled) return;
    const index = selectedIndex >= 0 ? selectedIndex : 0;
    setActiveIndex(index);
    setOpen(true);
  }

  function moveActive(delta: number) {
    if (!items.length) return;
    let next = activeIndex;
    for (let step = 0; step < items.length; step += 1) {
      next = (next + delta + items.length) % items.length;
      if (!items[next]?.disabled) {
        setActiveIndex(next);
        return;
      }
    }
  }

  function onTriggerKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openPanel();
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      moveActive(1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      moveActive(-1);
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      const first = items.findIndex(item => !item.disabled);
      if (first >= 0) setActiveIndex(first);
      return;
    }
    if (event.key === 'End') {
      event.preventDefault();
      for (let index = items.length - 1; index >= 0; index -= 1) {
        if (!items[index]?.disabled) {
          setActiveIndex(index);
          break;
        }
      }
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const item = items[activeIndex];
      if (item && !item.disabled) commit(item.value);
    }
  }

  const panel = present && mounted ? createPortal(
    <ul
      ref={panelRef}
      id={listboxId}
      className="fewori-ui mui-menu mui-select-panel mui-motion-pop"
      role="listbox"
      data-motion={entered ? 'open' : 'closed'}
      data-placement={dropUp ? 'top' : 'bottom'}
      aria-hidden={leaving ? true : undefined}
      aria-label={typeof label === 'string' ? label : undefined}
      style={{
        position: 'fixed',
        top: coords?.top ?? -9999,
        left: coords?.left ?? 0,
        width: coords?.width,
        zIndex: 80
      }}
    >
      {items.map((item, index) => {
        const isSelected = item.value === currentValue;
        const isActive = index === activeIndex;
        return (
          <li key={`${item.value}-${index}`} role="presentation">
            <button
              type="button"
              id={`${listboxId}-${index}`}
              className={['mui-menu__item', 'mui-select-panel__option', isActive ? 'is-active' : null].filter(Boolean).join(' ')}
              role="option"
              aria-selected={isSelected}
              disabled={item.disabled}
              tabIndex={-1}
              onMouseEnter={() => setActiveIndex(index)}
              onMouseDown={event => event.preventDefault()}
              onClick={() => {
                if (!item.disabled) commit(item.value);
              }}
            >
              <span className="mui-select-panel__check" aria-hidden="true">
                {isSelected ? <Icon icon={Check} size={13} /> : null}
              </span>
              <span>{item.label}</span>
            </button>
          </li>
        );
      })}
    </ul>,
    document.body
  ) : null;

  return (
    <label className="mui-field">
      {label ? <span className="mui-field__label">{renderFieldLabel(label)}</span> : null}
      <span className="mui-select-wrap" ref={rootRef}>
        <button
          ref={triggerRef}
          id={inputId}
          type="button"
          className={['mui-select', 'mui-select-trigger', error ? 'mui-select--error' : null, showPlaceholder ? 'is-placeholder' : null, className].filter(Boolean).join(' ')}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-required={required || undefined}
          aria-label={rest['aria-label']}
          onClick={() => (open ? setOpen(false) : openPanel())}
          onKeyDown={onTriggerKey}
        >
          <span className="mui-select-trigger__value">{selected?.label ?? placeholder ?? ''}</span>
        </button>
        <select
          {...rest}
          ref={nativeRef}
          className="mui-select-native"
          name={name}
          disabled={disabled}
          required={required}
          tabIndex={-1}
          aria-hidden="true"
          value={currentValue}
          onChange={event => {
            if (!controlled) setInternalValue(event.target.value);
            onChange?.(event);
          }}
        >
          {placeholder ? <option value="" disabled>{placeholder}</option> : null}
          {options.map(opt => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>{opt.label}</option>
          ))}
        </select>
        <span className="mui-select-wrap__chevron">
          <Icon icon={ChevronDown} size="filter" />
        </span>
      </span>
      {error ? <span className="mui-field__error">{error}</span> : hint ? <span className="mui-field__hint">{hint}</span> : null}
      {panel}
    </label>
  );
}
