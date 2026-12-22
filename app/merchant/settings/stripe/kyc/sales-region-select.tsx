'use client';

import { renderFieldLabel } from '@/components/fewori-ui/field-label';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';
import { Icon } from '@/components/fewori-ui/Icon';

export const SALES_REGION_OPTIONS = [
  { value: '美国', label: '美国' },
  { value: '加拿大', label: '加拿大' },
  { value: '墨西哥', label: '墨西哥' },
  { value: '欧洲', label: '欧洲' },
  { value: '英国', label: '英国' },
  { value: '澳大利亚', label: '澳大利亚' },
  { value: '新西兰', label: '新西兰' },
  { value: '日本', label: '日本' },
  { value: '韩国', label: '韩国' },
  { value: '新加坡', label: '新加坡' },
  { value: '中国大陆', label: '中国大陆' },
  { value: '中国香港', label: '中国香港' },
  { value: '中国台湾', label: '中国台湾' },
  { value: '东南亚', label: '东南亚' },
  { value: '中东', label: '中东' },
  { value: '拉丁美洲', label: '拉丁美洲' },
  { value: '全球', label: '全球' }
] as const;

const OPTION_SET = new Set<string>(SALES_REGION_OPTIONS.map(item => item.value));

/** Split legacy free-text into region tokens without dropping unknown values. */
export function parseSalesCountries(raw: string): string[] {
  const parts = raw
    .split(/[,，、;/|]+/)
    .map(part => part.trim())
    .filter(Boolean);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of parts) {
    if (seen.has(part)) continue;
    seen.add(part);
    result.push(part);
  }
  return result;
}

function serializeSalesCountries(values: string[]) {
  return values.join('、');
}

export function SalesRegionSelect({
  name = 'salesCountries',
  defaultValue = '',
  disabled,
  required,
  label = '销售国家 / 地区 *'
}: {
  name?: string;
  defaultValue?: string;
  disabled?: boolean;
  required?: boolean;
  label?: string;
}) {
  const generatedId = useId().replaceAll(':', '');
  const inputId = `sales-region-${generatedId}`;
  const listboxId = `${inputId}-listbox`;
  const [selected, setSelected] = useState(() => parseSalesCountries(defaultValue));
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [mounted, setMounted] = useState(false);
  const [localError, setLocalError] = useState('');
  const [coords, setCoords] = useState<{ top: number; left: number; width: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = SALES_REGION_OPTIONS.filter(item => !q || item.label.toLowerCase().includes(q) || item.value.toLowerCase().includes(q));
    const extras = selected
      .filter(value => !OPTION_SET.has(value))
      .filter(value => !q || value.toLowerCase().includes(q))
      .filter(value => !base.some(item => item.value === value))
      .map(value => ({ value, label: value }));
    return [...extras, ...base];
  }, [query, selected]);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const form = rootRef.current?.closest('form');
    if (!form || !required) return;
    const onSubmit = (event: Event) => {
      if (selectedRef.current.length > 0) {
        setLocalError('');
        return;
      }
      event.preventDefault();
      setLocalError('请选择至少一个销售国家 / 地区');
      setOpen(true);
    };
    form.addEventListener('submit', onSubmit);
    return () => form.removeEventListener('submit', onSubmit);
  }, [required]);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const rect = trigger.getBoundingClientRect();
      const gutter = 8;
      const width = Math.max(rect.width, 240);
      const left = Math.min(Math.max(gutter, rect.left), Math.max(gutter, window.innerWidth - gutter - width));
      setCoords({ top: rect.bottom + 4, left, width });
    };
    update();
    const focusFrame = window.requestAnimationFrame(() => searchRef.current?.focus());
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
      setQuery('');
    };
    document.addEventListener('mousedown', onDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  function toggle(value: string) {
    setSelected(prev => {
      const next = prev.includes(value) ? prev.filter(item => item !== value) : [...prev, value];
      if (next.length > 0) setLocalError('');
      return next;
    });
  }

  function remove(value: string) {
    setSelected(prev => prev.filter(item => item !== value));
  }

  const serialized = serializeSalesCountries(selected);

  return (
    <div className="mui-field" ref={rootRef}>
      <span className="mui-field__label">{renderFieldLabel(label)}</span>
      <input type="hidden" name={name} value={serialized} />
      <span className="mui-select-wrap">
        <button
          ref={triggerRef}
          id={inputId}
          type="button"
          className={['mui-select', 'mui-select-trigger', 'mui-sales-region-trigger', selected.length === 0 ? 'is-placeholder' : null, localError ? 'mui-select--error' : null].filter(Boolean).join(' ')}
          disabled={disabled}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listboxId : undefined}
          aria-invalid={localError ? true : undefined}
          onClick={() => {
            if (disabled) return;
            setOpen(current => !current);
          }}
        >
          <span className="mui-sales-region-trigger__content">
            {selected.length > 0 ? (
              selected.map(value => (
                <span className="mui-sales-region-chip" key={value}>
                  {value}
                  {!disabled ? (
                    <span
                      className="mui-sales-region-chip__remove"
                      role="button"
                      tabIndex={-1}
                      aria-label={`移除 ${value}`}
                      onClick={event => {
                        event.preventDefault();
                        event.stopPropagation();
                        remove(value);
                      }}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          event.stopPropagation();
                          remove(value);
                        }
                      }}
                    >
                      <Icon icon={X} size={12} />
                    </span>
                  ) : null}
                </span>
              ))
            ) : (
              <span>搜索并选择销售地区</span>
            )}
          </span>
        </button>
        <span className="mui-select-wrap__chevron" aria-hidden="true">
          <Icon icon={ChevronDown} size="filter" />
        </span>
      </span>
      {localError ? (
        <span className="mui-field__error">{localError}</span>
      ) : (
        <span className="mui-field__hint">可多选；支持输入搜索。旧资料中无法对应的地区会保留显示。</span>
      )}

      {open && mounted
        ? createPortal(
            <div
              ref={panelRef}
              id={listboxId}
              className="fewori-ui mui-menu mui-select-panel mui-sales-region-panel"
              role="listbox"
              aria-multiselectable="true"
              style={{
                position: 'fixed',
                top: coords?.top ?? -9999,
                left: coords?.left ?? 0,
                width: coords?.width,
                zIndex: 80
              }}
            >
              <div className="mui-sales-region-panel__search">
                <input
                  ref={searchRef}
                  className="mui-input"
                  type="search"
                  value={query}
                  placeholder="搜索地区"
                  disabled={disabled}
                  onChange={event => setQuery(event.target.value)}
                  onKeyDown={event => {
                    if (event.key === 'Escape') {
                      setOpen(false);
                      setQuery('');
                    }
                  }}
                />
              </div>
              <ul className="mui-sales-region-panel__list" role="presentation">
                {filtered.map(item => {
                  const isSelected = selected.includes(item.value);
                  return (
                    <li key={item.value} role="presentation">
                      <button
                        type="button"
                        className={['mui-menu__item', 'mui-select-panel__option', isSelected ? 'is-active' : null].filter(Boolean).join(' ')}
                        role="option"
                        aria-selected={isSelected}
                        onMouseDown={event => event.preventDefault()}
                        onClick={() => toggle(item.value)}
                      >
                        <span className="mui-select-panel__check" aria-hidden="true">
                          {isSelected ? <Icon icon={Check} size={13} /> : null}
                        </span>
                        <span>{item.label}</span>
                      </button>
                    </li>
                  );
                })}
                {filtered.length === 0 ? (
                  <li className="mui-sales-region-panel__empty" role="presentation">
                    没有匹配的地区
                  </li>
                ) : null}
              </ul>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
