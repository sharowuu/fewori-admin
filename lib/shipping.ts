import { randomUUID } from 'node:crypto';
import { getDatabase, persistDatabase, queryAll, queryOne } from './db';

export type ShippingRateType = 'flat' | 'free' | 'free_over';

export type ShippingTemplate = {
  id: string;
  merchantId: string;
  name: string;
  rateType: ShippingRateType;
  feeCents: number;
  freeOverCents: number | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
};

export type RefundPolicy = {
  id: string | null;
  merchantId: string;
  title: string;
  content: string;
  returnWindowDays: number | null;
  isDefault: boolean;
  updatedAt: string | null;
  isConfigured: boolean;
};

export type ProductOfferDetails = {
  shippingTemplate: ShippingTemplate;
  shippingCents: number;
  shippingDescription: string;
  refundPolicy: RefundPolicy;
};

export const DEFAULT_SHIPPING_TEMPLATE_NAME = '中国大陆包邮';

export const DEFAULT_REFUND_POLICY = {
  title: '退款政策',
  content: '该商家暂未配置退款政策，请在购买前联系商家确认售后安排。',
  returnWindowDays: null
} as const;

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  maximumFractionDigits: 2
});

function mapShippingTemplate(row: Record<string, unknown>): ShippingTemplate {
  return {
    id: String(row.id),
    merchantId: String(row.merchant_id),
    name: String(row.name),
    rateType: String(row.rate_type) as ShippingRateType,
    feeCents: Number(row.fee_cents || 0),
    freeOverCents: row.free_over_cents === null || row.free_over_cents === undefined
      ? null
      : Number(row.free_over_cents),
    isDefault: Number(row.is_default) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at)
  };
}

function mapRefundPolicy(row: Record<string, unknown> | undefined, merchantId: string): RefundPolicy {
  if (!row) {
    return {
      id: null,
      merchantId,
      ...DEFAULT_REFUND_POLICY,
      isDefault: false,
      updatedAt: null,
      isConfigured: false
    };
  }

  return {
    id: String(row.id),
    merchantId,
    title: String(row.title || DEFAULT_REFUND_POLICY.title),
    content: String(row.content || DEFAULT_REFUND_POLICY.content),
    returnWindowDays: row.return_window_days === null || row.return_window_days === undefined
      ? null
      : Number(row.return_window_days),
    isDefault: Number(row.is_default) === 1,
    updatedAt: row.updated_at ? String(row.updated_at) : null,
    isConfigured: true
  };
}

export function calculateShippingCents(template: ShippingTemplate, subtotalCents: number) {
  const subtotal = Math.max(0, Math.round(subtotalCents));
  if (template.rateType === 'free') return 0;
  if (template.rateType === 'free_over') {
    const threshold = template.freeOverCents;
    if (threshold !== null && subtotal >= threshold) return 0;
  }
  return Math.max(0, Math.round(template.feeCents));
}

export function describeShippingRule(template: ShippingTemplate) {
  if (template.rateType === 'free') return '包邮';
  if (template.rateType === 'free_over') {
    return template.freeOverCents === null
      ? `固定运费 ${money.format(template.feeCents / 100)}`
      : `满 ${money.format(template.freeOverCents / 100)} 包邮，否则 ${money.format(template.feeCents / 100)}`;
  }
  return `固定运费 ${money.format(template.feeCents / 100)}`;
}

