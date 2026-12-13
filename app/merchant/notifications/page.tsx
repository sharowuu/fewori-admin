import Link from 'next/link';
import { markAllNotificationsReadAction, markNotificationReadAction } from '@/app/actions/products';
import { MerchantShell } from '@/app/merchant/merchant-shell';
import { EmptyState, PageHeader } from '@/components/morrow-ui';
import { requireMerchant } from '@/lib/auth';
import {
  getUnreadNotificationCount,
  listMerchantNotifications,
  type MerchantNotification
} from '@/lib/product-moderation';
import { NotificationFilter } from './notification-filter';

export const dynamic = 'force-dynamic';

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

const notificationFilters = [
  { value: 'all', label: '全部通知' },
  { value: 'unread', label: '未读通知' },
  { value: 'read', label: '已读通知' },
  { value: 'approved', label: '审核通过' },
  { value: 'rejected', label: '审核未通过' },
  { value: 'blocked', label: '平台封禁' },
  { value: 'restored', label: '限制解除' },
  { value: 'payment', label: '支付资质' },
  { value: 'kyc_required', label: '需补充资料' },
  { value: 'kyc_approved', label: '资质已通过' },
  { value: 'kyc_suspended', label: '资质已暂停' }
] as const;

type NotificationFilterValue = (typeof notificationFilters)[number]['value'];

function matchesNotificationFilter(notification: MerchantNotification, filter: NotificationFilterValue) {
  if (filter === 'all') return true;
  if (filter === 'unread') return !notification.readAt;
  if (filter === 'read') return Boolean(notification.readAt);
  if (filter === 'approved') return notification.type === 'product_approved';
  if (filter === 'rejected') return notification.type === 'product_rejected';
  if (filter === 'blocked') return notification.type === 'product_blocked';
  if (filter === 'restored') return notification.type === 'product_restored';
  if (filter === 'payment') return notification.type.startsWith('kyc_');
  if (filter === 'kyc_required') return notification.type === 'kyc_info_required';
  if (filter === 'kyc_approved') return notification.type === 'kyc_approved' || notification.type === 'kyc_restored';
  return notification.type === 'kyc_suspended';
}

export default async function MerchantNotificationsPage({
  searchParams
}: {
  searchParams?: { filter?: string | string[] };
}) {
  const merchant = await requireMerchant();
  const [notifications, unreadCount] = await Promise.all([
    listMerchantNotifications(merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId)
  ]);
  const requestedFilter = Array.isArray(searchParams?.filter) ? searchParams.filter[0] : searchParams?.filter;
  const activeFilter = notificationFilters.find(filter => filter.value === requestedFilter) ?? notificationFilters[0];
  const visibleNotifications = notifications.filter(notification => matchesNotificationFilter(notification, activeFilter.value));
  const filterPath = activeFilter.value === 'all'
    ? '/merchant/notifications'
    : `/merchant/notifications?filter=${activeFilter.value}`;

  return (
    <MerchantShell
      merchantName={merchant.name}
      merchantEmail={merchant.email}
      active="notifications"
      notificationCount={unreadCount}
    >
      <PageHeader
        title="通知"
        actions={
          <>
            <NotificationFilter value={activeFilter.value} options={notificationFilters} />
            {unreadCount > 0 ? (
              <form action={markAllNotificationsReadAction}>
                <input type="hidden" name="next" value={filterPath} />
                <button className="mui-btn mui-btn--secondary" type="submit">全部标记为已读</button>
              </form>
            ) : null}
          </>
        }
      />

      <section className="mui-panel">
        <div className="mui-panel__head">
          <h2 className="mui-identity__title">审核与平台通知</h2>
          <Link
            className="mui-link"
            href={activeFilter.value.startsWith('kyc_') || activeFilter.value === 'payment' ? '/merchant/settings/stripe/kyc' : '/merchant/products'}
          >
            {activeFilter.value.startsWith('kyc_') || activeFilter.value === 'payment' ? '查看支付资质' : '前往商品列表'}
          </Link>
        </div>
        <div className="mui-scroll-list--table">
          {visibleNotifications.length > 0 ? (
            <div className="mui-row-list">
              {visibleNotifications.map(notification => {
                const destination = notification.link || '/merchant/notifications';
                const body = (
                  <>
                    <div>
                      <p className="mui-identity__title">
                        {notification.title}
                        {!notification.readAt ? <span className="mui-tiny"> · 未读</span> : null}
                      </p>
                      <p className="mui-identity__sub">{notification.body}</p>
                      <p className="mui-tiny">{dateFormatter.format(new Date(notification.createdAt))}</p>
                    </div>
                  </>
                );
                return notification.readAt ? (
                  <Link className="mui-row" href={destination} key={notification.id}>
                    {body}
                  </Link>
                ) : (
                  <form action={markNotificationReadAction} key={notification.id}>
                    <input type="hidden" name="id" value={notification.id} />
                    <input type="hidden" name="next" value={destination} />
                    <button className="mui-row" type="submit" style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left' }}>
                      {body}
                    </button>
                  </form>
                );
              })}
            </div>
          ) : notifications.length === 0 ? (
            <EmptyState title="暂时没有通知" description="商品与支付资质审核结果会显示在这里。" />
          ) : (
            <EmptyState title="当前筛选下没有通知" description="可以切换到其他筛选条件。" />
          )}
        </div>
      </section>
    </MerchantShell>
  );
}
