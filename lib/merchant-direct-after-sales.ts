import { randomUUID } from 'node:crypto';
import type Stripe from 'stripe';
import { getDatabase, persistDatabase, queryAll, queryOne, type Database } from './db';
import { MERCHANT_DIRECT_FLOW } from './merchant-direct-config';
import { getStripe } from './stripe';
import { SANDBOX_CHECKOUT_PLATFORM_ID } from './stripe-sandbox-checkout-config';
import { assertStripeSandboxConfiguration, logStripeSandboxError } from './stripe-sandbox';
import { DirectPaymentError, getMerchantDirectOrder } from './merchant-direct-payments';

export class AfterSaleError extends Error {}
function fail(message: string): never { throw new AfterSaleError(message); }

const locks = globalThis as typeof globalThis & { morrowMerchantDirectLocks?: Map<string, Promise<unknown>> };
async function locked<T>(orderId: string, run: () => Promise<T>) {
  const map = locks.morrowMerchantDirectLocks ??= new Map();
  const next = (map.get(orderId) ?? Promise.resolve()).catch(() => {}).then(run);
  map.set(orderId, next);
  try { return await next; } finally { if (map.get(orderId) === next) map.delete(orderId); }
}

function atomic(db: Database, run: () => void) {
  db.run('BEGIN');
  try { run(); db.run('COMMIT'); } catch (error) { db.run('ROLLBACK'); throw error; }
  persistDatabase(db);
}

async function stripeForDirect() {
  assertStripeSandboxConfiguration();
  const stripe = getStripe();
  if ((await stripe.accounts.retrieve()).id !== SANDBOX_CHECKOUT_PLATFORM_ID) fail('Stripe 测试配置与 Morrow 沙箱不匹配。');
  return stripe;
}

const objId = (value: string | { id: string } | null | undefined) =>
  typeof value === 'string' ? value : value?.id;

export type AfterSaleKind = 'refund' | 'return';
export type AfterSaleStatus = 'requested' | 'approved_waiting_stripe' | 'rejected' | 'closed';

