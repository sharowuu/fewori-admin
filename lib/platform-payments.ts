import { randomUUID } from 'node:crypto';
import type Stripe from 'stripe';
import { getDatabase, persistDatabase, queryAll, queryOne, type Database } from './db';
import { getStripe } from './stripe';
import { getSandboxAppUrl, assertStripeSandboxConfiguration, assertSandboxAccountOwnership, hasUnexpiredKyc } from './stripe-sandbox';
import { getMerchantKycEligibility } from './kyc';
import { SANDBOX_CHECKOUT_PLATFORM_ID } from './stripe-sandbox-checkout-config';
import { merchantDirectEnabled } from './merchant-direct-config';

export const PLATFORM_PAYMENT_FLOW = 'fewori_platform_usd_v1';
export const platformPaymentsEnabled = () => process.env.FEWORI_STRIPE_SANDBOX === '1';
export const usd = (cents: number | null | undefined) => cents == null ? '待核对' : new Intl.NumberFormat('zh-CN', { style:'currency', currency:'USD' }).format(cents / 100);
export function serviceFee(amount: number, bps: number) {
  if(!Number.isSafeInteger(amount)||amount<0||amount>2000000||!Number.isSafeInteger(bps)||bps<0||bps>10000) throw new PlatformPaymentError('金额或费率无效');
  return Math.round(amount*bps/10000);
}
export class PlatformPaymentError extends Error { constructor(message: string) { super(message); } }
function fail(message: string): never { throw new PlatformPaymentError(message); }
const objectId = (value: unknown): string | undefined => typeof value === 'string' ? value : value && typeof value === 'object' ? (value as {id?:string}).id : undefined;
function atomic(db: Database, work: () => void) {
  db.run('BEGIN');
  try { work(); db.run('COMMIT'); } catch (e) { db.run('ROLLBACK'); throw e; }
  persistDatabase(db);
}
function ledger(db: Database, orderId: string, kind: string, amount: number, reference: string) {
  db.run('INSERT OR IGNORE INTO platform_payment_ledger VALUES (?,?,?,?,?,?,?)', [randomUUID(), orderId, kind, amount, 'usd', reference, new Date().toISOString()]);
}
function audit(db: Database, merchantId: string, adminId: string, action: string, before: string | null, after: string | null, reason: string, orderId: string | null = null) {
  db.run('INSERT INTO platform_payment_audits VALUES (?,?,?,?,?,?,?,?,?)', [randomUUID(),merchantId,orderId,adminId,action,before,after,reason,new Date().toISOString()]);
}
const locks = globalThis as unknown as { feworiPlatformLocks?: Map<string,Promise<unknown>> };
async function locked<T>(key: string, run: () => Promise<T>): Promise<T> {
  const map = locks.feworiPlatformLocks ||= new Map();
  const previous = map.get(key) || Promise.resolve();
  const next = previous.catch(()=>{}).then(run);
  map.set(key,next);
  try { return await next; } finally { if(map.get(key)===next) map.delete(key); }
}
export async function verifiedPlatform() {
  assertStripeSandboxConfiguration();
  const stripe = getStripe();
  const platform = await stripe.accounts.retrieve();
  if(platform.id !== SANDBOX_CHECKOUT_PLATFORM_ID) fail('测试密钥对应的平台账户不匹配');
  if(platform.country !== 'US' || platform.default_currency !== 'usd') fail('当前平台地区或结算币种不满足首版美国 USD 代收条件，未创建收款或转账');
  if(!platform.charges_enabled) fail('Fewori 平台沙箱收款尚未启用');
  return stripe;
}
async function verifiedMerchant(merchantId: string, expected?: string) {
  const db = await getDatabase();
  const row = queryOne(db,'SELECT a.stripe_account_id,m.status FROM merchant_stripe_sandbox_accounts a JOIN merchants m ON m.id=a.merchant_id WHERE a.merchant_id=?',[merchantId]);
    if(!row || row.status !== 'active' || !row.stripe_account_id || (expected && row.stripe_account_id !== expected)) fail('商家已暂停或子账户绑定不匹配');
  const kyc = await getMerchantKycEligibility(merchantId);
  if(!hasUnexpiredKyc(kyc)) fail('商家支付资质未通过或已过期');
  const stripe = await verifiedPlatform();
  const account = await stripe.accounts.retrieve(String(row.stripe_account_id));
  assertSandboxAccountOwnership(account,merchantId);
  if(account.country !== 'US' || account.default_currency !== 'usd' || !account.details_submitted || account.capabilities?.card_payments !== 'active' || account.capabilities?.transfers !== 'active') fail('商家沙箱收款和转账能力尚未就绪');
  return account.id;
}
export async function getPlatformPrice(productId: string) {
  if(!platformPaymentsEnabled()) return null;
  return queryOne(await getDatabase(),'SELECT * FROM platform_product_prices WHERE product_id=?',[productId]) || null;
}
export async function savePlatformPrice(merchantId: string, productId: string, cents: number, shipping: number) {
  if(!platformPaymentsEnabled()) fail('仅允许沙箱配置');
  if(!Number.isSafeInteger(cents)||cents<50||cents>1000000||!Number.isSafeInteger(shipping)||shipping<0||shipping>1000000) fail('请填写有效的美元售价和运费');
  const db = await getDatabase();
  const product = queryOne(db,'SELECT status,review_status FROM products WHERE id=? AND merchant_id=?',[productId,merchantId]);
  if(!product) fail('商品不属于当前商家');
  if(product.status==='blocked') fail('平台封禁中的商品不能修改 USD 测试售价');
  if(product.review_status==='pending') fail('请先撤回审核，再修改 USD 测试售价');
  const before = queryOne(db,'SELECT usd_cents,shipping_usd_cents FROM platform_product_prices WHERE product_id=?',[productId]);
  if(product.status==='published' && before) fail('请先下架或撤回审核，再修改 USD 测试售价');
  if(before?.usd_cents===cents && before.shipping_usd_cents===shipping) return;
  const now = new Date().toISOString();
  const firstPublished = product.status==='published' && !before;
  const reason = firstPublished
    ? '首次补录 USD 测试价格，可直接用于沙箱支付'
    : 'USD 测试价格已变更，重新送审后生效';
  atomic(db,()=>{
    db.run(`INSERT INTO platform_product_prices VALUES (?,?,?,?,?) ON CONFLICT(product_id) DO UPDATE SET usd_cents=excluded.usd_cents,shipping_usd_cents=excluded.shipping_usd_cents,updated_at=excluded.updated_at`,[productId,merchantId,cents,shipping,now]);
    db.run('INSERT INTO product_moderation_events (id,product_id,merchant_id,action,reason,metadata_json,created_at) VALUES (?,?,?,?,?,?,?)',[randomUUID(),productId,merchantId,'usd_price_changed',reason,JSON.stringify({usdCents:cents,shippingUsdCents:shipping,firstPublished:firstPublished||undefined}),now]);
  });
}

