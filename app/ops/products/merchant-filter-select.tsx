'use client';

import { Select } from '@/components/morrow-ui';

export function MerchantFilterSelect({
  defaultValue,
  options
}: {
  defaultValue: string;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <Select
      name="merchantId"
      aria-label="商家"
      defaultValue={defaultValue}
      options={options}
      onChange={event => {
        event.currentTarget.form?.requestSubmit();
      }}
    />
  );
}