export async function ensureMerchantShippingDefaults(merchantId: string) {
  const database = await getDatabase();
  let row = queryOne(database, `
    SELECT * FROM shipping_templates
    WHERE merchant_id = ? AND is_default = 1 AND archived_at IS NULL
    LIMIT 1
  `, [merchantId]);
  let changed = false;

  if (!row) {
    row = queryOne(database, `
      SELECT * FROM shipping_templates
      WHERE merchant_id = ? AND archived_at IS NULL
      ORDER BY created_at ASC
      LIMIT 1
    `, [merchantId]);

    if (row) {
      database.run(`
        UPDATE shipping_templates SET is_default = 1, updated_at = ?
        WHERE id = ? AND merchant_id = ? AND archived_at IS NULL
      `, [new Date().toISOString(), String(row.id), merchantId]);
      row = { ...row, is_default: 1 };
      changed = true;
    } else {
      const now = new Date().toISOString();
      const id = `sht_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
      database.run(`
        INSERT INTO shipping_templates (
          id, merchant_id, name, rate_type, fee_cents, free_over_cents,
          is_default, created_at, updated_at
        ) VALUES (?, ?, ?, 'free', 0, NULL, 1, ?, ?)
      `, [id, merchantId, DEFAULT_SHIPPING_TEMPLATE_NAME, now, now]);
      row = {
        id,
        merchant_id: merchantId,
        name: DEFAULT_SHIPPING_TEMPLATE_NAME,
        rate_type: 'free',
        fee_cents: 0,
        free_over_cents: null,
        is_default: 1,
        created_at: now,
        updated_at: now
      };
      changed = true;
    }
  }

  const template = mapShippingTemplate(row);
  const orphan = queryOne(database, `
    SELECT COUNT(*) AS count FROM products
    WHERE merchant_id = ? AND (
      shipping_template_id IS NULL
      OR shipping_template_id = ''
      OR NOT EXISTS (
        SELECT 1 FROM shipping_templates
        WHERE shipping_templates.id = products.shipping_template_id
          AND shipping_templates.merchant_id = products.merchant_id
          AND shipping_templates.archived_at IS NULL
      )
    )
  `, [merchantId]);

  if (Number(orphan?.count || 0) > 0) {
    database.run(`
      UPDATE products SET shipping_template_id = ?, updated_at = ?
      WHERE merchant_id = ? AND (
        shipping_template_id IS NULL
        OR shipping_template_id = ''
        OR NOT EXISTS (
          SELECT 1 FROM shipping_templates
          WHERE shipping_templates.id = products.shipping_template_id
            AND shipping_templates.merchant_id = products.merchant_id
            AND shipping_templates.archived_at IS NULL
        )
      )
    `, [template.id, new Date().toISOString(), merchantId]);
    changed = true;
  }

  if (changed) persistDatabase(database);
  return template;
}

export async function getMerchantShippingTemplates(merchantId: string) {
  await ensureMerchantShippingDefaults(merchantId);
  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT * FROM shipping_templates
    WHERE merchant_id = ? AND archived_at IS NULL
    ORDER BY is_default DESC, created_at ASC
  `, [merchantId]);

  return rows.map(mapShippingTemplate);
}

export async function getShippingTemplateUsageCounts(merchantId: string) {
  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT shipping_template_id AS template_id, COUNT(*) AS count
    FROM products
    WHERE merchant_id = ? AND shipping_template_id IS NOT NULL AND shipping_template_id <> ''
    GROUP BY shipping_template_id
  `, [merchantId]);

  return Object.fromEntries(rows.map(row => [String(row.template_id), Number(row.count || 0)]));
}

export async function getShippingTemplateForMerchant(templateId: string | null | undefined, merchantId: string) {
  const defaultTemplate = await ensureMerchantShippingDefaults(merchantId);
  if (!templateId) return defaultTemplate;

  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT * FROM shipping_templates
    WHERE id = ? AND merchant_id = ? AND archived_at IS NULL
    LIMIT 1
  `, [templateId, merchantId]);

  return row ? mapShippingTemplate(row) : null;
}

export async function createShippingTemplate(input: {
  merchantId: string;
  name: string;
  rateType: ShippingRateType;
  feeCents: number;
  freeOverCents: number | null;
}) {
  await ensureMerchantShippingDefaults(input.merchantId);
  const database = await getDatabase();
  const now = new Date().toISOString();
  const id = `sht_${randomUUID().replaceAll('-', '').slice(0, 20)}`;

  database.run(`
    INSERT INTO shipping_templates (
      id, merchant_id, name, rate_type, fee_cents, free_over_cents,
      is_default, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
  `, [
    id,
    input.merchantId,
    input.name,
    input.rateType,
    input.feeCents,
    input.freeOverCents,
    now,
    now
  ]);
  persistDatabase(database);
  return id;
}

export async function updateShippingTemplate(input: {
  id: string;
  merchantId: string;
  name: string;
  rateType: ShippingRateType;
  feeCents: number;
  freeOverCents: number | null;
}) {
  const database = await getDatabase();
  const existing = queryOne(database, `
    SELECT id FROM shipping_templates WHERE id = ? AND merchant_id = ? AND archived_at IS NULL LIMIT 1
  `, [input.id, input.merchantId]);
  if (!existing) return false;

  database.run(`
    UPDATE shipping_templates
    SET name = ?, rate_type = ?, fee_cents = ?, free_over_cents = ?, updated_at = ?
    WHERE id = ? AND merchant_id = ? AND archived_at IS NULL
  `, [
    input.name,
    input.rateType,
    input.feeCents,
    input.freeOverCents,
    new Date().toISOString(),
    input.id,
    input.merchantId
  ]);
  persistDatabase(database);
  return true;
}

