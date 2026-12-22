'use client';

import { useRouter } from 'next/navigation';
import { Select } from '@/components/fewori-ui';

type NotificationFilterProps = {
  value: string;
  options: readonly { value: string; label: string }[];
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
      <Select
        name="filter"
        aria-label="筛选通知"
        value={value}
        options={[...options]}
        onChange={event => handleChange(event.target.value)}
      />
    </div>
  );
}
