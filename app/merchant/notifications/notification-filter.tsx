'use client';

import { useRouter } from 'next/navigation';
import { FormSelect, type FormSelectOption } from '@/app/form-select';

type NotificationFilterProps = {
  value: string;
  options: readonly FormSelectOption[];
};

export function NotificationFilter({ value, options }: NotificationFilterProps) {
  const router = useRouter();

  function handleChange(nextValue: string) {
    const href = nextValue === 'all'
      ? '/merchant/notifications'
      : `/merchant/notifications?filter=${encodeURIComponent(nextValue)}`;
    router.push(href, { scroll: false });
  }

  return (
    <div className="notification-filter">
      <FormSelect
        name="filter"
        value={value}
        options={options}
        ariaLabel="筛选通知"
        onChange={handleChange}
      />
    </div>
  );
}
