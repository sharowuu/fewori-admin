import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin-auth';
import { listMerchantDirectReconciliation } from '@/lib/merchant-direct-after-sales';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  await requireAdmin();
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim();
  const rows = await listMerchantDirectReconciliation(undefined, q || undefined);
  const header = ['order_number', 'merchant_id', 'merchant_name', 'amount_usd', 'fee_usd', 'refunded_usd', 'net_usd', 'status', 'fee_status', 'mismatch'];
  const lines = rows.map(row => [
    row.orderNumber,
    row.merchantId,
    JSON.stringify(row.merchantName),
    (row.amountCents / 100).toFixed(2),
    row.processingFeeCents == null ? 'pending' : (row.processingFeeCents / 100).toFixed(2),
    (row.refundedCents / 100).toFixed(2),
    row.netCents == null ? 'pending' : (row.netCents / 100).toFixed(2),
    row.status,
    row.processingFeeCents == null ? '待核对' : row.reconciliationStatus,
    row.mismatch || row.processingFeeCents == null ? 'yes' : 'no'
  ].join(','));
  const csv = [header.join(','), ...lines].join('\n');
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="morrow-direct-reconciliation.csv"'
    }
  });
}
