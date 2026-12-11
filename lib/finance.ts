import { randomUUID } from 'node:crypto';
import {
  getDatabase,
  persistDatabase,
  queryAll,
  queryOne,
  type Database
} from './db';

export const PLATFORM_COMMISSION_RATE = 0.05;
export const MIN_WITHDRAWAL_CENTS = 1_000;
export const WITHDRAWAL_FEE_CENTS = 0;
export const FINANCE_CURRENCY = 'CNY';

const heldWithdrawalStatuses = ['requested', 'approved', 'processing'] as const;

export type WithdrawalStatus =
  | 'requested'
  | 'approved'
  | 'processing'
  | 'paid'
  | 'rejected'
  | 'failed'
  | 'cancelled';

export type FinancialEventType =
  | 'order_payment'
  | 'platform_commission'
  | 'payment_fee'
  | 'withdrawal_hold'
  | 'withdrawal_released'
  | 'withdrawal_paid';

export type FinancialEventDirection = 'credit' | 'debit' | 'hold' | 'release';

export type FinanceOrderStatus = 'awaiting_settlement' | 'available';

export type FinanceOrderItem = {
  id: string;
  orderNumber: string;
  productTitle: string;
  productImageUrl: string | null;
  totalCents: number;
  currency: string;
  platformFeeCents: number;
  paymentFeeCents: number;
  merchantNetCents: number;
  status: FinanceOrderStatus;
  paidAt: string | null;
  confirmedAt: string | null;
  settlementAvailableAt: string | null;
  createdAt: string;
};

export type FinancialEvent = {
  id: string;
  eventNumber: string;
  merchantId: string;
  merchantName: string;
  orderId: string | null;
  orderNumber: string | null;
  withdrawalId: string | null;
  withdrawalNumber: string | null;
  eventType: FinancialEventType;
  direction: FinancialEventDirection;
  amountCents: number;
  currency: string;
  status: 'recorded' | 'pending' | 'completed' | 'failed';
  description: string;
  actorType: 'system' | 'merchant' | 'admin';
  actorId: string | null;
  occurredAt: string;
};

export type WithdrawalEvent = {
  id: string;
  eventType: string;
  status: WithdrawalStatus;
  note: string | null;
  actorType: 'system' | 'merchant' | 'admin';
  actorId: string | null;
  createdAt: string;
};

