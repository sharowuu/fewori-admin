'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/admin-auth';
import { requireMerchant } from '@/lib/auth';
import { getOrderByToken } from '@/lib/orders';
import { startPlatformCheckout, reconcilePlatformOrder, settlePlatformOrder, updateMerchantRate, savePlatformPrice, setPlatformHold, PlatformPaymentError } from '@/lib/platform-payments';
import { logStripeSandboxError } from '@/lib/stripe-sandbox';
import { DirectPaymentError, getMerchantDirectOrder, reconcileMerchantDirectPayment, startMerchantDirectCheckout } from '@/lib/merchant-direct-payments';
function message(e: unknown) { return e instanceof PlatformPaymentError || e instanceof DirectPaymentError ? e.message : '操作结果未确认，请先核对记录，不要重复提交'; }
function hundredths(value: FormDataEntryValue | null) {
  if (typeof value !== 'string' || !/^\d{1,5}(?:\.\d{1,2})?$/.test(value.trim())) throw new PlatformPaymentError('请输入最多两位小数的有效数字');
  const [whole, decimal=''] = value.trim().split('.');
  return Number(whole)*100 + Number(decimal.padEnd(2,'0'));
}
function refresh() { ['/ops/finance','/ops/finance/settlements','/ops/finance/transactions','/merchant/finance','/merchant/orders'].forEach(path=>revalidatePath(path)); }
export async function platformCheckoutAction(form: FormData) {
  const token = String(form.get('token')||'');
  let url: string;
  try {
    const order = await getOrderByToken(token);
    url = order && await getMerchantDirectOrder(order.id) ? await startMerchantDirectCheckout(token) : await startPlatformCheckout(token);
  }
  catch(e) { logStripeSandboxError('platform_checkout',e);redirect(`/order/${encodeURIComponent(token)}?error=${encodeURIComponent(message(e))}`); }
  redirect(url!);
}
export async function platformReconcileAction(form: FormData) {
  const admin = await requireAdmin();
  const id = String(form.get('orderId')||'');
  void admin;
  let error = '';
  try { await reconcilePlatformOrder(id); } catch(e) { logStripeSandboxError('platform_reconcile',e);error=message(e); }
  refresh();redirect(`/ops/finance/settlements${error?'?error='+encodeURIComponent(error):'?updated=1'}`);
}
export async function platformSettleAction(form: FormData) {
  const admin = await requireAdmin();
  const id = String(form.get('orderId')||'');
  let error='';
  try {
    const mode = form.get('mode');
    if (mode === 'verify') await settlePlatformOrder(id, admin.id, 'verify');
    else if (mode === 'create' && /^[1-9]\d{0,6}$/.test(String(form.get('confirmedAmount') || ''))) {
      await settlePlatformOrder(id, admin.id, 'create', Number(form.get('confirmedAmount')));
    } else throw new PlatformPaymentError('请刷新订单并确认结算金额');
  } catch(e) { logStripeSandboxError('platform_settle',e);error=message(e); }
  refresh();redirect(`/ops/finance/settlements${error?'?error='+encodeURIComponent(error):'?updated=1'}`);
}
export async function platformHoldAction(form: FormData) {
  const admin = await requireAdmin();
  let error='';
  try { await setPlatformHold(String(form.get('orderId')||''),admin.id,form.get('hold')==='1',String(form.get('reason')||'')); }
  catch(e) {error=message(e);}
  refresh();redirect(`/ops/finance/settlements${error?'?error='+encodeURIComponent(error):'?updated=1'}`);
}
export async function platformRateAction(form: FormData) {
  const admin = await requireAdmin();
  const merchantId=String(form.get('merchantId')||'');
  let error='';
  try {await updateMerchantRate(merchantId,admin.id,hundredths(form.get('rate')),String(form.get('reason')||''));} catch(e) {error=message(e);}
  revalidatePath(`/ops/merchants/${merchantId}`);refresh();
  redirect(`/ops/merchants/${encodeURIComponent(merchantId)}${error?'?error='+encodeURIComponent(error):'?rateUpdated=1'}`);
}
export async function platformPriceAction(form: FormData) {
  const merchant=await requireMerchant();
  const productId=String(form.get('productId')||'');
  let error='';
  try {await savePlatformPrice(merchant.merchantId,productId,hundredths(form.get('price')),hundredths(form.get('shipping')));} catch(e){error=message(e);}
  revalidatePath(`/merchant/products/${productId}/edit`);revalidatePath('/merchant/products');
  redirect(`/merchant/products/${encodeURIComponent(productId)}/edit${error?'?error='+encodeURIComponent(error):'?usdSaved=1'}`);
}
export async function buyerPaymentRefreshAction(form: FormData) {
  const token=String(form.get('token')||'');
  let order = await getOrderByToken(token);
  const direct = order?.currency === 'USD' ? await getMerchantDirectOrder(order.id) : null;
  if (direct && order?.status === 'awaiting_payment') {
    try {
      const result = await reconcileMerchantDirectPayment(token);
      if (result === 'paid' || result === 'expired') order = await getOrderByToken(token);
    } catch (error) { logStripeSandboxError('buyer_direct_payment_refresh', error); }
  } else if (order?.status === 'paid' && order.currency === 'USD' && !direct) {
    try { await reconcilePlatformOrder(order.id); } catch (error) { logStripeSandboxError('buyer_payment_refresh', error); }
  }
  const query = order?.status === 'awaiting_payment' && form.get('returned') === '1' ? '?checkout=returned' : '';
  revalidatePath(`/order/${token}`);refresh();redirect(`/order/${encodeURIComponent(token)}${query}`);
}
