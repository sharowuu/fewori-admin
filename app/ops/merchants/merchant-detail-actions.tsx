'use client';

import { MoreHorizontal } from 'lucide-react';
import { setMerchantStatusAction } from '@/app/ops/actions';
import { ConfirmSubmitButton } from '@/app/confirm-submit-button';
import { DropdownMenu, Icon, MenuItem } from '@/components/fewori-ui';

export function MerchantDetailActions({
  merchantId,
  status,
  kycHref
}: {
  merchantId: string;
  status: string;
  kycHref: string;
}) {
  const suspending = status === 'active';
  return (
    <DropdownMenu
      align="end"
      trigger={<Icon icon={MoreHorizontal} size="filter" />}
      triggerProps={{ className: 'mui-btn mui-btn--secondary mui-btn--icon-only', 'aria-label': '更多操作' }}
    >
      <MenuItem href={kycHref}>查看支付资质</MenuItem>
      <li role="none">
        <form action={setMerchantStatusAction}>
          <input type="hidden" name="merchantId" value={merchantId} />
          <input type="hidden" name="status" value={suspending ? 'suspended' : 'active'} />
          <ConfirmSubmitButton
            className={suspending ? 'mui-menu__item mui-menu__item--danger' : 'mui-menu__item'}
            title={suspending ? '暂停商家账号？' : '恢复商家账号？'}
            description={
              suspending
                ? '暂停后，该商家将无法再次登录商家后台。'
                : '恢复后，商家可以重新登录并使用后台。'
            }
            confirmLabel={suspending ? '确认暂停' : '确认恢复'}
            danger={suspending}
          >
            {suspending ? '暂停商家账号' : '恢复商家账号'}
          </ConfirmSubmitButton>
        </form>
      </li>
    </DropdownMenu>
  );
}