export type Withdrawal = {
  id: string;
  withdrawalNumber: string;
  merchantId: string;
  merchantName: string;
  merchantEmail: string | null;
  amountCents: number;
  feeCents: number;
  netAmountCents: number;
  currency: string;
  status: WithdrawalStatus;
  bankName: string;
  bankAccountHolder: string;
  bankAccountLast4: string;
  bankAccountLabel: string;
  merchantNote: string | null;
  reviewNote: string | null;
  rejectionReason: string | null;
  failureReason: string | null;
  requestedByUserId: string;
  reviewedByAdminId: string | null;
  requestedAt: string;
  reviewedAt: string | null;
  processingAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WithdrawalDetail = Withdrawal & {
  events: WithdrawalEvent[];
};

export type FinanceSummary = {
  grossRevenueCents: number;
  merchantNetCents: number;
  platformCommissionCents: number;
  paymentFeeCents: number;
  awaitingSettlementCents: number;
  settledNetCents: number;
  availableCents: number;
  heldWithdrawalCents: number;
  withdrawnCents: number;
  paidOrderCount: number;
  awaitingSettlementCount: number;
  availableCount: number;
  pendingWithdrawalCount: number;
  items: FinanceOrderItem[];
  withdrawals: Withdrawal[];
  events: FinancialEvent[];
};

export type PlatformFinanceSummary = {
  grossRevenueCents: number;
  merchantNetCents: number;
  platformCommissionCents: number;
  paymentFeeCents: number;
  awaitingSettlementCents: number;
  settledNetCents: number;
  availableToMerchantsCents: number;
  heldWithdrawalCents: number;
  paidWithdrawalCents: number;
  paidOrderCount: number;
  pendingWithdrawalCount: number;
  processingWithdrawalCount: number;
};

export type FinanceAuditLog = {
  id: string;
  adminId: string;
  adminName: string;
  action: string;
  targetType: string;
  targetId: string;
  previousStatus: string | null;
  nextStatus: string | null;
  note: string | null;
  createdAt: string;
};

export type WithdrawalQueueCounts = {
  requested: number;
  approved: number;
  processing: number;
  paid: number;
  rejected: number;
  failed: number;
  cancelled: number;
  pending: number;
  total: number;
};

export const WITHDRAWAL_STATUS_LABELS: Record<WithdrawalStatus, string> = {
  requested: '待审核',
  approved: '已通过',
  processing: '处理中',
  paid: '已到账',
  rejected: '已驳回',
  failed: '处理失败',
  cancelled: '已取消'
};

export const FINANCIAL_EVENT_LABELS: Record<FinancialEventType, string> = {
  order_payment: '订单收款',
  platform_commission: '平台佣金',
  payment_fee: '支付手续费',
  withdrawal_hold: '提现冻结',
  withdrawal_released: '冻结释放',
  withdrawal_paid: '提现到账'
};

export const FINANCIAL_DIRECTION_LABELS: Record<FinancialEventDirection, string> = {
  credit: '入账',
  debit: '出账',
  hold: '冻结',
  release: '释放'
};

function id(prefix: string) {
  return `${prefix}_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
}

function financeNumber(prefix: 'EVT' | 'WD') {
  const date = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  return `${prefix}-${date}-${randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase()}`;
}

function optionalString(value: unknown) {
  return value === null || value === undefined || value === '' ? null : String(value);
}

function parseMetadata(value: unknown) {
  const text = optionalString(value);
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as unknown;
    return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export function calculateOrderSplit(totalCents: number) {
  const normalizedTotal = Math.max(0, Math.round(totalCents));
  const platformFeeCents = Math.round(normalizedTotal * PLATFORM_COMMISSION_RATE);
  const paymentFeeCents = 0;
  return {
    platformFeeCents,
    paymentFeeCents,
    merchantNetCents: Math.max(0, normalizedTotal - platformFeeCents - paymentFeeCents)
  };
}

function insertFinancialEvent(database: Database, input: {
  merchantId: string;
  orderId?: string | null;
  withdrawalId?: string | null;
  eventType: FinancialEventType;
  direction: FinancialEventDirection;
  amountCents: number;
  description: string;
  actorType: 'system' | 'merchant' | 'admin';
  actorId?: string | null;
  occurredAt: string;
  idempotencyKey: string;
  metadata?: Record<string, unknown> | null;
}) {
  const now = new Date().toISOString();
  database.run(`
    INSERT OR IGNORE INTO financial_events (
      id, event_number, merchant_id, order_id, withdrawal_id, event_type,
      direction, amount_cents, currency, status, description, actor_type,
      actor_id, metadata, occurred_at, created_at, idempotency_key
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'recorded', ?, ?, ?, ?, ?, ?, ?)
  `, [
    id('fev'),
    financeNumber('EVT'),
    input.merchantId,
    input.orderId || null,
    input.withdrawalId || null,
    input.eventType,
    input.direction,
    Math.max(0, Math.round(input.amountCents)),
    FINANCE_CURRENCY,
    input.description,
    input.actorType,
    input.actorId || null,
    input.metadata ? JSON.stringify(input.metadata) : null,
    input.occurredAt,
    now,
    input.idempotencyKey
  ]);
  return database.getRowsModified() > 0;
}

export function insertOrderPaymentEvents(database: Database, input: {
  merchantId: string;
  orderId: string;
  orderNumber: string;
  totalCents: number;
  platformFeeCents: number;
  paymentFeeCents: number;
  paidAt: string;
}) {
  let changed = false;
  changed = insertFinancialEvent(database, {
    merchantId: input.merchantId,
    orderId: input.orderId,
    eventType: 'order_payment',
    direction: 'credit',
    amountCents: input.totalCents,
    description: `订单 ${input.orderNumber} 收款`,
    actorType: 'system',
    occurredAt: input.paidAt,
    idempotencyKey: `order_payment:${input.orderId}`,
    metadata: { orderNumber: input.orderNumber }
  }) || changed;

  if (input.platformFeeCents > 0) {
    changed = insertFinancialEvent(database, {
      merchantId: input.merchantId,
      orderId: input.orderId,
      eventType: 'platform_commission',
      direction: 'debit',
      amountCents: input.platformFeeCents,
      description: `订单 ${input.orderNumber} 平台佣金`,
      actorType: 'system',
      occurredAt: input.paidAt,
      idempotencyKey: `platform_commission:${input.orderId}`,
      metadata: { rate: PLATFORM_COMMISSION_RATE }
    }) || changed;
  }

  if (input.paymentFeeCents > 0) {
    changed = insertFinancialEvent(database, {
      merchantId: input.merchantId,
      orderId: input.orderId,
      eventType: 'payment_fee',
      direction: 'debit',
      amountCents: input.paymentFeeCents,
      description: `订单 ${input.orderNumber} 支付手续费`,
      actorType: 'system',
      occurredAt: input.paidAt,
      idempotencyKey: `payment_fee:${input.orderId}`,
      metadata: null
    }) || changed;
  }

  return changed;
}

/**
 * Backfills financial fields and immutable events for historical paid orders.
 * Existing values are preserved when they are internally consistent.
 */
export async function ensureFinanceData() {
  const database = await getDatabase();
  const paidOrders = queryAll(database, `
    SELECT id, merchant_id, order_number, total_cents, currency,
           platform_fee_cents, payment_fee_cents, merchant_net_cents,
           paid_at, created_at, updated_at
    FROM orders
    WHERE status = 'paid' AND currency = 'CNY'
    ORDER BY created_at ASC
  `);

  let changed = false;
  for (const order of paidOrders) {
    const totalCents = Number(order.total_cents || 0);
    const split = calculateOrderSplit(totalCents);
    const paidAt = optionalString(order.paid_at)
      || optionalString(order.updated_at)
      || optionalString(order.created_at)
      || new Date().toISOString();
    const existingPlatformFee = Number(order.platform_fee_cents || 0);
    const existingPaymentFee = Number(order.payment_fee_cents || 0);
    const existingNet = Number(order.merchant_net_cents || 0);
    const needsBackfill = !order.paid_at
      || existingPlatformFee !== split.platformFeeCents
      || existingPaymentFee !== split.paymentFeeCents
      || existingNet !== split.merchantNetCents;

    if (needsBackfill) {
      database.run(`
        UPDATE orders
        SET currency = COALESCE(NULLIF(currency, ''), ?),
            platform_fee_cents = ?, payment_fee_cents = ?, merchant_net_cents = ?,
            paid_at = COALESCE(paid_at, ?)
        WHERE id = ? AND status = 'paid'
      `, [
        FINANCE_CURRENCY,
        split.platformFeeCents,
        split.paymentFeeCents,
        split.merchantNetCents,
        paidAt,
        String(order.id)
      ]);
      changed = true;
    }

    changed = insertOrderPaymentEvents(database, {
      merchantId: String(order.merchant_id),
      orderId: String(order.id),
      orderNumber: String(order.order_number),
      totalCents,
      platformFeeCents: split.platformFeeCents,
      paymentFeeCents: split.paymentFeeCents,
      paidAt
    }) || changed;
  }

  if (changed) persistDatabase(database);
  return database;
}

function mapWithdrawal(row: Record<string, unknown>): Withdrawal {
  return {
    id: String(row.id),
    withdrawalNumber: String(row.withdrawal_number),
    merchantId: String(row.merchant_id),
    merchantName: String(row.merchant_name || ''),
    merchantEmail: optionalString(row.merchant_email),
    amountCents: Number(row.amount_cents || 0),
    feeCents: Number(row.fee_cents || 0),
    netAmountCents: Number(row.net_amount_cents || 0),
    currency: String(row.currency || FINANCE_CURRENCY),
    status: String(row.status) as WithdrawalStatus,
    bankName: String(row.bank_name),
    bankAccountHolder: String(row.bank_account_holder),
    bankAccountLast4: String(row.bank_account_last4),
    bankAccountLabel: String(row.bank_account_label),
    merchantNote: optionalString(row.merchant_note),
    reviewNote: optionalString(row.review_note),
    rejectionReason: optionalString(row.rejection_reason),
    failureReason: optionalString(row.failure_reason),
    requestedByUserId: String(row.requested_by_user_id),
    reviewedByAdminId: optionalString(row.reviewed_by_admin_id),
    requestedAt: String(row.requested_at),
    reviewedAt: optionalString(row.reviewed_at),
    processingAt: optionalString(row.processing_at),
    completedAt: optionalString(row.completed_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapFinancialEvent(row: Record<string, unknown>): FinancialEvent {
  return {
    id: String(row.id),
    eventNumber: String(row.event_number),
    merchantId: String(row.merchant_id),
    merchantName: String(row.merchant_name || ''),
    orderId: optionalString(row.order_id),
    orderNumber: optionalString(row.order_number),
    withdrawalId: optionalString(row.withdrawal_id),
    withdrawalNumber: optionalString(row.withdrawal_number),
    eventType: String(row.event_type) as FinancialEventType,
    direction: String(row.direction) as FinancialEventDirection,
    amountCents: Number(row.amount_cents || 0),
    currency: String(row.currency || FINANCE_CURRENCY),
    status: String(row.status) as FinancialEvent['status'],
    description: String(row.description || ''),
    actorType: String(row.actor_type) as FinancialEvent['actorType'],
    actorId: optionalString(row.actor_id),
    occurredAt: String(row.occurred_at)
  };
}

function withdrawalSelectSql() {
  return `
    SELECT w.*, m.name AS merchant_name, u.email AS merchant_email
    FROM withdrawals w
    JOIN merchants m ON m.id = w.merchant_id
    LEFT JOIN merchant_users u ON u.merchant_id = w.merchant_id
  `;
}

function mapFinanceOrder(row: Record<string, unknown>, now: number): FinanceOrderItem {
  const settlementTime = row.settlement_available_at
    ? new Date(String(row.settlement_available_at)).getTime()
    : Number.NaN;
  const status: FinanceOrderStatus = Number.isFinite(settlementTime) && settlementTime <= now
    ? 'available'
    : 'awaiting_settlement';

  return {
    id: String(row.id),
    orderNumber: String(row.order_number),
    productTitle: String(row.product_title),
    productImageUrl: optionalString(row.product_image_url),
    totalCents: Number(row.total_cents || 0),
    currency: String(row.currency || FINANCE_CURRENCY),
    platformFeeCents: Number(row.platform_fee_cents || 0),
    paymentFeeCents: Number(row.payment_fee_cents || 0),
    merchantNetCents: Number(row.merchant_net_cents || 0),
    status,
    paidAt: optionalString(row.paid_at),
    confirmedAt: optionalString(row.confirmed_at),
    settlementAvailableAt: optionalString(row.settlement_available_at),
    createdAt: String(row.created_at)
  };
}

export async function listFinancialEvents(options: {
  merchantId?: string;
  query?: string;
  eventType?: string;
  limit?: number;
  offset?: number;
} = {}) {
  const database = await ensureFinanceData();
  const merchantId = options.merchantId || '';
  const query = (options.query || '').trim().toLowerCase();
  const eventType = options.eventType && options.eventType !== 'all' ? options.eventType : '';
  const limit = Math.min(200, Math.max(1, options.limit || 50));
  const offset = Math.max(0, options.offset || 0);
  const like = `%${query}%`;

  const rows = queryAll(database, `
    SELECT fe.*, m.name AS merchant_name, o.order_number, w.withdrawal_number
    FROM financial_events fe
    JOIN merchants m ON m.id = fe.merchant_id
    LEFT JOIN orders o ON o.id = fe.order_id
    LEFT JOIN withdrawals w ON w.id = fe.withdrawal_id
    WHERE (? = '' OR fe.merchant_id = ?)
      AND (? = '' OR fe.event_type = ?)
      AND (
        ? = '' OR LOWER(fe.event_number) LIKE ? OR LOWER(fe.description) LIKE ?
        OR LOWER(m.name) LIKE ? OR LOWER(COALESCE(o.order_number, '')) LIKE ?
        OR LOWER(COALESCE(w.withdrawal_number, '')) LIKE ?
      )
    ORDER BY fe.occurred_at DESC, fe.created_at DESC
    LIMIT ? OFFSET ?
  `, [
    merchantId, merchantId,
    eventType, eventType,
    query, like, like, like, like, like,
    limit, offset
  ]);

  const count = queryOne(database, `
    SELECT COUNT(*) AS total
    FROM financial_events fe
    JOIN merchants m ON m.id = fe.merchant_id
    LEFT JOIN orders o ON o.id = fe.order_id
    LEFT JOIN withdrawals w ON w.id = fe.withdrawal_id
    WHERE (? = '' OR fe.merchant_id = ?)
      AND (? = '' OR fe.event_type = ?)
      AND (
        ? = '' OR LOWER(fe.event_number) LIKE ? OR LOWER(fe.description) LIKE ?
        OR LOWER(m.name) LIKE ? OR LOWER(COALESCE(o.order_number, '')) LIKE ?
        OR LOWER(COALESCE(w.withdrawal_number, '')) LIKE ?
      )
  `, [
    merchantId, merchantId,
    eventType, eventType,
    query, like, like, like, like, like
  ]);

  return {
    events: rows.map(mapFinancialEvent),
    total: Number(count?.total || 0)
  };
}

export async function listWithdrawals(options: {
  merchantId?: string;
  status?: string;
  query?: string;
  limit?: number;
  offset?: number;
} = {}) {
  const database = await ensureFinanceData();
  const merchantId = options.merchantId || '';
  const status = options.status && options.status !== 'all' ? options.status : '';
  const query = (options.query || '').trim().toLowerCase();
  const like = `%${query}%`;
  const limit = Math.min(200, Math.max(1, options.limit || 50));
  const offset = Math.max(0, options.offset || 0);

  const rows = queryAll(database, `
    ${withdrawalSelectSql()}
    WHERE (? = '' OR w.merchant_id = ?)
      AND (? = '' OR w.status = ?)
      AND (
        ? = '' OR LOWER(w.withdrawal_number) LIKE ? OR LOWER(m.name) LIKE ?
        OR LOWER(COALESCE(u.email, '')) LIKE ?
      )
    ORDER BY w.requested_at DESC
    LIMIT ? OFFSET ?
  `, [merchantId, merchantId, status, status, query, like, like, like, limit, offset]);

  const count = queryOne(database, `
    SELECT COUNT(*) AS total
    FROM withdrawals w
    JOIN merchants m ON m.id = w.merchant_id
    LEFT JOIN merchant_users u ON u.merchant_id = w.merchant_id
    WHERE (? = '' OR w.merchant_id = ?)
      AND (? = '' OR w.status = ?)
      AND (
        ? = '' OR LOWER(w.withdrawal_number) LIKE ? OR LOWER(m.name) LIKE ?
        OR LOWER(COALESCE(u.email, '')) LIKE ?
      )
  `, [merchantId, merchantId, status, status, query, like, like, like]);

  return {
    withdrawals: rows.map(mapWithdrawal),
    total: Number(count?.total || 0)
  };
}

export async function getWithdrawalById(withdrawalId: string, merchantId?: string): Promise<WithdrawalDetail | null> {
  const database = await ensureFinanceData();
  const row = queryOne(database, `
    ${withdrawalSelectSql()}
    WHERE w.id = ? AND (? = '' OR w.merchant_id = ?)
    LIMIT 1
  `, [withdrawalId, merchantId || '', merchantId || '']);
  if (!row) return null;

  const events = queryAll(database, `
    SELECT * FROM withdrawal_events
    WHERE withdrawal_id = ?
    ORDER BY created_at ASC
  `, [withdrawalId]).map(event => ({
    id: String(event.id),
    eventType: String(event.event_type),
    status: String(event.status) as WithdrawalStatus,
    note: optionalString(event.note),
    actorType: String(event.actor_type) as WithdrawalEvent['actorType'],
    actorId: optionalString(event.actor_id),
    createdAt: String(event.created_at)
  }));

  return { ...mapWithdrawal(row), events };
}

export async function getFinanceSummary(merchantId: string): Promise<FinanceSummary> {
  const database = await ensureFinanceData();
  const now = Date.now();
  const rows = queryAll(database, `
    SELECT id, order_number, product_title, product_image_url, total_cents, currency,
           platform_fee_cents, payment_fee_cents, merchant_net_cents, paid_at,
           confirmed_at, settlement_available_at, created_at
    FROM orders
    WHERE merchant_id = ? AND status = 'paid' AND currency = 'CNY'
    ORDER BY paid_at DESC, created_at DESC
  `, [merchantId]);
  const items = rows.map(row => mapFinanceOrder(row, now));

  const withdrawalRows = queryAll(database, `
    ${withdrawalSelectSql()}
    WHERE w.merchant_id = ?
    ORDER BY w.requested_at DESC
  `, [merchantId]);
  const withdrawals = withdrawalRows.map(mapWithdrawal);
  const heldWithdrawalCents = withdrawals
    .filter(withdrawal => (heldWithdrawalStatuses as readonly string[]).includes(withdrawal.status))
    .reduce((sum, withdrawal) => sum + withdrawal.amountCents, 0);
  const withdrawnCents = withdrawals
    .filter(withdrawal => withdrawal.status === 'paid')
    .reduce((sum, withdrawal) => sum + withdrawal.amountCents, 0);
  const awaitingSettlementCents = items
    .filter(item => item.status === 'awaiting_settlement')
    .reduce((sum, item) => sum + item.merchantNetCents, 0);
  const settledNetCents = items
    .filter(item => item.status === 'available')
    .reduce((sum, item) => sum + item.merchantNetCents, 0);

  const { events } = await listFinancialEvents({ merchantId, limit: 50 });

  return {
    grossRevenueCents: items.reduce((sum, item) => sum + item.totalCents, 0),
    merchantNetCents: items.reduce((sum, item) => sum + item.merchantNetCents, 0),
    platformCommissionCents: items.reduce((sum, item) => sum + item.platformFeeCents, 0),
    paymentFeeCents: items.reduce((sum, item) => sum + item.paymentFeeCents, 0),
    awaitingSettlementCents,
    settledNetCents,
    availableCents: Math.max(0, settledNetCents - heldWithdrawalCents - withdrawnCents),
    heldWithdrawalCents,
    withdrawnCents,
    paidOrderCount: items.length,
    awaitingSettlementCount: items.filter(item => item.status === 'awaiting_settlement').length,
    availableCount: items.filter(item => item.status === 'available').length,
    pendingWithdrawalCount: withdrawals.filter(withdrawal => (heldWithdrawalStatuses as readonly string[]).includes(withdrawal.status)).length,
    items,
    withdrawals,
    events
  };
}

export async function getPlatformFinanceSummary(): Promise<PlatformFinanceSummary> {
  const database = await ensureFinanceData();
  const now = Date.now();
  const orders = queryAll(database, `
    SELECT total_cents, platform_fee_cents, payment_fee_cents, merchant_net_cents,
           settlement_available_at, status
    FROM orders WHERE status = 'paid' AND currency = 'CNY'
  `);
  const withdrawals = queryAll(database, 'SELECT amount_cents, status FROM withdrawals');
  const items = orders.map(order => ({
    totalCents: Number(order.total_cents || 0),
    platformFeeCents: Number(order.platform_fee_cents || 0),
    paymentFeeCents: Number(order.payment_fee_cents || 0),
    merchantNetCents: Number(order.merchant_net_cents || 0),
    available: order.settlement_available_at
      ? new Date(String(order.settlement_available_at)).getTime() <= now
      : false
  }));
  const normalizedWithdrawals = withdrawals.map(withdrawal => ({
    amountCents: Number(withdrawal.amount_cents || 0),
    status: String(withdrawal.status) as WithdrawalStatus
  }));
  const heldWithdrawalCents = normalizedWithdrawals
    .filter(withdrawal => (heldWithdrawalStatuses as readonly string[]).includes(withdrawal.status))
    .reduce((sum, withdrawal) => sum + withdrawal.amountCents, 0);
  const paidWithdrawalCents = normalizedWithdrawals
    .filter(withdrawal => withdrawal.status === 'paid')
    .reduce((sum, withdrawal) => sum + withdrawal.amountCents, 0);
  const settledNetCents = items
    .filter(item => item.available)
    .reduce((sum, item) => sum + item.merchantNetCents, 0);

  return {
    grossRevenueCents: items.reduce((sum, item) => sum + item.totalCents, 0),
    merchantNetCents: items.reduce((sum, item) => sum + item.merchantNetCents, 0),
    platformCommissionCents: items.reduce((sum, item) => sum + item.platformFeeCents, 0),
    paymentFeeCents: items.reduce((sum, item) => sum + item.paymentFeeCents, 0),
    awaitingSettlementCents: items
      .filter(item => !item.available)
      .reduce((sum, item) => sum + item.merchantNetCents, 0),
    settledNetCents,
    availableToMerchantsCents: Math.max(0, settledNetCents - heldWithdrawalCents - paidWithdrawalCents),
    heldWithdrawalCents,
    paidWithdrawalCents,
    paidOrderCount: items.length,
    pendingWithdrawalCount: normalizedWithdrawals.filter(withdrawal => withdrawal.status === 'requested').length,
    processingWithdrawalCount: normalizedWithdrawals.filter(withdrawal => withdrawal.status === 'approved' || withdrawal.status === 'processing').length
  };
}

export async function getWithdrawalQueueCounts(): Promise<WithdrawalQueueCounts> {
  const database = await getDatabase();
  const rows = queryAll(database, 'SELECT status, COUNT(*) AS count FROM withdrawals GROUP BY status');
  const counts: WithdrawalQueueCounts = {
    requested: 0,
    approved: 0,
    processing: 0,
    paid: 0,
    rejected: 0,
    failed: 0,
    cancelled: 0,
    pending: 0,
    total: 0
  };
  for (const row of rows) {
    const status = String(row.status) as WithdrawalStatus;
    const count = Number(row.count || 0);
    if (status in counts) counts[status] = count;
    counts.total += count;
  }
  counts.pending = counts.requested;
  return counts;
}

export async function getPendingWithdrawalCount() {
  const database = await getDatabase();
  const row = queryOne(database, "SELECT COUNT(*) AS count FROM withdrawals WHERE status = 'requested'");
  return Number(row?.count || 0);
}

function mapFinanceAuditLog(row: Record<string, unknown>): FinanceAuditLog {
  return {
    id: String(row.id),
    adminId: String(row.admin_id),
    adminName: String(row.admin_name),
    action: String(row.action),
    targetType: String(row.target_type),
    targetId: String(row.target_id),
    previousStatus: optionalString(row.previous_status),
    nextStatus: optionalString(row.next_status),
    note: optionalString(row.note),
    createdAt: String(row.created_at)
  };
}

export async function listFinanceAuditLogs(limit = 20): Promise<FinanceAuditLog[]> {
  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT l.*, a.name AS admin_name
    FROM finance_audit_logs l
    JOIN admin_users a ON a.id = l.admin_id
    ORDER BY l.created_at DESC
    LIMIT ?
  `, [Math.min(100, Math.max(1, limit))]);
  return rows.map(mapFinanceAuditLog);
}