export type AfterSaleRequest = {
  id: string;
  orderId: string;
  merchantId: string;
  kind: AfterSaleKind;
  amountCents: number;
  currency: string;
  reason: string;
  status: AfterSaleStatus;
  decisionBy: 'merchant' | 'admin' | null;
  decisionActorId: string | null;
  decisionReason: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

function mapAfterSale(row: Record<string, unknown>): AfterSaleRequest {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    merchantId: String(row.merchant_id),
    kind: String(row.kind) as AfterSaleKind,
    amountCents: Number(row.amount_cents),
    currency: String(row.currency || 'usd'),
    reason: String(row.reason),
    status: String(row.status) as AfterSaleStatus,
    decisionBy: row.decision_by ? String(row.decision_by) as 'merchant' | 'admin' : null,
    decisionActorId: row.decision_actor_id ? String(row.decision_actor_id) : null,
    decisionReason: row.decision_reason ? String(row.decision_reason) : null,
    decidedAt: row.decided_at ? String(row.decided_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function insertMerchantNotice(
  db: Database,
  input: { merchantId: string; productId: string | null; type: string; title: string; body: string; link: string }
) {
  db.run(`
    INSERT INTO merchant_notifications (
      id, merchant_id, product_id, type, title, body, link, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    `ntf_${randomUUID().replaceAll('-', '').slice(0, 20)}`,
    input.merchantId,
    input.productId,
    input.type,
    input.title,
    input.body,
    input.link,
    new Date().toISOString()
  ]);
}

function insertBuyerNotice(
  db: Database,
  input: { buyerId: string; orderId: string; type: string; title: string; body: string; link: string }
) {
  db.run(`
    INSERT INTO buyer_notifications (
      id, buyer_id, order_id, type, title, body, link, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    `bnt_${randomUUID().replaceAll('-', '').slice(0, 20)}`,
    input.buyerId,
    input.orderId,
    input.type,
    input.title,
    input.body,
    input.link,
    new Date().toISOString()
  ]);
}

function appendAfterSaleEvent(
  db: Database,
  input: {
    afterSaleId: string;
    orderId: string;
    actorRole: string;
    actorId?: string | null;
    action: string;
    note?: string | null;
  }
) {
  db.run(`
    INSERT INTO sandbox_direct_after_sale_events (
      id, after_sale_id, order_id, actor_role, actor_id, action, note, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    `ase_${randomUUID().replaceAll('-', '').slice(0, 20)}`,
    input.afterSaleId,
    input.orderId,
    input.actorRole,
    input.actorId || null,
    input.action,
    input.note || null,
    new Date().toISOString()
  ]);
}

export function afterSaleStatusLabel(request: AfterSaleRequest, orderStatus: string, refundedCents: number, amountCents: number) {
  if (orderStatus === 'refunded' || (refundedCents > 0 && refundedCents >= amountCents)) return '已退款';
  if (request.status === 'requested') {
    return request.kind === 'return' ? '已申请退货' : '已申请退款';
  }
  // Approved but Stripe not yet covering this request — never show as 已退款.
  if (request.status === 'approved_waiting_stripe') {
    if (refundedCents > 0 && refundedCents < amountCents && refundedCents >= request.amountCents) {
      return `已部分退款（${(refundedCents / 100).toFixed(2)} USD）`;
    }
    return '商家已同意，等待商家在 Stripe 退款';
  }
  if (request.status === 'rejected') {
    return request.decisionReason ? `已拒绝（${request.decisionReason}）` : '已拒绝';
  }
  if (refundedCents > 0 && refundedCents < amountCents) {
    return `已部分退款（${(refundedCents / 100).toFixed(2)} USD）`;
  }
  return '售后已关闭';
}

export async function listAfterSalesForOrder(orderId: string) {
  const db = await getDatabase();
  return queryAll(db, `
    SELECT * FROM sandbox_direct_after_sales WHERE order_id = ? ORDER BY created_at DESC
  `, [orderId]).map(mapAfterSale);
}

export async function getOpenAfterSale(orderId: string) {
  const db = await getDatabase();
  const row = queryOne(db, `
    SELECT * FROM sandbox_direct_after_sales
    WHERE order_id = ? AND status IN ('requested', 'approved_waiting_stripe')
    ORDER BY created_at DESC LIMIT 1
  `, [orderId]);
  return row ? mapAfterSale(row) : null;
}

type OrderGate = {
  id: string;
  merchantId: string;
  productId: string;
  buyerId: string | null;
  publicToken: string;
  orderNumber: string;
  status: string;
  fulfillmentStatus: string;
  confirmedAt: string | null;
  totalCents: number;
  currency: string;
};

async function loadDirectPaidOrder(orderId: string): Promise<{ order: OrderGate; direct: Record<string, unknown> }> {
  const db = await getDatabase();
  const order = queryOne(db, `SELECT * FROM orders WHERE id = ? LIMIT 1`, [orderId]);
  const direct = await getMerchantDirectOrder(orderId);
  if (!order || !direct) fail('当前订单不是商家直收订单');
  if (String(order.currency) !== 'USD') fail('仅 USD 商家直收订单支持此售后');
  return {
    order: {
      id: String(order.id),
      merchantId: String(order.merchant_id),
      productId: String(order.product_id),
      buyerId: order.buyer_id ? String(order.buyer_id) : null,
      publicToken: String(order.public_token),
      orderNumber: String(order.order_number),
      status: String(order.status),
      fulfillmentStatus: String(order.fulfillment_status || 'unfulfilled'),
      confirmedAt: order.confirmed_at ? String(order.confirmed_at) : null,
      totalCents: Number(order.total_cents),
      currency: String(order.currency)
    },
    direct
  };
}

function assertBuyerAccess(order: OrderGate, access: { token?: string; buyerId?: string | null }) {
  if (access.token && access.token === order.publicToken) return;
  if (access.buyerId && order.buyerId && access.buyerId === order.buyerId) return;
  fail('无权操作此订单的售后');
}

export async function applyDirectRefundRequest(input: {
  orderId: string;
  amountCents: number;
  reason: string;
  token?: string;
  buyerId?: string | null;
  kind?: AfterSaleKind;
}): Promise<{ ok: true; requestId: string } | { ok: false; error: string }> {
  try {
    const reason = input.reason.trim();
    if (reason.length < 2) return { ok: false, error: '请填写退款原因' };
    if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) {
      return { ok: false, error: '退款金额无效' };
    }
    const kind = input.kind || 'refund';
    const { order, direct } = await loadDirectPaidOrder(input.orderId);
    assertBuyerAccess(order, input);
    if (order.status !== 'paid' && order.status !== 'refunded') {
      return { ok: false, error: '只有已付款订单可以申请售后' };
    }
    if (order.status === 'refunded') return { ok: false, error: '订单已全额退款' };

    if (kind === 'refund') {
      if (order.fulfillmentStatus === 'fulfilled') {
        return { ok: false, error: '已发货订单请申请退货，而不是直接退款' };
      }
    } else {
      if (order.fulfillmentStatus !== 'fulfilled') {
        return { ok: false, error: '未发货订单请申请退款' };
      }
    }

    const already = Number(direct.refunded_cents || 0);
    const remaining = order.totalCents - already;
    if (input.amountCents > remaining) {
      return { ok: false, error: `累计退款不能超过实付金额，当前最多可申请 ${(remaining / 100).toFixed(2)} USD` };
    }

    const db = await getDatabase();
    const open = queryOne(db, `
      SELECT id FROM sandbox_direct_after_sales
      WHERE order_id = ? AND status IN ('requested', 'approved_waiting_stripe') LIMIT 1
    `, [order.id]);
    if (open) return { ok: false, error: '已有进行中的售后申请' };

    const id = `asr_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
    const now = new Date().toISOString();
    atomic(db, () => {
      db.run(`
        INSERT INTO sandbox_direct_after_sales (
          id, order_id, merchant_id, kind, amount_cents, currency, reason, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'usd', ?, 'requested', ?, ?)
      `, [id, order.id, order.merchantId, kind, input.amountCents, reason, now, now]);
      appendAfterSaleEvent(db, {
        afterSaleId: id,
        orderId: order.id,
        actorRole: 'buyer',
        actorId: input.buyerId || null,
        action: 'request',
        note: reason
      });
      insertMerchantNotice(db, {
        merchantId: order.merchantId,
        productId: order.productId,
        type: kind === 'return' ? 'return_requested' : 'refund_requested',
        title: kind === 'return' ? '买家申请退货' : '买家申请退款',
        body: `订单 ${order.orderNumber}：${reason}`,
        link: `/merchant/orders/${order.id}`
      });
      if (order.buyerId) {
        insertBuyerNotice(db, {
          buyerId: order.buyerId,
          orderId: order.id,
          type: kind === 'return' ? 'return_requested' : 'refund_requested',
          title: kind === 'return' ? '已提交退货申请' : '已提交退款申请',
          body: `订单 ${order.orderNumber} 的售后申请已提交，等待商家处理。`,
          link: `/order/${order.publicToken}`
        });
      }
    });
    return { ok: true, requestId: id };
  } catch (error) {
    if (error instanceof AfterSaleError || error instanceof DirectPaymentError) {
      return { ok: false, error: error.message };
    }
    logStripeSandboxError('direct_after_sale_request', error);
    return { ok: false, error: '提交售后申请失败，请稍后重试' };
  }
}

export async function decideDirectAfterSale(input: {
  requestId: string;
  approve: boolean;
  reason?: string;
  actor: { role: 'merchant' | 'admin'; id: string; merchantId?: string };
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const db = await getDatabase();
    const row = queryOne(db, `SELECT * FROM sandbox_direct_after_sales WHERE id = ? LIMIT 1`, [input.requestId]);
    if (!row) return { ok: false, error: '没有找到售后申请' };
    const request = mapAfterSale(row);
    if (input.actor.role === 'merchant') {
      if (!input.actor.merchantId || input.actor.merchantId !== request.merchantId) {
        return { ok: false, error: '只能处理自己的订单售后' };
      }
    }
    if (request.status !== 'requested') return { ok: false, error: '当前售后状态不能再次处理' };

    const rejectReason = (input.reason || '').trim();
    if (!input.approve && rejectReason.length < 2) {
      return { ok: false, error: '拒绝时请填写原因' };
    }

    const { order } = await loadDirectPaidOrder(request.orderId);
    const now = new Date().toISOString();
    const nextStatus: AfterSaleStatus = input.approve ? 'approved_waiting_stripe' : 'rejected';

    atomic(db, () => {
      db.run(`
        UPDATE sandbox_direct_after_sales
        SET status = ?, decision_by = ?, decision_actor_id = ?, decision_reason = ?, decided_at = ?, updated_at = ?
        WHERE id = ? AND status = 'requested'
      `, [
        nextStatus,
        input.actor.role,
        input.actor.id,
        input.approve ? (rejectReason || null) : rejectReason,
        now,
        now,
        request.id
      ]);
      if (db.getRowsModified() !== 1) fail('售后状态已变化');
      appendAfterSaleEvent(db, {
        afterSaleId: request.id,
        orderId: request.orderId,
        actorRole: input.actor.role,
        actorId: input.actor.id,
        action: input.approve ? 'approve' : 'reject',
        note: input.approve ? (rejectReason || '同意售后，等待商家在 Stripe 后台退款') : rejectReason
      });
      insertMerchantNotice(db, {
        merchantId: order.merchantId,
        productId: order.productId,
        type: input.approve ? 'refund_approved' : 'refund_rejected',
        title: input.approve
          ? (input.actor.role === 'admin' ? '平台已代为同意售后' : '你已同意售后')
          : (input.actor.role === 'admin' ? '平台已代为拒绝售后' : '你已拒绝售后'),
        body: input.approve
          ? `订单 ${order.orderNumber}：请到 Stripe 后台完成退款，再回到 Morrow 刷新退款状态。`
          : `订单 ${order.orderNumber}：${rejectReason}`,
        link: `/merchant/orders/${order.id}`
      });
      if (order.buyerId) {
        insertBuyerNotice(db, {
          buyerId: order.buyerId,
          orderId: order.id,
          type: input.approve ? 'refund_approved' : 'refund_rejected',
          title: input.approve ? '商家已同意，等待 Stripe 退款' : '售后申请已拒绝',
          body: input.approve
            ? `订单 ${order.orderNumber} 已同意退款。商家需在 Stripe 后台退款后才会变为已退款。`
            : `订单 ${order.orderNumber}：${rejectReason}`,
          link: `/order/${order.publicToken}`
        });
      }
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof AfterSaleError) return { ok: false, error: error.message };
    logStripeSandboxError('direct_after_sale_decide', error);
    return { ok: false, error: '处理售后失败，请稍后重试' };
  }
}

/**
 * Scheme A: never create a Stripe refund from Morrow.
 * Re-read the bound charge on the connected account and sync refunded_cents / fees.
 * Only mark the local order refunded after Stripe confirms a full refund.
 */
export async function syncMerchantDirectRefundFromStripe(
  orderId: string,
  event?: Stripe.Event
): Promise<'refunded' | 'partial' | 'none' | 'pending_fee' | 'not_applicable'> {
  if (process.env.MORROW_STRIPE_SANDBOX !== '1') return 'not_applicable';
  return locked(orderId, async () => {
    const db = await getDatabase();
    const direct = queryOne(db, `
      SELECT d.*, o.status AS order_status, o.product_id, o.quantity, o.fulfillment_status, o.buyer_id,
             o.public_token, o.order_number, o.total_cents
      FROM sandbox_merchant_direct_orders d
      JOIN orders o ON o.id = d.order_id AND o.merchant_id = d.merchant_id AND o.currency = 'USD'
      WHERE d.order_id = ?
    `, [orderId]);
    if (!direct) return 'not_applicable';
    if (!direct.charge_id || !direct.payment_intent_id) return 'not_applicable';
    if (event && queryOne(db, 'SELECT event_id FROM sandbox_merchant_direct_events WHERE event_id=?', [event.id])) {
      return Number(direct.refunded_cents || 0) >= Number(direct.amount_cents) ? 'refunded'
        : Number(direct.refunded_cents || 0) > 0 ? 'partial' : 'none';
    }

    const stripe = await stripeForDirect();
    const opts = { stripeAccount: String(direct.stripe_account_id) };
    const charge = await stripe.charges.retrieve(String(direct.charge_id), { expand: ['balance_transaction'] }, opts);
    if (
      charge.id !== direct.charge_id
      || charge.livemode !== false
      || charge.currency !== 'usd'
      || charge.amount !== Number(direct.amount_cents)
      || objId(charge.payment_intent) !== direct.payment_intent_id
      || charge.metadata?.morrow_flow !== MERCHANT_DIRECT_FLOW
      || charge.metadata?.order_id !== orderId
    ) {
      fail('无法核验 Stripe 付款归属');
    }

    const refunds = await stripe.refunds.list({ charge: charge.id, limit: 100 }, opts);
    const refundInProgress = refunds.has_more || refunds.data.some(refund =>
      objId(refund.charge) !== charge.id || !['succeeded', 'failed', 'canceled'].includes(refund.status || '')
    );
    const succeededRefunded = refunds.data
      .filter(refund => refund.status === 'succeeded' && objId(refund.charge) === charge.id)
      .reduce((sum, refund) => sum + refund.amount, 0);
    if (succeededRefunded > (charge.amount_refunded || 0) || (charge.amount_refunded || 0) > Number(direct.amount_cents)) {
      fail('Stripe 退款累计异常，需人工核对');
    }
    const refundedCents = charge.amount_refunded || 0;
    const tx = typeof charge.balance_transaction === 'object' && charge.balance_transaction
      ? charge.balance_transaction
      : null;
    const feeMatched = Boolean(
      tx
      && tx.currency === 'usd'
      && tx.amount === Number(direct.amount_cents)
      && objId(tx.source) === charge.id
      && tx.net === tx.amount - tx.fee
      && Number.isSafeInteger(tx.fee)
      && tx.fee >= 0
    );
    const now = new Date().toISOString();
    const fullyRefunded = refundedCents >= Number(direct.amount_cents) && !refundInProgress;
    const unshipped = String(direct.fulfillment_status || 'unfulfilled') !== 'fulfilled';

    atomic(db, () => {
      const fresh = queryOne(db, 'SELECT * FROM sandbox_merchant_direct_orders WHERE order_id=?', [orderId]);
      if (!fresh || fresh.charge_id !== charge.id) fail('付款绑定已变化');

      // Fees: never invent zero. Missing/failed fee read stays null → UI shows 待核对.
      const processingFee = feeMatched ? tx!.fee : null;
      const net = feeMatched ? Number(direct.amount_cents) - tx!.fee - refundedCents : null;
      const reconciliationStatus = !feeMatched ? 'pending' : 'matched';

      db.run(`
        UPDATE sandbox_merchant_direct_orders
        SET refunded_cents = ?,
            balance_transaction_id = COALESCE(?, balance_transaction_id),
            processing_fee_cents = CASE WHEN ? IS NOT NULL THEN ? ELSE processing_fee_cents END,
            net_cents = ?,
            reconciliation_status = ?,
            fee_checked_at = ?
        WHERE order_id = ?
      `, [
        refundedCents,
        tx?.id || null,
        processingFee,
        processingFee,
        net,
        reconciliationStatus,
        now,
        orderId
      ]);

      if (fullyRefunded) {
        db.run(`
          UPDATE orders SET status = 'refunded', updated_at = ?
          WHERE id = ? AND status IN ('paid', 'refunded') AND currency = 'USD'
        `, [now, orderId]);

        // Full refund + still unshipped → restore stock once.
        if (unshipped && !fresh.inventory_restored_at && String(fresh.inventory_state) === 'consumed') {
          db.run('UPDATE products SET stock = stock + ? WHERE id = ? AND merchant_id = ?', [
            Number(direct.quantity),
            String(direct.product_id),
            String(direct.merchant_id)
          ]);
          if (db.getRowsModified() !== 1) fail('无法加回库存');
          db.run(`
            UPDATE sandbox_merchant_direct_orders
            SET inventory_restored_at = ?, inventory_state = 'released'
            WHERE order_id = ? AND inventory_restored_at IS NULL AND inventory_state = 'consumed'
          `, [now, orderId]);
          if (db.getRowsModified() !== 1) fail('库存加回记录失败');
        }

        db.run(`
          UPDATE sandbox_direct_after_sales
          SET status = 'closed', updated_at = ?
          WHERE order_id = ? AND status IN ('requested', 'approved_waiting_stripe')
        `, [now, orderId]);
      } else if (refundedCents > 0) {
        // Partial Stripe refund covering an approved request: close it so UI is not stuck on “等待 Stripe 退款”.
        // Still never mark the order refunded until Stripe confirms a full refund.
        db.run(`
          UPDATE sandbox_direct_after_sales
          SET status = 'closed', updated_at = ?
          WHERE order_id = ? AND status = 'approved_waiting_stripe' AND amount_cents <= ?
        `, [now, orderId, refundedCents]);
      }

      if (event) {
        db.run('INSERT INTO sandbox_merchant_direct_events VALUES (?,?,?,?)', [
          event.id, orderId, event.type, now
        ]);
      }

      // Buyer/merchant notices when refund amount newly increases.
      if (refundedCents > Number(fresh.refunded_cents || 0)) {
        const title = fullyRefunded ? '退款已到账（Stripe）' : 'Stripe 已登记部分退款';
        const body = fullyRefunded
          ? `订单 ${direct.order_number} 已在 Stripe 全额退款，Morrow 已同步为已退款。`
          : `订单 ${direct.order_number} 已退 ${(refundedCents / 100).toFixed(2)} USD（累计）。`;
        insertMerchantNotice(db, {
          merchantId: String(direct.merchant_id),
          productId: String(direct.product_id),
          type: 'refund_synced',
          title,
          body,
          link: `/merchant/orders/${orderId}`
        });
        if (direct.buyer_id) {
          insertBuyerNotice(db, {
            buyerId: String(direct.buyer_id),
            orderId,
            type: 'refund_synced',
            title,
            body,
            link: `/order/${String(direct.public_token)}`
          });
        }
      }
    });

    if (fullyRefunded) return 'refunded';
    if (refundedCents > 0) return 'partial';
    if (!feeMatched) return 'pending_fee';
    return 'none';
  });
}

export async function refreshMerchantDirectRefundForMerchant(orderId: string, merchantId: string) {
  const row = await getMerchantDirectOrder(orderId, merchantId);
  if (!row) return { ok: false as const, error: '没有找到这个商家直收订单' };
  try {
    const result = await syncMerchantDirectRefundFromStripe(orderId);
    return { ok: true as const, result };
  } catch (error) {
    logStripeSandboxError('merchant_direct_refund_refresh', error);
    return { ok: false as const, error: error instanceof Error ? error.message : '刷新退款状态失败' };
  }
}

export async function refreshMerchantDirectRefundForAdmin(orderId: string) {
  const row = await getMerchantDirectOrder(orderId);
  if (!row) return { ok: false as const, error: '没有找到这个商家直收订单' };
  try {
    const result = await syncMerchantDirectRefundFromStripe(orderId);
    return { ok: true as const, result };
  } catch (error) {
    logStripeSandboxError('admin_direct_refund_refresh', error);
    return { ok: false as const, error: error instanceof Error ? error.message : '刷新退款状态失败' };
  }
}

export async function applyMerchantDirectRefundEvent(event: Stripe.Event) {
  if (process.env.MORROW_STRIPE_SANDBOX !== '1' || event.livemode !== false) return 'ignored';
  if (!['charge.refunded', 'refund.updated', 'charge.updated'].includes(event.type)) return 'ignored';

  const db = await getDatabase();
  const obj = event.data.object as unknown as { id: string; charge?: string | Stripe.Charge; metadata?: Stripe.Metadata };
  let chargeId: string | undefined;
  let orderIdFromMeta: string | undefined;

  if (event.type === 'refund.updated') {
    chargeId = objId(obj.charge);
  } else {
    chargeId = obj.id;
    orderIdFromMeta = obj.metadata?.morrow_flow === MERCHANT_DIRECT_FLOW ? obj.metadata.order_id : undefined;
  }

  let row = chargeId
    ? queryOne(db, 'SELECT order_id, stripe_account_id FROM sandbox_merchant_direct_orders WHERE charge_id=?', [chargeId])
    : null;
  if (!row && orderIdFromMeta) {
    row = queryOne(db, 'SELECT order_id, stripe_account_id FROM sandbox_merchant_direct_orders WHERE order_id=?', [orderIdFromMeta]);
  }
  if (!row) return 'ignored';
  if (event.account && event.account !== row.stripe_account_id) fail('退款回调的商家账户不匹配');

  await syncMerchantDirectRefundFromStripe(String(row.order_id), event);
  return 'processed';
}

export async function reconcileMerchantDirectFees(orderId: string) {
  return syncMerchantDirectRefundFromStripe(orderId);
}

export type DirectReconciliationRow = {
  orderId: string;
  orderNumber: string;
  merchantId: string;
  merchantName: string;
  publicToken: string;
  amountCents: number;
  refundedCents: number;
  processingFeeCents: number | null;
  netCents: number | null;
  reconciliationStatus: 'pending' | 'matched' | 'mismatch';
  status: string;
  paidAt: string | null;
  feeCheckedAt: string | null;
  mismatch: boolean;
};

function mapRecon(row: Record<string, unknown>): DirectReconciliationRow {
  const processingFeeCents = row.processing_fee_cents == null ? null : Number(row.processing_fee_cents);
  const refundedCents = Number(row.refunded_cents || 0);
  const amountCents = Number(row.amount_cents);
  const netCents = row.net_cents == null
    ? (processingFeeCents == null ? null : amountCents - processingFeeCents - refundedCents)
    : Number(row.net_cents);
  const reconciliationStatus = String(row.reconciliation_status || 'pending') as DirectReconciliationRow['reconciliationStatus'];
  return {
    orderId: String(row.order_id),
    orderNumber: String(row.order_number),
    merchantId: String(row.merchant_id),
    merchantName: String(row.merchant_name || ''),
    publicToken: String(row.public_token),
    amountCents,
    refundedCents,
    processingFeeCents,
    netCents,
    reconciliationStatus,
    status: String(row.order_status),
    paidAt: row.paid_at ? String(row.paid_at) : null,
    feeCheckedAt: row.fee_checked_at ? String(row.fee_checked_at) : null,
    mismatch: reconciliationStatus === 'mismatch' || (reconciliationStatus === 'pending' && Boolean(row.charge_id))
  };
}

export async function listMerchantDirectReconciliation(merchantId?: string, orderNumber?: string) {
  const db = await getDatabase();
  const rows = queryAll(db, `
    SELECT d.order_id, d.merchant_id, d.amount_cents, d.refunded_cents, d.processing_fee_cents, d.net_cents,
           d.reconciliation_status, d.fee_checked_at, d.charge_id,
           o.order_number, o.public_token, o.status AS order_status, o.paid_at, m.name AS merchant_name
    FROM sandbox_merchant_direct_orders d
    JOIN orders o ON o.id = d.order_id AND o.merchant_id = d.merchant_id
    JOIN merchants m ON m.id = d.merchant_id
    WHERE d.charge_id IS NOT NULL
      AND (? = '' OR d.merchant_id = ?)
      AND (? = '' OR o.order_number = ? OR o.id = ?)
    ORDER BY o.paid_at DESC, d.created_at DESC
  `, [merchantId || '', merchantId || '', orderNumber || '', orderNumber || '', orderNumber || '']);
  return rows.map(mapRecon);
}

export function summarizeDirectReconciliation(rows: DirectReconciliationRow[]) {
  let gross = 0;
  let refunded = 0;
  let feesKnown = 0;
  let feesPending = 0;
  let netKnown = 0;
  let mismatchCount = 0;
  for (const row of rows) {
    gross += row.amountCents;
    refunded += row.refundedCents;
    if (row.processingFeeCents == null) feesPending += 1;
    else feesKnown += row.processingFeeCents;
    if (row.netCents == null) {
      // pending
    } else {
      netKnown += row.netCents;
    }
    if (row.mismatch || row.processingFeeCents == null) mismatchCount += 1;
  }
  return { gross, refunded, feesKnown, feesPending, netKnown, mismatchCount, count: rows.length };
}

export async function listShippingEdits(orderId: string) {
  const db = await getDatabase();
  return queryAll(db, `
    SELECT * FROM sandbox_direct_shipping_edits WHERE order_id = ? ORDER BY edited_at DESC
  `, [orderId]).map(row => ({
    id: String(row.id),
    previousCarrier: row.previous_carrier ? String(row.previous_carrier) : null,
    previousTracking: row.previous_tracking ? String(row.previous_tracking) : null,
    newCarrier: String(row.new_carrier),
    newTracking: String(row.new_tracking),
    editedAt: String(row.edited_at)
  }));
}

export async function updateDirectOrderShipping(input: {
  orderId: string;
  merchantId: string;
  carrier: string;
  trackingNumber: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const carrier = input.carrier.trim();
  const trackingNumber = input.trackingNumber.trim();
  if (!carrier || !trackingNumber) return { ok: false, error: '请填写物流公司和运单号' };

  const db = await getDatabase();
  const direct = await getMerchantDirectOrder(input.orderId, input.merchantId);
  if (!direct) return { ok: false, error: '仅 USD 商家直收订单支持修改物流' };

  const order = queryOne(db, `
    SELECT * FROM orders WHERE id = ? AND merchant_id = ? LIMIT 1
  `, [input.orderId, input.merchantId]);
  if (!order) return { ok: false, error: '没有找到这个订单' };
  if (String(order.status) !== 'paid') return { ok: false, error: '只有已付款订单可以修改物流' };
  if (String(order.fulfillment_status) !== 'fulfilled') return { ok: false, error: '订单尚未发货' };
  if (order.confirmed_at) return { ok: false, error: '买家已确认收货，不能再改物流' };

  const now = new Date().toISOString();
  atomic(db, () => {
    db.run(`
      INSERT INTO sandbox_direct_shipping_edits (
        id, order_id, merchant_id, previous_carrier, previous_tracking, new_carrier, new_tracking, edited_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      `sed_${randomUUID().replaceAll('-', '').slice(0, 20)}`,
      input.orderId,
      input.merchantId,
      order.carrier ? String(order.carrier) : null,
      order.tracking_number ? String(order.tracking_number) : null,
      carrier,
      trackingNumber,
      now
    ]);
    db.run(`
      UPDATE orders SET carrier = ?, tracking_number = ?, updated_at = ?
      WHERE id = ? AND merchant_id = ? AND fulfillment_status = 'fulfilled' AND confirmed_at IS NULL
    `, [carrier, trackingNumber, now, input.orderId, input.merchantId]);
    if (db.getRowsModified() !== 1) fail('物流更新失败，订单状态可能已变化');
  });
  return { ok: true };
}

/** Provisional default: auto-confirm USD merchant-direct orders 14 days after shipment. */
export const DIRECT_AUTO_CONFIRM_DAYS = 14;

export async function maybeAutoConfirmDirectOrder(token: string): Promise<boolean> {
  const db = await getDatabase();
  const order = queryOne(db, `SELECT * FROM orders WHERE public_token = ? LIMIT 1`, [token]);
  if (!order) return false;
  if (String(order.currency) !== 'USD') return false;
  if (order.confirmed_at) return false;
  if (String(order.status) !== 'paid') return false;
  if (String(order.fulfillment_status) !== 'fulfilled' || !order.shipped_at) return false;

  const direct = await getMerchantDirectOrder(String(order.id));
  if (!direct) return false;

  const shippedAt = Date.parse(String(order.shipped_at));
  if (!Number.isFinite(shippedAt)) return false;
  const due = shippedAt + DIRECT_AUTO_CONFIRM_DAYS * 24 * 60 * 60 * 1000;
  if (Date.now() < due) return false;

  const now = new Date().toISOString();
  // Direct orders: only fulfillment confirmation. Do not change settlement_available_at.
  db.run(`
    UPDATE orders
    SET confirmed_at = ?, updated_at = ?
    WHERE public_token = ? AND confirmed_at IS NULL AND status = 'paid' AND currency = 'USD'
  `, [now, now, token]);
  if (db.getRowsModified() !== 1) return false;
  persistDatabase(db);

  if (order.buyer_id) {
    insertBuyerNotice(db, {
      buyerId: String(order.buyer_id),
      orderId: String(order.id),
      type: 'auto_confirmed',
      title: '订单已自动确认收货',
      body: `订单 ${order.order_number} 已在发货 ${DIRECT_AUTO_CONFIRM_DAYS} 天后自动确认收货。`,
      link: `/order/${token}`
    });
    persistDatabase(db);
  }
  return true;
}

export async function notifyMerchantNewOrder(orderId: string) {
  const db = await getDatabase();
  const order = queryOne(db, 'SELECT * FROM orders WHERE id = ?', [orderId]);
  const direct = await getMerchantDirectOrder(orderId);
  if (!order || !direct) return;
  insertMerchantNotice(db, {
    merchantId: String(order.merchant_id),
    productId: String(order.product_id),
    type: 'order_created',
    title: '新订单',
    body: `订单 ${order.order_number} 已创建，等待买家付款。`,
    link: `/merchant/orders/${orderId}`
  });
  persistDatabase(db);
}

export async function notifyMerchantPaid(orderId: string) {
  const db = await getDatabase();
  const order = queryOne(db, 'SELECT * FROM orders WHERE id = ?', [orderId]);
  if (!order) return;
  insertMerchantNotice(db, {
    merchantId: String(order.merchant_id),
    productId: String(order.product_id),
    type: 'order_paid',
    title: '付款成功',
    body: `订单 ${order.order_number} 已付款，请尽快发货。`,
    link: `/merchant/orders/${orderId}`
  });
  if (order.buyer_id) {
    insertBuyerNotice(db, {
      buyerId: String(order.buyer_id),
      orderId,
      type: 'order_paid',
      title: '付款成功',
      body: `订单 ${order.order_number} 付款已确认。`,
      link: `/order/${String(order.public_token)}`
    });
  }
  persistDatabase(db);
}

export async function notifyMerchantShipped(orderId: string) {
  const db = await getDatabase();
  const order = queryOne(db, 'SELECT * FROM orders WHERE id = ?', [orderId]);
  if (!order) return;
  insertMerchantNotice(db, {
    merchantId: String(order.merchant_id),
    productId: String(order.product_id),
    type: 'order_shipped',
    title: '订单已发货',
    body: `订单 ${order.order_number} 已填写物流：${order.carrier || ''} ${order.tracking_number || ''}`.trim(),
    link: `/merchant/orders/${orderId}`
  });
  if (order.buyer_id) {
    insertBuyerNotice(db, {
      buyerId: String(order.buyer_id),
      orderId,
      type: 'order_shipped',
      title: '商家已发货',
      body: `订单 ${order.order_number} 已发货：${order.carrier || ''} ${order.tracking_number || ''}`.trim(),
      link: `/order/${String(order.public_token)}`
    });
  }
  persistDatabase(db);
}

export async function listBuyerNotifications(buyerId: string, limit = 20) {
  const db = await getDatabase();
  return queryAll(db, `
    SELECT * FROM buyer_notifications WHERE buyer_id = ? ORDER BY created_at DESC LIMIT ?
  `, [buyerId, limit]).map(row => ({
    id: String(row.id),
    orderId: row.order_id ? String(row.order_id) : null,
    type: String(row.type),
    title: String(row.title),
    body: String(row.body),
    link: row.link ? String(row.link) : null,
    readAt: row.read_at ? String(row.read_at) : null,
    createdAt: String(row.created_at)
  }));
}

export async function markBuyerNotificationsRead(buyerId: string) {
  const db = await getDatabase();
  const now = new Date().toISOString();
  db.run(`
    UPDATE buyer_notifications SET read_at = COALESCE(read_at, ?) WHERE buyer_id = ?
  `, [now, buyerId]);
  persistDatabase(db);
}
