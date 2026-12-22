import type { StatusBadgeTone } from '@/components/fewori-ui';

/** Shared buyer/merchant/public order status labels (§7.6 / §10). Display only. */
export function getOrderStatusLabel(status: string, fulfillmentStatus: string, confirmedAt: string | null) {
  if (confirmedAt) return '已完成';
  if (fulfillmentStatus === 'fulfilled') return '已发货';
  if (status === 'paid') return '待发货';
  if (status === 'cancelled') return '已取消';
  if (status === 'refunded') return '已退款';
  return '待付款';
}

export function getOrderStatusTone(
  status: string,
  fulfillmentStatus: string,
  confirmedAt: string | null
): StatusBadgeTone {
  const label = getOrderStatusLabel(status, fulfillmentStatus, confirmedAt);
  if (label === '已完成') return 'success';
  if (label === '已发货') return 'highlight';
  if (label === '待发货') return 'warning';
  if (label === '已取消' || label === '已退款') return 'error';
  return 'pending';
}

export function getProductStatusTone(status: string): StatusBadgeTone {
  switch (status) {
    case 'published':
      return 'success';
    case 'pending_review':
      return 'warning';
    case 'rejected':
    case 'blocked':
      return 'error';
    case 'offline':
      return 'neutral';
    default:
      return 'pending';
  }
}
