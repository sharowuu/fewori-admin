import Link from 'next/link';
import { markAllNotificationsReadAction, markNotificationReadAction } from '@/app/actions/products';
import { MerchantSidebar } from '@/app/merchant/merchant-sidebar';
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

function notificationTone(notification: MerchantNotification) {
  if (
    notification.type === 'product_rejected'
    || notification.type === 'product_blocked'
    || notification.type === 'kyc_info_required'
    || notification.type === 'kyc_rejected'
    || notification.type === 'kyc_suspended'
  ) return 'warning';
  if (
    notification.type === 'product_approved'
    || notification.type === 'product_restored'
    || notification.type === 'kyc_approved'
    || notification.type === 'kyc_restored'
  ) return 'success';
  return 'neutral';
}

function notificationIcon(notification: MerchantNotification) {
  if (notification.type === 'product_approved' || notification.type === 'kyc_approved') return '✓';
  if (notification.type === 'product_restored' || notification.type === 'kyc_restored') return '↺';
  if (
    notification.type === 'product_rejected'
    || notification.type === 'product_blocked'
    || notification.type === 'kyc_info_required'
    || notification.type === 'kyc_rejected'
    || notification.type === 'kyc_suspended'
  ) return '!';
  if (notification.type === 'kyc_review_started') return '◷';
  if (notification.type === 'kyc_submitted') return '↑';
  return '·';
}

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

function NotificationContent({ notification }: { notification: MerchantNotification }) {
  return (
    <>
      <span className={`notification-icon ${notificationTone(notification)}`} aria-hidden="true">
        {notificationIcon(notification)}
      </span>
      <span className="notification-copy">
        <span className="notification-title-row">
          <strong>{notification.title}</strong>
          {!notification.readAt ? <i>未读</i> : null}
        </span>
        <span>{notification.body}</span>
        <time dateTime={notification.createdAt}>{dateFormatter.format(new Date(notification.createdAt))}</time>
      </span>
      <span className="notification-arrow" aria-hidden="true">→</span>
    </>
  );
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
    <div className="app-shell">
      <MerchantSidebar
        merchantName={merchant.name}
        merchantEmail={merchant.email}
        active="notifications"
        notificationCount={unreadCount}
      />

      <main className="main">
        <header className="page-header notification-page-header">
          <div>
            <p className="eyebrow">Merchant notifications</p>
            <h1>通知</h1>
            <p className="page-subtitle">查看商品审核、支付资质审核和平台处理通知。</p>
          </div>
          <div className="notification-page-actions">
            <NotificationFilter value={activeFilter.value} options={notificationFilters} />
            {unreadCount > 0 ? (
              <form action={markAllNotificationsReadAction}>
                <input type="hidden" name="next" value={filterPath} />
                <button className="quiet-button" type="submit">全部标记为已读</button>
              </form>
            ) : null}
          </div>
        </header>

        <section className="notification-panel">
          <div className="notification-panel-head">
            <div>
              <strong>审核与平台通知</strong>
              <span>
                {activeFilter.value === 'all'
                  ? unreadCount > 0 ? `${unreadCount} 条未读` : '所有通知都已阅读'
                  : `筛选结果 ${visibleNotifications.length} 条 · ${activeFilter.label}`}
              </span>
            </div>
            <Link href={activeFilter.value.startsWith('kyc_') || activeFilter.value === 'payment' ? '/merchant/settings/stripe/kyc' : '/merchant/products'}>
              {activeFilter.value.startsWith('kyc_') || activeFilter.value === 'payment' ? '查看支付资质' : '前往商品列表'}
            </Link>
          </div>

          <div className="notification-list">
            {visibleNotifications.map(notification => {
              const destination = notification.link || '/merchant/notifications';
              return notification.readAt ? (
                <Link className="notification-row read" href={destination} key={notification.id}>
                  <NotificationContent notification={notification} />
                </Link>
              ) : (
                <form action={markNotificationReadAction} className="notification-form" key={notification.id}>
                  <input type="hidden" name="id" value={notification.id} />
                  <input type="hidden" name="next" value={destination} />
                  <button className="notification-row unread" type="submit">
                    <NotificationContent notification={notification} />
                  </button>
                </form>
              );
            })}
            {notifications.length === 0 ? (
              <div className="notification-empty">
                <strong>暂时没有通知</strong>
                <p>商品与支付资质审核结果、平台处理信息会显示在这里。</p>
              </div>
            ) : visibleNotifications.length === 0 ? (
              <div className="notification-empty">
                <strong>当前筛选下没有通知</strong>
                <p>可以切换到其他筛选条件，或查看全部通知。</p>
                <Link className="quiet-button" href="/merchant/notifications">查看全部通知</Link>
              </div>
            ) : null}
          </div>
        </section>

        <footer className="footer">
          <span>Morrow · Merchant notifications</span>
          <span>当前商家：{merchant.name}</span>
        </footer>
      </main>
    </div>
  );
}