export async function listFinanceAuditLogsForTarget(targetId: string, limit = 50): Promise<FinanceAuditLog[]> {
  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT l.*, a.name AS admin_name
    FROM finance_audit_logs l
    JOIN admin_users a ON a.id = l.admin_id
    WHERE l.target_id = ?
    ORDER BY l.created_at DESC
    LIMIT ?
  `, [targetId, Math.min(100, Math.max(1, limit))]);
  return rows.map(mapFinanceAuditLog);
}

function insertWithdrawalEvent(database: Database, input: {
  withdrawalId: string;
  eventType: string;
  status: WithdrawalStatus;
  note?: string | null;
  actorType: 'system' | 'merchant' | 'admin';
  actorId?: string | null;
}) {
  database.run(`
    INSERT INTO withdrawal_events (
      id, withdrawal_id, event_type, status, note, actor_type, actor_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    id('wde'),
    input.withdrawalId,
    input.eventType,
    input.status,
    input.note || null,
    input.actorType,
    input.actorId || null,
    new Date().toISOString()
  ]);
}

function insertFinanceAudit(database: Database, input: {
  adminId: string;
  action: string;
  withdrawalId: string;
  previousStatus: WithdrawalStatus;
  nextStatus: WithdrawalStatus;
  note: string | null;
  metadata?: Record<string, unknown>;
}) {
  database.run(`
    INSERT INTO finance_audit_logs (
      id, admin_id, action, target_type, target_id, previous_status,
      next_status, note, metadata, created_at
    ) VALUES (?, ?, ?, 'withdrawal', ?, ?, ?, ?, ?, ?)
  `, [
    id('fal'),
    input.adminId,
    input.action,
    input.withdrawalId,
    input.previousStatus,
    input.nextStatus,
    input.note,
    JSON.stringify(input.metadata || {}),
    new Date().toISOString()
  ]);
}

