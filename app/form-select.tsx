'use client';

import {
  type KeyboardEvent,
  useEffect,
  useId,
  useRef,
  useState
} from 'react';

export type FormSelectOption = {
  value: string;
  label: string;
};

type FormSelectProps = {
  name: string;
  options: readonly FormSelectOption[];
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  ariaLabel?: string;
  placeholder?: string;
};

export function FormSelect({
  name,
  options,
  defaultValue,
  value,
  onChange,
  disabled = false,
  required = false,
  ariaLabel,
  placeholder
}: FormSelectProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const generatedId = useId().replaceAll(':', '');
  const listboxId = `form-select-listbox-${generatedId}`;
  const [open, setOpen] = useState(false);
  const [internalValue, setInternalValue] = useState(
    defaultValue ?? options[0]?.value ?? ''
  );
  const currentValue = value ?? internalValue;
  const selectedIndex = options.findIndex(option => option.value === currentValue);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const showPlaceholder = !selectedOption;
  const [activeIndex, setActiveIndex] = useState(Math.max(0, selectedIndex));

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    document
      .getElementById(`form-select-option-${generatedId}-${activeIndex}`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, generatedId, open]);

  function openMenu(index = selectedIndex) {
    setActiveIndex(index >= 0 ? index : 0);
    setOpen(true);
  }

  function closeMenu() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function selectOption(option: FormSelectOption) {
    if (option.value === currentValue) {
      if (value === undefined) setInternalValue(option.value);
    } else if (value === undefined) {
      setInternalValue(option.value);
    }
    onChange?.(option.value);
    closeMenu();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;

    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        openMenu();
      }
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu();
      return;
    }

    if (event.key === 'Tab') {
      setOpen(false);
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex(index => Math.min(options.length - 1, index + 1));
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex(index => Math.max(0, index - 1));
      return;
    }

    if (event.key === 'Home') {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (event.key === 'End') {
      event.preventDefault();
      setActiveIndex(Math.max(0, options.length - 1));
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const option = options[activeIndex];
      if (option) selectOption(option);
    }
  }

  return (
    <div ref={rootRef} className={`form-select${open ? ' open' : ''}`}>
      <input type="hidden" name={name} value={currentValue} readOnly />
      <button
        ref={triggerRef}
        className="form-select-trigger"
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open ? `form-select-option-${generatedId}-${activeIndex}` : undefined}
        aria-required={required || undefined}
        onClick={() => open ? closeMenu() : openMenu()}
        onKeyDown={handleKeyDown}
      >
        <span className={`form-select-value${showPlaceholder ? ' placeholder' : ''}`}>
          {selectedOption?.label ?? placeholder ?? '请选择'}
        </span>
        <svg className="form-select-chevron" viewBox="0 0 12 8" aria-hidden="true">
          <path d="m1 1.5 5 5 5-5" />
        </svg>
      </button>

      {open ? (
        <ul
          className="form-select-menu"
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          onClick={event => event.stopPropagation()}
        >
          {options.map((option, index) => {
            const selected = index === selectedIndex;
            const active = index === activeIndex;
            return (
              <li
                id={`form-select-option-${generatedId}-${index}`}
                key={option.value || '__empty__'}
                role="option"
                aria-selected={selected}
                className={`form-select-option${selected ? ' selected' : ''}${active ? ' active' : ''}`}
                onMouseDown={event => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={event => {
                  event.preventDefault();
                  selectOption(option);
                }}
              >
                <span>{option.label}</span>
                <span className="form-select-check" aria-hidden="true">✓</span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