export async function setDefaultShippingTemplate(id: string, merchantId: string) {
  const database = await getDatabase();
  const existing = queryOne(database, `
    SELECT id FROM shipping_templates WHERE id = ? AND merchant_id = ? AND archived_at IS NULL LIMIT 1
  `, [id, merchantId]);
  if (!existing) return false;

  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE shipping_templates SET is_default = 0, updated_at = ?
      WHERE merchant_id = ? AND archived_at IS NULL
    `, [now, merchantId]);
    database.run(`
      UPDATE shipping_templates SET is_default = 1, updated_at = ?
      WHERE id = ? AND merchant_id = ? AND archived_at IS NULL
    `, [now, id, merchantId]);
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return true;
}

export type ArchiveShippingTemplateResult = 'archived' | 'not_found' | 'last_template';

export async function archiveShippingTemplate(id: string, merchantId: string): Promise<ArchiveShippingTemplateResult> {
  const database = await getDatabase();
  const template = queryOne(database, `
    SELECT id, is_default FROM shipping_templates
    WHERE id = ? AND merchant_id = ? AND archived_at IS NULL
    LIMIT 1
  `, [id, merchantId]);
  if (!template) return 'not_found';

  const active = queryOne(database, `
    SELECT COUNT(*) AS count FROM shipping_templates
    WHERE merchant_id = ? AND archived_at IS NULL
  `, [merchantId]);
  if (Number(active?.count || 0) <= 1) return 'last_template';

  const replacement = queryOne(database, `
    SELECT id, is_default FROM shipping_templates
    WHERE merchant_id = ? AND id <> ? AND archived_at IS NULL
    ORDER BY is_default DESC, created_at ASC
    LIMIT 1
  `, [merchantId, id]);
  if (!replacement) return 'last_template';

  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE shipping_templates
      SET is_default = 0, archived_at = ?, updated_at = ?
      WHERE id = ? AND merchant_id = ? AND archived_at IS NULL
    `, [now, now, id, merchantId]);
    database.run(`
      UPDATE shipping_templates
      SET is_default = 1, updated_at = ?
      WHERE id = ? AND merchant_id = ? AND archived_at IS NULL
    `, [now, String(replacement.id), merchantId]);
    database.run(`
      UPDATE products
      SET shipping_template_id = ?, updated_at = ?
      WHERE merchant_id = ? AND shipping_template_id = ?
    `, [String(replacement.id), now, merchantId, id]);
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return 'archived';
}

export async function ensureMerchantRefundDefaults(merchantId: string) {
  const database = await getDatabase();
  let row = queryOne(database, `
    SELECT * FROM refund_policies
    WHERE merchant_id = ? AND is_default = 1 AND archived_at IS NULL
    LIMIT 1
  `, [merchantId]);
  let changed = false;

  if (!row) {
    row = queryOne(database, `
      SELECT * FROM refund_policies
      WHERE merchant_id = ? AND archived_at IS NULL
      ORDER BY created_at ASC
      LIMIT 1
    `, [merchantId]);

    if (row) {
      database.run(`
        UPDATE refund_policies SET is_default = 1, updated_at = ?
        WHERE id = ? AND merchant_id = ? AND archived_at IS NULL
      `, [new Date().toISOString(), String(row.id), merchantId]);
      row = { ...row, is_default: 1 };
      changed = true;
    }
  }

  if (changed) persistDatabase(database);

  return mapRefundPolicy(row, merchantId);
}

export async function getEffectiveRefundPolicy(merchantId: string) {
  return ensureMerchantRefundDefaults(merchantId);
}

export async function getMerchantRefundPolicies(merchantId: string) {
  await ensureMerchantRefundDefaults(merchantId);
  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT * FROM refund_policies
    WHERE merchant_id = ? AND archived_at IS NULL
    ORDER BY is_default DESC, created_at ASC
  `, [merchantId]);

  return rows.map(row => mapRefundPolicy(row, merchantId));
}

export async function getRefundPolicyUsageCounts(merchantId: string) {
  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT refund_policy_id AS policy_id, COUNT(*) AS count
    FROM products
    WHERE merchant_id = ? AND refund_policy_id IS NOT NULL AND refund_policy_id <> ''
    GROUP BY refund_policy_id
  `, [merchantId]);

  return Object.fromEntries(rows.map(row => [String(row.policy_id), Number(row.count || 0)]));
}