function insertWithdrawalNotification(database: Database, input: {
  merchantId: string;
  type: string;
  title: string;
  body: string;
  withdrawalId: string;
}) {
  database.run(`
    INSERT INTO merchant_notifications (
      id, merchant_id, product_id, type, title, body, link, read_at, created_at
    ) VALUES (?, ?, NULL, ?, ?, ?, ?, NULL, ?)
  `, [
    id('ntf'),
    input.merchantId,
    input.type,
    input.title,
    input.body,
    `/merchant/finance/withdrawals/${encodeURIComponent(input.withdrawalId)}`,
    new Date().toISOString()
  ]);
}

export type WithdrawalActionResult =
  | { ok: true; withdrawalId: string }
  | { ok: false; error: string };

export async function requestWithdrawal(input: {
  merchantId: string;
  userId: string;
  amountCents: number;
  bankName: string;
  bankAccountHolder: string;
  bankAccountLast4: string;
  bankAccountLabel: string;
  merchantNote?: string | null;
}): Promise<WithdrawalActionResult> {
  const amountCents = Math.round(input.amountCents);
  if (!Number.isFinite(amountCents) || amountCents < MIN_WITHDRAWAL_CENTS) {
    return { ok: false, error: `最低提现金额为 ¥${(MIN_WITHDRAWAL_CENTS / 100).toFixed(2)}` };
  }
  if (!/^\d{4}$/.test(input.bankAccountLast4)) {
    return { ok: false, error: '银行卡后四位必须是 4 位数字' };
  }

  const database = await ensureFinanceData();
  const now = new Date().toISOString();
  const withdrawalId = id('wdr');
  const feeCents = WITHDRAWAL_FEE_CENTS;
  const netAmountCents = amountCents - feeCents;
  database.run('BEGIN');
  try {
    const kyc = queryOne(database, `
      SELECT status, expires_at FROM merchant_kyc_cases WHERE merchant_id = ? LIMIT 1
    `, [input.merchantId]);
    const kycApproved = Boolean(
      kyc
      && String(kyc.status) === 'approved'
      && (!kyc.expires_at || new Date(String(kyc.expires_at)).getTime() > Date.now())
    );
    if (!kycApproved) {
      database.run('ROLLBACK');
      return { ok: false, error: '请先完成并通过支付资质审核，再申请提现' };
    }

    const settledOrders = queryAll(database, `
      SELECT merchant_net_cents, settlement_available_at
      FROM orders
      WHERE merchant_id = ? AND status = 'paid'
    `, [input.merchantId]);
    const settledNetCents = settledOrders.reduce((sum, order) => {
      const availableAt = order.settlement_available_at
        ? new Date(String(order.settlement_available_at)).getTime()
        : Number.NaN;
      return Number.isFinite(availableAt) && availableAt <= Date.now()
        ? sum + Number(order.merchant_net_cents || 0)
        : sum;
    }, 0);
    const withdrawalTotals = queryOne(database, `
      SELECT
        COALESCE(SUM(CASE WHEN status IN ('requested', 'approved', 'processing') THEN amount_cents ELSE 0 END), 0) AS held_cents,
        COALESCE(SUM(CASE WHEN status = 'paid' THEN amount_cents ELSE 0 END), 0) AS paid_cents,
        SUM(CASE WHEN status IN ('requested', 'approved', 'processing') THEN 1 ELSE 0 END) AS active_count
      FROM withdrawals
      WHERE merchant_id = ?
    `, [input.merchantId]);
    if (Number(withdrawalTotals?.active_count || 0) > 0) {
      database.run('ROLLBACK');
      return { ok: false, error: '当前已有处理中的提现申请，请等待处理完成后再提交' };
    }

    const availableCents = Math.max(
      0,
      settledNetCents
        - Number(withdrawalTotals?.held_cents || 0)
        - Number(withdrawalTotals?.paid_cents || 0)
    );
    if (amountCents > availableCents) {
      database.run('ROLLBACK');
      return { ok: false, error: '提现金额超过当前可提现余额' };
    }

    database.run(`
      INSERT INTO withdrawals (
        id, withdrawal_number, merchant_id, amount_cents, fee_cents, net_amount_cents,
        currency, status, bank_name, bank_account_holder, bank_account_last4,
        bank_account_label, merchant_note, review_note, rejection_reason, failure_reason,
        requested_by_user_id, reviewed_by_admin_id, requested_at, reviewed_at,
        processing_at, completed_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?, ?, ?, ?, NULL, NULL, NULL,
                ?, NULL, ?, NULL, NULL, NULL, ?, ?)
    `, [
      withdrawalId,
      financeNumber('WD'),
      input.merchantId,
      amountCents,
      feeCents,
      netAmountCents,
      FINANCE_CURRENCY,
      input.bankName.trim(),
      input.bankAccountHolder.trim(),
      input.bankAccountLast4,
      input.bankAccountLabel.trim() || `${input.bankName.trim()} · 尾号 ${input.bankAccountLast4}`,
      input.merchantNote?.trim() || null,
      input.userId,
      now,
      now,
      now
    ]);
    insertWithdrawalEvent(database, {
      withdrawalId,
      eventType: 'requested',
      status: 'requested',
      note: input.merchantNote?.trim() || '商家提交提现申请',
      actorType: 'merchant',
      actorId: input.userId
    });
    insertFinancialEvent(database, {
      merchantId: input.merchantId,
      withdrawalId,
      eventType: 'withdrawal_hold',
      direction: 'hold',
      amountCents,
      description: `提现申请 ${withdrawalId} 冻结可提现余额`,
      actorType: 'merchant',
      actorId: input.userId,
      occurredAt: now,
      idempotencyKey: `withdrawal_hold:${withdrawalId}`,
      metadata: { netAmountCents, feeCents }
    });
    insertWithdrawalNotification(database, {
      merchantId: input.merchantId,
      type: 'withdrawal_requested',
      title: '提现申请已提交',
      body: `提现 ¥${(amountCents / 100).toFixed(2)} 已提交，等待平台审核。`,
      withdrawalId
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return { ok: true, withdrawalId };
}

export async function cancelWithdrawal(input: {
  withdrawalId: string;
  merchantId: string;
  userId: string;
}): Promise<WithdrawalActionResult> {
  const database = await ensureFinanceData();
  const withdrawal = queryOne(database, `
    SELECT * FROM withdrawals WHERE id = ? AND merchant_id = ? LIMIT 1
  `, [input.withdrawalId, input.merchantId]);
  if (!withdrawal) return { ok: false, error: '没有找到这个提现申请' };
  if (String(withdrawal.status) !== 'requested') {
    return { ok: false, error: '只有待审核的提现申请可以取消' };
  }

  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE withdrawals
      SET status = 'cancelled', completed_at = ?, updated_at = ?
      WHERE id = ? AND merchant_id = ? AND status = 'requested'
    `, [now, now, input.withdrawalId, input.merchantId]);
    if (database.getRowsModified() === 0) {
      database.run('ROLLBACK');
      return { ok: false, error: '该提现状态已发生变化，请刷新后重试' };
    }
    insertWithdrawalEvent(database, {
      withdrawalId: input.withdrawalId,
      eventType: 'cancelled',
      status: 'cancelled',
      note: '商家取消提现申请，冻结金额已释放',
      actorType: 'merchant',
      actorId: input.userId
    });
    insertFinancialEvent(database, {
      merchantId: input.merchantId,
      withdrawalId: input.withdrawalId,
      eventType: 'withdrawal_released',
      direction: 'release',
      amountCents: Number(withdrawal.amount_cents),
      description: `提现申请 ${withdrawal.withdrawal_number} 取消，释放冻结金额`,
      actorType: 'merchant',
      actorId: input.userId,
      occurredAt: now,
      idempotencyKey: `withdrawal_released:${input.withdrawalId}`
    });
    insertWithdrawalNotification(database, {
      merchantId: input.merchantId,
      type: 'withdrawal_cancelled',
      title: '提现申请已取消',
      body: `提现 ${withdrawal.withdrawal_number} 已取消，冻结金额已释放。`,
      withdrawalId: input.withdrawalId
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return { ok: true, withdrawalId: input.withdrawalId };
}

export type WithdrawalAdminAction = 'approve' | 'reject' | 'process' | 'pay' | 'fail';

const adminTransitions: Record<WithdrawalAdminAction, {
  from: WithdrawalStatus;
  to: WithdrawalStatus;
  event: string;
  notificationType: string;
  title: string;
}> = {
  approve: {
    from: 'requested',
    to: 'approved',
    event: 'approved',
    notificationType: 'withdrawal_approved',
    title: '提现申请已通过'
  },
  reject: {
    from: 'requested',
    to: 'rejected',
    event: 'rejected',
    notificationType: 'withdrawal_rejected',
    title: '提现申请未通过'
  },
  process: {
    from: 'approved',
    to: 'processing',
    event: 'processing',
    notificationType: 'withdrawal_processing',
    title: '提现正在处理'
  },
  pay: {
    from: 'processing',
    to: 'paid',
    event: 'paid',
    notificationType: 'withdrawal_paid',
    title: '提现已完成'
  },
  fail: {
    from: 'processing',
    to: 'failed',
    event: 'failed',
    notificationType: 'withdrawal_failed',
    title: '提现处理失败'
  }
};

export async function transitionWithdrawalAsAdmin(input: {
  withdrawalId: string;
  adminId: string;
  action: WithdrawalAdminAction;
  note?: string | null;
}): Promise<WithdrawalActionResult> {
  const database = await ensureFinanceData();
  const withdrawal = queryOne(database, 'SELECT * FROM withdrawals WHERE id = ? LIMIT 1', [input.withdrawalId]);
  if (!withdrawal) return { ok: false, error: '没有找到这个提现申请' };

  const transition = adminTransitions[input.action];
  const previousStatus = String(withdrawal.status) as WithdrawalStatus;
  if (previousStatus !== transition.from) {
    return { ok: false, error: `当前状态为“${WITHDRAWAL_STATUS_LABELS[previousStatus]}”，不能执行该操作` };
  }

  const note = input.note?.trim() || null;
  if ((input.action === 'reject' || input.action === 'fail') && (!note || note.length < 2)) {
    return { ok: false, error: '请填写至少 2 个字符的原因' };
  }

  const now = new Date().toISOString();
  const amountCents = Number(withdrawal.amount_cents);
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE withdrawals
      SET status = ?,
          review_note = CASE WHEN ? IN ('approve', 'reject') THEN ? ELSE review_note END,
          rejection_reason = CASE WHEN ? = 'reject' THEN ? ELSE rejection_reason END,
          failure_reason = CASE WHEN ? = 'fail' THEN ? ELSE failure_reason END,
          reviewed_by_admin_id = CASE WHEN ? IN ('approve', 'reject') THEN ? ELSE reviewed_by_admin_id END,
          reviewed_at = CASE WHEN ? IN ('approve', 'reject') THEN ? ELSE reviewed_at END,
          processing_at = CASE WHEN ? = 'process' THEN ? ELSE processing_at END,
          completed_at = CASE WHEN ? IN ('pay', 'fail') THEN ? ELSE completed_at END,
          updated_at = ?
      WHERE id = ? AND status = ?
    `, [
      transition.to,
      input.action, note,
      input.action, note,
      input.action, note,
      input.action, input.adminId,
      input.action, now,
      input.action, now,
      input.action, now,
      now,
      input.withdrawalId, transition.from
    ]);
    if (database.getRowsModified() === 0) {
      database.run('ROLLBACK');
      return { ok: false, error: '该提现状态已发生变化，请刷新后重试' };
    }

    insertWithdrawalEvent(database, {
      withdrawalId: input.withdrawalId,
      eventType: transition.event,
      status: transition.to,
      note,
      actorType: 'admin',
      actorId: input.adminId
    });
    insertFinanceAudit(database, {
      adminId: input.adminId,
      action: `withdrawal_${input.action}`,
      withdrawalId: input.withdrawalId,
      previousStatus,
      nextStatus: transition.to,
      note,
      metadata: { withdrawalNumber: String(withdrawal.withdrawal_number), amountCents }
    });

    if (transition.to === 'paid') {
      insertFinancialEvent(database, {
        merchantId: String(withdrawal.merchant_id),
        withdrawalId: input.withdrawalId,
        eventType: 'withdrawal_paid',
        direction: 'debit',
        amountCents,
        description: `提现 ${withdrawal.withdrawal_number} 已完成模拟打款`,
        actorType: 'admin',
        actorId: input.adminId,
        occurredAt: now,
        idempotencyKey: `withdrawal_paid:${input.withdrawalId}`
      });
    }
    if (transition.to === 'rejected' || transition.to === 'failed') {
      insertFinancialEvent(database, {
        merchantId: String(withdrawal.merchant_id),
        withdrawalId: input.withdrawalId,
        eventType: 'withdrawal_released',
        direction: 'release',
        amountCents,
        description: `提现 ${withdrawal.withdrawal_number} ${transition.to === 'rejected' ? '被驳回' : '处理失败'}，冻结金额已释放`,
        actorType: 'admin',
        actorId: input.adminId,
        occurredAt: now,
        idempotencyKey: `withdrawal_released:${input.withdrawalId}`
      });
    }

    insertWithdrawalNotification(database, {
      merchantId: String(withdrawal.merchant_id),
      type: transition.notificationType,
      title: transition.title,
      body: `提现 ${withdrawal.withdrawal_number}（¥${(amountCents / 100).toFixed(2)}）状态已更新为“${WITHDRAWAL_STATUS_LABELS[transition.to]}”。${note ? `说明：${note}` : ''}`,
      withdrawalId: input.withdrawalId
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return { ok: true, withdrawalId: input.withdrawalId };
}

export function parseFinancialMetadata(value: string | null) {
  return parseMetadata(value);
}