export async function listPlatformPricesByMerchant(merchantId: string) {
  if(!platformPaymentsEnabled()) return new Map<string, { usdCents: number; shippingUsdCents: number }>();
  const rows = queryAll(await getDatabase(),'SELECT product_id, usd_cents, shipping_usd_cents FROM platform_product_prices WHERE merchant_id=?',[merchantId]);
  return new Map(rows.map(row => [String(row.product_id), { usdCents: Number(row.usd_cents), shippingUsdCents: Number(row.shipping_usd_cents) }]));
}
export async function getMerchantRate(merchantId: string) {
  if(!platformPaymentsEnabled()) return 200;
  return Number(queryOne(await getDatabase(),'SELECT rate_bps FROM platform_merchant_rates WHERE merchant_id=?',[merchantId])?.rate_bps ?? 200);
}
export async function updateMerchantRate(merchantId: string, adminId: string, bps: number, reason: string) {
  if (merchantDirectEnabled()) fail('平台代收和服务费配置已暂停');
  if(!platformPaymentsEnabled()||!Number.isSafeInteger(bps)||bps<0||bps>10000||reason.trim().length<2) fail('请填写有效费率和修改原因');
  const db = await getDatabase();
  if(!queryOne(db,'SELECT id FROM admin_users WHERE id=?',[adminId])||!queryOne(db,'SELECT id FROM merchants WHERE id=?',[merchantId])) fail('无效管理员或商家');
  const before = Number(queryOne(db,'SELECT rate_bps FROM platform_merchant_rates WHERE merchant_id=?',[merchantId])?.rate_bps ?? 200);
  atomic(db,()=>{
    db.run(`INSERT INTO platform_merchant_rates VALUES (?,?,?) ON CONFLICT(merchant_id) DO UPDATE SET rate_bps=excluded.rate_bps,updated_at=excluded.updated_at`,[merchantId,bps,new Date().toISOString()]);
    audit(db,merchantId,adminId,'rate_change',String(before),String(bps),reason.trim());
  });
}
export async function preparePlatformOrder(productId: string, merchantId: string) {
  if(!platformPaymentsEnabled()) return null;
  const price = await getPlatformPrice(productId);
  if(!price || price.merchant_id !== merchantId) return null;
  const account = await verifiedMerchant(merchantId);
  const rate = await getMerchantRate(merchantId);
  return { account, amount:Number(price.usd_cents)+Number(price.shipping_usd_cents), subtotal:Number(price.usd_cents), shipping:Number(price.shipping_usd_cents), rate };
}
export function insertPlatformOrder(db: Database, orderId: string, merchantId: string, snapshot: NonNullable<Awaited<ReturnType<typeof preparePlatformOrder>>>) {
  const binding = queryOne(db,'SELECT stripe_account_id FROM merchant_stripe_sandbox_accounts WHERE merchant_id=?',[merchantId]);
  const price = queryOne(db,'SELECT p.* FROM platform_product_prices p JOIN orders o ON o.product_id=p.product_id WHERE o.id=?',[orderId]);
  const rate = Number(queryOne(db,'SELECT rate_bps FROM platform_merchant_rates WHERE merchant_id=?',[merchantId])?.rate_bps ?? 200);
  if(binding?.stripe_account_id !== snapshot.account || !price || Number(price.usd_cents)!==snapshot.subtotal || Number(price.shipping_usd_cents)!==snapshot.shipping || rate!==snapshot.rate) fail('配置已变化，请重新下单');
  db.run(`INSERT INTO platform_payment_orders (order_id,merchant_id,connected_account_id,amount_cents,rate_bps,service_fee_cents,policy_version,created_at) VALUES (?,?,?,?,?,?,?,?)`,[orderId,merchantId,snapshot.account,snapshot.amount,snapshot.rate,serviceFee(snapshot.amount,snapshot.rate),PLATFORM_PAYMENT_FLOW,new Date().toISOString()]);
  db.run("UPDATE orders SET currency='USD' WHERE id=?",[orderId]);
}
export async function getPlatformOrder(orderId: string, merchantId?: string) {
  if(!platformPaymentsEnabled()) return null;
  return queryOne(await getDatabase(),`SELECT p.*,o.order_number,o.public_token,o.product_title,o.status,o.fulfillment_status,o.confirmed_at,o.settlement_available_at,m.name AS merchant_name,m.status AS merchant_status,t.transfer_id,t.status AS transfer_status,t.requested_at AS transfer_requested_at,t.reversed_cents FROM platform_payment_orders p JOIN orders o ON o.id=p.order_id JOIN merchants m ON m.id=p.merchant_id LEFT JOIN platform_settlement_transfers t ON t.order_id=p.order_id WHERE p.order_id=? AND (?='' OR p.merchant_id=?)`,[orderId,merchantId||'',merchantId||'']) || null;
}
function metadata(order: Record<string,unknown>) { return { fewori_flow:PLATFORM_PAYMENT_FLOW, order_id:String(order.order_id), merchant_id:String(order.merchant_id) }; }
function validSession(s: Stripe.Checkout.Session, o: Record<string,unknown>) {
  return s.livemode===false && s.mode==='payment' && s.currency==='usd' && s.amount_total===Number(o.amount_cents) && s.client_reference_id===o.order_id && s.metadata?.fewori_flow===PLATFORM_PAYMENT_FLOW && s.metadata?.order_id===o.order_id && s.metadata?.merchant_id===o.merchant_id;
}
function checkoutUrl(session: Stripe.Checkout.Session) {
  if(!session.url) fail('收银台地址缺失');
  const u = new URL(session.url!);
  if(u.origin!=='https://checkout.stripe.com'||!['/c/pay/','/g/pay/'].some(prefix=>u.pathname===prefix+session.id)||!session.id.startsWith('cs_test_')) fail('收银台测试地址不匹配');
  return session.url!;
}
export async function startPlatformCheckout(token: string) {
  if (merchantDirectEnabled()) fail('平台代收新付款已暂停，请从商品页创建新的商家直收测试订单。');
  return locked(`checkout:${token}`,async()=>{
    const db = await getDatabase();
    const source = queryOne(db,'SELECT id FROM orders WHERE public_token=?',[token]);
    let order = source && await getPlatformOrder(String(source.id));
    if(!order || order.status!=='awaiting_payment') fail('当前订单不能进入 Stripe 支付');
    await verifiedMerchant(String(order.merchant_id),String(order.connected_account_id));
    const productStatus=queryOne(db,'SELECT p.status,p.review_status,m.status AS merchant_status FROM products p JOIN merchants m ON m.id=p.merchant_id JOIN orders o ON o.product_id=p.id WHERE o.id=? AND p.merchant_id=?',[String(order.order_id),String(order.merchant_id)]);
    if(!productStatus||productStatus.status!=='published'||productStatus.review_status!=='approved'||productStatus.merchant_status!=='active') fail('商品或商家当前不能收款');
    if(!process.env.STRIPE_WEBHOOK_SECRET?.trim()) fail('请先配置沙箱 Webhook');
    const stripe = await verifiedPlatform();
    // Persist the reservation and request parameters before the external call.
    if(!order.expires_at) {
      atomic(db,()=>{
        const fresh = queryOne(db,'SELECT p.*,o.status,o.product_id,o.quantity FROM platform_payment_orders p JOIN orders o ON o.id=p.order_id WHERE p.order_id=?',[String(order!.order_id)]);
        if(!fresh || fresh.status!=='awaiting_payment' || fresh.inventory_state!=='none') fail('订单状态已变化');
        db.run('UPDATE products SET stock=stock-? WHERE id=? AND merchant_id=? AND stock>=?',[Number(fresh.quantity),String(fresh.product_id),String(fresh.merchant_id),Number(fresh.quantity)]);
        if(db.getRowsModified()!==1) fail('商品库存不足');
        db.run("UPDATE platform_payment_orders SET expires_at=?,inventory_state='reserved' WHERE order_id=?",[Math.floor(Date.now()/1000)+3600,String(fresh.order_id)]);
      });
      order = (await getPlatformOrder(String(order.order_id)))!;
    }
    if(order.inventory_state!=='reserved') fail('订单库存已释放');
    if(!order.session_id && Number(order.expires_at)-Math.floor(Date.now()/1000)<1800) fail('请求结果待核对，不能重建支付会话');
    const origin = getSandboxAppUrl();
    const session = order.session_id ? await stripe.checkout.sessions.retrieve(String(order.session_id)) : await stripe.checkout.sessions.create({
      mode:'payment',payment_method_types:['card'],adaptive_pricing:{enabled:false},automatic_tax:{enabled:false},allow_promotion_codes:false,
      line_items:[{price_data:{currency:'usd',unit_amount:Number(order.amount_cents),product_data:{name:String(order.product_title)}},quantity:1}],
      client_reference_id:String(order.order_id),metadata:metadata(order),expires_at:Number(order.expires_at),
      payment_intent_data:{metadata:metadata(order),on_behalf_of:String(order.connected_account_id),transfer_group:String(order.order_id)},
      success_url:`${origin}/order/${token}?checkout=returned`,cancel_url:`${origin}/order/${token}?checkout=cancelled`
    },{idempotencyKey:`platform-checkout-${order.order_id}`});
    if(!validSession(session,order)) fail('Stripe 会话与订单不匹配');
    const fresh = await getPlatformOrder(String(order.order_id));
    if(!fresh || (fresh.session_id && fresh.session_id!==session.id)) fail('支付会话冲突');
    db.run('UPDATE platform_payment_orders SET session_id=? WHERE order_id=? AND (session_id IS NULL OR session_id=?)',[session.id,String(order.order_id),session.id]);
    persistDatabase(db);
    if(session.status==='expired') { await applyPlatformSession(session,{...order,session_id:session.id},'checkout.session.expired'); fail('支付会话已过期，库存已释放，请重新下单'); }
    if(session.status==='complete') fail('付款已提交，请等待支付回调核验');
    return checkoutUrl(session);
  });
}
async function applyPlatformSession(session: Stripe.Checkout.Session, order: Record<string,unknown>, type: string, eventId?: string) {
  const db = await getDatabase();
  if(!validSession(session,order)||order.session_id!==session.id) fail('支付事件订单不匹配');
  let intent: Stripe.PaymentIntent | null = null;
  if(type!=='checkout.session.expired') {
    if(session.payment_status!=='paid'||session.status!=='complete') return 'ignored';
    const stripe = await verifiedPlatform();
    const intentId = objectId(session.payment_intent);
    if(!intentId) fail('PaymentIntent 缺失');
    intent = await stripe.paymentIntents.retrieve(intentId);
    if(intent.livemode!==false||intent.status!=='succeeded'||intent.currency!=='usd'||intent.amount_received!==Number(order.amount_cents)||intent.amount!==Number(order.amount_cents)||objectId(intent.on_behalf_of)!==order.connected_account_id||intent.transfer_group!==order.order_id||intent.application_fee_amount||intent.transfer_data||intent.metadata?.order_id!==order.order_id||intent.metadata?.fewori_flow!==PLATFORM_PAYMENT_FLOW||intent.metadata?.merchant_id!==order.merchant_id) fail('平台收款核验失败');
  } else if(session.status!=='expired'||session.payment_status!=='unpaid') return 'ignored';
  atomic(db,()=>{
    if(eventId && queryOne(db,'SELECT event_id FROM platform_payment_events WHERE event_id=?',[eventId])) return;
    const fresh = queryOne(db,'SELECT p.*,o.status,o.quantity,o.product_id FROM platform_payment_orders p JOIN orders o ON o.id=p.order_id WHERE p.order_id=?',[String(order.order_id)]);
    if(!fresh || fresh.session_id!==session.id) fail('支付绑定已变化');
    const now = new Date().toISOString();
    if(intent && fresh.status==='awaiting_payment') {
      if(fresh.inventory_state!=='reserved') fail('付款成功但库存未预留，请人工处理');
      const chargeId = objectId(intent.latest_charge);
      if(!chargeId) fail('支付流水缺失');
      db.run("UPDATE orders SET status='paid',paid_at=?,platform_fee_cents=?,updated_at=? WHERE id=? AND status='awaiting_payment'",[now,Number(fresh.service_fee_cents),now,String(fresh.order_id)]);
      db.run("UPDATE platform_payment_orders SET inventory_state='consumed',payment_intent_id=?,charge_id=? WHERE order_id=?",[intent.id,chargeId,String(fresh.order_id)]);
      ledger(db,String(fresh.order_id),'payment',Number(fresh.amount_cents),intent.id);
      ledger(db,String(fresh.order_id),'service_fee',-Number(fresh.service_fee_cents),PLATFORM_PAYMENT_FLOW);
    } else if(!intent && fresh.status==='awaiting_payment' && fresh.inventory_state==='reserved') {
      db.run('UPDATE products SET stock=stock+? WHERE id=? AND merchant_id=?',[Number(fresh.quantity),String(fresh.product_id),String(fresh.merchant_id)]);
      db.run("UPDATE orders SET status='cancelled',updated_at=? WHERE id=?",[now,String(fresh.order_id)]);
      db.run("UPDATE platform_payment_orders SET inventory_state='released' WHERE order_id=?",[String(fresh.order_id)]);
    }
    if(eventId) db.run('INSERT INTO platform_payment_events VALUES (?,?,?,?)',[eventId,String(order.order_id),type,now]);
  });
  return 'processed';
}
export async function applyPlatformEvent(event: Stripe.Event) {
  if(!platformPaymentsEnabled()) return 'ignored';
  if(event.livemode!==false||event.account) return 'ignored'; // Never interpret connected-account events as platform receipts.
  const db = await getDatabase();
  if(queryOne(db,'SELECT event_id FROM platform_payment_events WHERE event_id=?',[event.id])) return 'duplicate';
  if(event.type==='checkout.session.completed'||event.type==='checkout.session.expired'||event.type==='checkout.session.async_payment_succeeded') {
    const snap = event.data.object as Stripe.Checkout.Session;
    if(snap.metadata?.fewori_flow!==PLATFORM_PAYMENT_FLOW) return 'ignored';
    if (!/^cs_test_[A-Za-z0-9_]+$/.test(snap.id)) fail('订单回调绑定不匹配');
    const order = await getPlatformOrder(snap.metadata.order_id || '');
    if(!order || !validSession(snap,order) || (order.session_id && order.session_id!==snap.id)) fail('订单回调绑定不匹配');
    const session = await (await verifiedPlatform()).checkout.sessions.retrieve(snap.id);
    if(session.id!==snap.id || !validSession(session,order) || session.expires_at!==Number(order.expires_at)) fail('订单回调绑定不匹配');
    // Recover a missing local Session binding only from a signed event plus a platform API read.
    if(!order.session_id) {
      atomic(db,()=>{
        db.run("UPDATE platform_payment_orders SET session_id=? WHERE order_id=? AND inventory_state='reserved' AND expires_at=? AND (session_id IS NULL OR session_id=?)",[session.id,String(order.order_id),session.expires_at,session.id]);
        if(db.getRowsModified()!==1) fail('未找到有效的库存预留及支付请求');
      });
    }
    const result = await applyPlatformSession(session,{...order,session_id:session.id},event.type,event.id);
    // Cost reconciliation is independent from payment success; retries are safe.
    if(result==='processed' && session.payment_status==='paid') {
      try { await reconcilePlatformOrder(String(order.order_id)); } catch { /* display pending; settlement fails closed */ }
    }
    return result;
  }
  if(event.type==='transfer.reversed') {
    const snapshot = event.data.object as Stripe.Transfer;
    const request = queryOne(db,'SELECT * FROM platform_settlement_transfers WHERE transfer_id=?',[snapshot.id]);
    if(!request) return 'ignored';
    await locked('platform-transfer',async()=>recordTransfer(await (await verifiedPlatform()).transfers.retrieve(snapshot.id),request));
    db.run('INSERT OR IGNORE INTO platform_payment_events VALUES (?,?,?,?)',[event.id,String(request.order_id),event.type,new Date().toISOString()]); persistDatabase(db);
    return 'processed';
  }
  if(event.type==='charge.refunded'||event.type==='charge.dispute.created'||event.type==='charge.dispute.closed'||event.type==='charge.updated'||event.type==='refund.created'||event.type==='refund.updated') {
    const obj = event.data.object as unknown as {id:string;charge?:string|Stripe.Charge};
    const chargeId = event.type.startsWith('charge.dispute.') || event.type.startsWith('refund.') ? objectId(obj.charge) : obj.id;
    const row = queryOne(db,'SELECT order_id FROM platform_payment_orders WHERE charge_id=?',[chargeId||'']);
    if(!row) return 'ignored';
    await reconcilePlatformOrder(String(row.order_id));
    db.run('INSERT OR IGNORE INTO platform_payment_events VALUES (?,?,?,?)',[event.id,String(row.order_id),event.type,new Date().toISOString()]); persistDatabase(db);
    return 'processed';
  }
  return 'ignored';
}
export async function reconcilePlatformOrder(orderId: string) {
  return locked(`reconcile:${orderId}`, () => reconcileFromStripe(orderId));
}
async function reconcileFromStripe(orderId: string) {
  const order = await getPlatformOrder(orderId);
  if(!order||!order.charge_id) fail('订单尚未完成 Stripe 付款');
  const stripe = await verifiedPlatform();
  const charge = await stripe.charges.retrieve(String(order.charge_id),{expand:['balance_transaction']});
  if(charge.id!==order.charge_id || charge.livemode!==false) fail('付款归属或环境不匹配');
  const refunds = await stripe.refunds.list({charge:charge.id,limit:100});
  const refundInProgress = refunds.has_more || refunds.data.some(refund =>
    objectId(refund.charge)!==charge.id || !['succeeded','failed','canceled'].includes(refund.status || '')
  ) || refunds.data.filter(refund=>refund.status==='succeeded').reduce((sum,refund)=>sum+refund.amount,0)>charge.amount_refunded;
  const db = await getDatabase();
  const base = charge.livemode===false&&charge.paid&&charge.captured&&charge.status==='succeeded'&&charge.currency==='usd'&&charge.amount===Number(order.amount_cents)&&charge.amount_captured===Number(order.amount_cents)&&objectId(charge.payment_intent)===order.payment_intent_id&&objectId(charge.on_behalf_of)===order.connected_account_id&&!charge.application_fee_amount&&!charge.transfer_data&&charge.metadata?.order_id===orderId&&charge.metadata?.fewori_flow===PLATFORM_PAYMENT_FLOW;
  const tx = typeof charge.balance_transaction==='object' ? charge.balance_transaction : null;
  const costMatched = tx && tx.currency==='usd'&&tx.amount===Number(order.amount_cents)&&objectId(tx.source)===charge.id&&tx.net===tx.amount-tx.fee&&Number.isSafeInteger(tx.fee)&&tx.fee>=0&&tx.fee_details.every(d=>d.currency==='usd'&&d.type==='stripe_fee')&&tx.fee_details.reduce((n,d)=>n+d.amount,0)===tx.fee;
  const net = costMatched ? Number(order.amount_cents)-tx!.fee-Number(order.service_fee_cents) : null;
  const result = !base ? 'mismatch' : !tx ? 'pending' : costMatched && net!==null && net>=0 ? 'matched' : 'mismatch';
  atomic(db,()=>{
    const fresh = queryOne(db,'SELECT * FROM platform_payment_orders WHERE order_id=?',[orderId]);
    if(!fresh||fresh.charge_id!==charge.id) fail('付款归属已变化');
    // Stripe corrections require a new ledger adjustment rather than editing an old entry.
    if(result==='matched' && fresh.processing_fee_cents!=null && Number(fresh.processing_fee_cents)!==tx!.fee) {
      db.run("UPDATE platform_payment_orders SET reconciliation_status='mismatch' WHERE order_id=?",[orderId]); return;
    }
    db.run(`UPDATE platform_payment_orders SET reconciliation_status=?,balance_transaction_id=?,processing_fee_cents=?,net_cents=?,available_on=?,refunded_cents=?,refund_in_progress=?,disputed=?,risk_checked_at=? WHERE order_id=?`,[result,tx?.id||null,base&&costMatched?tx!.fee:null,result==='matched'?net:null,tx?.status==='available'?tx.available_on:null,charge.amount_refunded||0,refundInProgress?1:0,charge.disputed?1:0,new Date().toISOString(),orderId]);
    if(result==='matched') {
      ledger(db,orderId,'processing_fee',-tx!.fee,tx!.id);
      db.run('UPDATE orders SET payment_fee_cents=?,merchant_net_cents=? WHERE id=?',[tx!.fee,net!,orderId]);
    }
    if((charge.amount_refunded||0)>Number(fresh.refunded_cents||0)) ledger(db,orderId,'refund',-((charge.amount_refunded||0)-Number(fresh.refunded_cents||0)),`refund-total-${charge.amount_refunded}`);
  });
  return result;
}
export function settlementState(o: Record<string,unknown>, now=Date.now()) {
  if(o.transfer_status==='transferred') return Number(o.reversed_cents||0)>0 ? '已转账·部分撤销' : '已转入子账户';
  if(o.transfer_status==='reversed') return '转账已撤销';
  if(o.transfer_status) return o.transfer_status==='mismatch'?'转账异常':'转账结果待核对';
  if(o.status!=='paid') return '待付款/已关闭';
  if(o.manual_hold||Number(o.refunded_cents)>0||Number(o.refund_in_progress)>0||Number(o.disputed)>0||o.merchant_status!=='active') return '冻结/异常';
  if(o.reconciliation_status==='mismatch') return '对账异常';
  if(o.reconciliation_status!=='matched'||o.net_cents==null) return '费用待核对';
  if(Number(o.net_cents)===0) return '无可转账净额';
  if(!o.confirmed_at) return '待确认收货';
  const due = Date.parse(String(o.settlement_available_at||''));
  if(!Number.isFinite(due)||!Number.isFinite(Date.parse(String(o.confirmed_at)))||due<Date.parse(String(o.confirmed_at))+20*86400000) return '日期待核对';
  if(due>now) return '20天账期内';
  if(!o.available_on||Number(o.available_on)*1000>now) return 'Stripe资金待可用';
  return '可结算';
}
export async function setPlatformHold(orderId: string, adminId: string, hold: boolean, reason: string) {
  const order = await getPlatformOrder(orderId);
  if(!order||reason.trim().length<2) fail('请填写冻结/解除原因');
  const db = await getDatabase();
  if(!queryOne(db,'SELECT id FROM admin_users WHERE id=?',[adminId])) fail('无效管理员');
  atomic(db,()=>{db.run('UPDATE platform_payment_orders SET manual_hold=? WHERE order_id=?',[hold?reason.trim():null,orderId]);audit(db,String(order.merchant_id),adminId,hold?'hold':'release_hold',String(order.manual_hold||''),hold?reason.trim():null,reason.trim(),orderId);});
}
function validTransfer(t: Stripe.Transfer, request: Record<string,unknown>) {
  return t.livemode===false&&t.currency==='usd'&&t.amount===Number(request.amount_cents)&&objectId(t.destination)===request.destination&&objectId(t.source_transaction)===request.source_charge&&t.transfer_group===request.transfer_group&&t.metadata?.fewori_flow===PLATFORM_PAYMENT_FLOW&&t.metadata?.order_id===request.order_id;
}
async function recordTransfer(t: Stripe.Transfer, request: Record<string,unknown>) {
  const db = await getDatabase();
  const valid = validTransfer(t,request);
  atomic(db,()=>{
    const current = queryOne(db,'SELECT reversed_cents FROM platform_settlement_transfers WHERE order_id=?',[String(request.order_id)]);
    db.run('UPDATE platform_settlement_transfers SET transfer_id=?,status=?,reversed_cents=?,updated_at=? WHERE order_id=?',[valid?t.id:null,valid?(t.reversed?'reversed':'transferred'):'mismatch',valid?t.amount_reversed:0,new Date().toISOString(),String(request.order_id)]);
    if(valid) ledger(db,String(request.order_id),'transfer',-t.amount,t.id);
    if(valid && t.amount_reversed>Number(current?.reversed_cents||0)) ledger(db,String(request.order_id),'transfer_reversal',t.amount_reversed-Number(current?.reversed_cents||0),`${t.id}-${t.amount_reversed}`);
  });
  if(!valid) fail('Stripe 转账结果不匹配，已阻断后续结算');
  return t.id;
}
export async function settlePlatformOrder(orderId: string, adminId: string, mode: 'create' | 'verify' = 'create', confirmedAmount?: number) {
  if (merchantDirectEnabled() && mode === 'create') fail('平台代收结算已暂停，不会创建新的转账');
  return locked('platform-transfer',async()=>{
    const stripe = await verifiedPlatform();
    const db = await getDatabase();
    if(!queryOne(db,'SELECT id FROM admin_users WHERE id=?',[adminId])) fail('无效管理员');
    let request = queryOne(db,'SELECT * FROM platform_settlement_transfers WHERE order_id=?',[orderId]);
    if(request?.status==='mismatch') fail('该结算已存在异常，只允许人工核对，不允许重建');
    if(request?.transfer_id) return recordTransfer(await stripe.transfers.retrieve(String(request.transfer_id)),request);
    // Unknown outcomes may be reconciled, but a status-check button must never send money.
    if(request) {
      const found = await stripe.transfers.list({transfer_group:String(request.transfer_group),destination:String(request.destination),limit:100});
      if(found.has_more) fail('历史转账过多，需人工核对');
      const matches = found.data.filter(t=>t.metadata?.order_id===orderId);
      if(matches.length>1) fail('同一订单存在多个转账，请人工核对');
      if(matches.length===1) return recordTransfer(matches[0],request);
      fail('Stripe 暂未查到这笔转账；请在沙箱核对原请求，不会自动重发');
    }
    if(mode==='verify') fail('尚无结算请求，不会创建转账');
    await reconcilePlatformOrder(orderId);
    let order = await getPlatformOrder(orderId);
    if(!order) fail('订单不存在');
    // Treat the persisted outstanding request separately from business eligibility.
    const check = {...order,transfer_status:null};
    if(settlementState(check)!=='可结算'||Number(order.net_cents)<=0) fail('订单未满足结算条件');
    await verifiedMerchant(String(order.merchant_id),String(order.connected_account_id));
    const balance = await stripe.balance.retrieve();
    if(balance.livemode!==false||balance.available.filter(x=>x.currency==='usd').reduce((n,x)=>n+x.amount,0)<Number(order.net_cents)) fail('Fewori 可用 USD 余额不足');
    order = (await getPlatformOrder(orderId))!;
    const finalNet = Number(order.net_cents);
    const availableUsd = balance.available.filter(x=>x.currency==='usd').reduce((n,x)=>n+x.amount,0);
    if(settlementState(order)!=='可结算'||!Number.isSafeInteger(finalNet)||finalNet<=0||finalNet>availableUsd) fail('订单状态或可用金额已变化');
    if(confirmedAmount!==undefined && finalNet!==confirmedAmount) fail('净额已变化，请刷新后重新确认结算');
    if(!request) {
      atomic(db,()=>{
        if(queryOne(db,'SELECT order_id FROM platform_settlement_transfers WHERE order_id=?',[orderId])) fail('该订单已有结算请求');
        const now = new Date().toISOString();
        db.run(`INSERT INTO platform_settlement_transfers (order_id,request_key,amount_cents,destination,source_charge,transfer_group,requested_at,status,admin_id,updated_at) VALUES (?,?,?,?,?,?,?,'requesting',?,?)`,[orderId,`settle-${orderId}`,Number(order!.net_cents),String(order!.connected_account_id),String(order!.charge_id),orderId,now,adminId,now]);
        audit(db,String(order!.merchant_id),adminId,'settlement_request',null,String(order!.net_cents),'管理员审核发起沙箱 Transfer；不是银行到账',orderId);
      });
      request = queryOne(db,'SELECT * FROM platform_settlement_transfers WHERE order_id=?',[orderId])!;
    }
    try {
      const transfer = await stripe.transfers.create({amount:Number(request.amount_cents),currency:'usd',destination:String(request.destination),source_transaction:String(request.source_charge),transfer_group:String(request.transfer_group),metadata:{fewori_flow:PLATFORM_PAYMENT_FLOW,order_id:orderId}},{idempotencyKey:String(request.request_key)});
      return await recordTransfer(transfer,request);
    } catch(error) {
      db.run("UPDATE platform_settlement_transfers SET status='unknown',updated_at=? WHERE order_id=? AND transfer_id IS NULL AND status!='mismatch'",[new Date().toISOString(),orderId]);persistDatabase(db);throw error;
    }
  });
}
export async function listPlatformOrders(merchantId?: string) {
  if(!platformPaymentsEnabled()) return [];
  const db = await getDatabase();
  const rows = queryAll(db,`SELECT p.*,o.order_number,o.public_token,o.product_title,o.status,o.fulfillment_status,o.confirmed_at,o.settlement_available_at,m.name AS merchant_name,m.status AS merchant_status,t.transfer_id,t.status AS transfer_status,t.amount_cents AS transfer_amount_cents,t.reversed_cents FROM platform_payment_orders p JOIN orders o ON o.id=p.order_id JOIN merchants m ON m.id=p.merchant_id LEFT JOIN platform_settlement_transfers t ON t.order_id=p.order_id WHERE (?='' OR p.merchant_id=?) ORDER BY o.created_at DESC LIMIT 200`,[merchantId||'',merchantId||'']);
  return rows;
}
export async function listPlatformLedger(merchantId?: string) {
  if(!platformPaymentsEnabled()) return [];
  return queryAll(await getDatabase(),`SELECT l.*,o.order_number,m.name AS merchant_name FROM platform_payment_ledger l JOIN platform_payment_orders p ON p.order_id=l.order_id JOIN orders o ON o.id=l.order_id JOIN merchants m ON m.id=p.merchant_id WHERE (?='' OR p.merchant_id=?) ORDER BY l.created_at DESC LIMIT 100`,[merchantId||'',merchantId||'']);
}
export async function listPlatformAudits(merchantId?: string) {
  if(!platformPaymentsEnabled()) return [];
  return queryAll(await getDatabase(),'SELECT * FROM platform_payment_audits WHERE (?=\'\' OR merchant_id=?) ORDER BY created_at DESC LIMIT 30',[merchantId||'',merchantId||'']);
}