export async function getRefundPolicyForMerchant(policyId: string | null | undefined, merchantId: string) {
  if (!policyId) return ensureMerchantRefundDefaults(merchantId);

  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT * FROM refund_policies WHERE id = ? AND merchant_id = ? AND archived_at IS NULL LIMIT 1
  `, [policyId, merchantId]);

  return row ? mapRefundPolicy(row, merchantId) : null;
}

export async function createRefundPolicy(input: {
  merchantId: string;
  title: string;
  content: string;
  returnWindowDays: number | null;
}) {
  const database = await getDatabase();
  const now = new Date().toISOString();
  const id = `rfp_${randomUUID().replaceAll('-', '').slice(0, 20)}`;

  database.run(`
    INSERT INTO refund_policies (
      id, merchant_id, title, content, return_window_days,
      is_default, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 0, ?, ?)
  `, [id, input.merchantId, input.title, input.content, input.returnWindowDays, now, now]);

  persistDatabase(database);
  return id;
}

export async function updateRefundPolicy(input: {
  id: string;
  merchantId: string;
  title: string;
  content: string;
  returnWindowDays: number | null;
}) {
  const database = await getDatabase();
  const existing = queryOne(database, `
    SELECT id FROM refund_policies WHERE id = ? AND merchant_id = ? AND archived_at IS NULL LIMIT 1
  `, [input.id, input.merchantId]);
  if (!existing) return false;

  database.run(`
    UPDATE refund_policies
    SET title = ?, content = ?, return_window_days = ?, updated_at = ?
    WHERE id = ? AND merchant_id = ? AND archived_at IS NULL
  `, [
    input.title,
    input.content,
    input.returnWindowDays,
    new Date().toISOString(),
    input.id,
    input.merchantId
  ]);
  persistDatabase(database);
  return true;
}

export async function setDefaultRefundPolicy(id: string, merchantId: string) {
  const database = await getDatabase();
  const existing = queryOne(database, `
    SELECT id FROM refund_policies WHERE id = ? AND merchant_id = ? AND archived_at IS NULL LIMIT 1
  `, [id, merchantId]);
  if (!existing) return false;

  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE refund_policies SET is_default = 0, updated_at = ?
      WHERE merchant_id = ? AND archived_at IS NULL
    `, [now, merchantId]);
    database.run(`
      UPDATE refund_policies SET is_default = 1, updated_at = ?
      WHERE id = ? AND merchant_id = ? AND archived_at IS NULL
    `, [now, id, merchantId]);
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return true;
}

export type ArchiveRefundPolicyResult = 'archived' | 'not_found';

export async function archiveRefundPolicy(id: string, merchantId: string): Promise<ArchiveRefundPolicyResult> {
  const database = await getDatabase();
  const policy = queryOne(database, `
    SELECT id FROM refund_policies
    WHERE id = ? AND merchant_id = ? AND archived_at IS NULL
    LIMIT 1
  `, [id, merchantId]);
  if (!policy) return 'not_found';

  const replacement = queryOne(database, `
    SELECT id FROM refund_policies
    WHERE merchant_id = ? AND id <> ? AND archived_at IS NULL
    ORDER BY is_default DESC, created_at ASC
    LIMIT 1
  `, [merchantId, id]);
  const now = new Date().toISOString();
  const replacementId = replacement ? String(replacement.id) : null;

  database.run('BEGIN');
  try {
    database.run(`
      UPDATE refund_policies
      SET is_default = 0, archived_at = ?, updated_at = ?
      WHERE id = ? AND merchant_id = ? AND archived_at IS NULL
    `, [now, now, id, merchantId]);
    if (replacementId) {
      database.run(`
        UPDATE refund_policies
        SET is_default = 1, updated_at = ?
        WHERE id = ? AND merchant_id = ? AND archived_at IS NULL
      `, [now, replacementId, merchantId]);
    }
    database.run(`
      UPDATE products
      SET refund_policy_id = ?, updated_at = ?
      WHERE merchant_id = ? AND refund_policy_id = ?
    `, [replacementId, now, merchantId, id]);
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return 'archived';
}

export async function getProductOfferDetails(input: {
  merchantId: string;
  shippingTemplateId: string | null;
  refundPolicyId: string | null;
  subtotalCents: number;
}): Promise<ProductOfferDetails> {
  const shippingTemplate = await getShippingTemplateForMerchant(input.shippingTemplateId, input.merchantId);
  if (!shippingTemplate) throw new Error('商品的运费模板不可用，请联系商家');
  const refundPolicy = await getRefundPolicyForMerchant(input.refundPolicyId, input.merchantId);
  if (!refundPolicy) throw new Error('商品的退款政策不可用，请联系商家');

  return {
    shippingTemplate,
    shippingCents: calculateShippingCents(shippingTemplate, input.subtotalCents),
    shippingDescription: describeShippingRule(shippingTemplate),
    refundPolicy
  };
}
