import { randomUUID } from 'node:crypto';
import { getDatabase, persistDatabase, queryAll, queryOne, writeDatabase } from './db';
import { ensureMerchantShippingDefaults } from './shipping';
import {
  DEFAULT_INTRO_TEMPLATE,
  normalizeDisplayImageMode,
  normalizeIntroTemplate,
  parseProductIntroJson,
  serializeProductIntro,
  type ProductDisplayImageMode,
  type ProductIntroContent,
  type ProductIntroTemplate
} from './product-intro';

export const DEMO_MERCHANT_ID = 'mer_1';

export type ProductStatus = 'draft' | 'published' | 'offline' | 'blocked';
export type ProductReviewStatus = 'not_submitted' | 'pending' | 'rejected' | 'approved';
export type ProductLifecycleStatus = ProductStatus | 'pending_review' | 'rejected';

export type Product = {
  id: string;
  merchantId: string;
  title: string;
  description: string;
  priceCents: number;
  stock: number;
  slug: string;
  imageUrl: string | null;
  shippingTemplateId: string | null;
  refundPolicyId: string | null;
  status: ProductStatus;
  reviewStatus: ProductReviewStatus;
  submittedAt: string | null;
  reviewedAt: string | null;
  reviewedByAdminId: string | null;
  rejectionReason: string | null;
  reviewInternalNote: string | null;
  blockedReason: string | null;
  blockedAt: string | null;
  blockedByAdminId: string | null;
  approvedShippingSnapshot: string | null;
  approvedRefundSnapshot: string | null;
  introTemplate: ProductIntroTemplate;
  intro: ProductIntroContent | null;
  enhancedImageUrl: string | null;
  displayImageMode: ProductDisplayImageMode;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
};

export function getProductLifecycleStatus(product: Pick<Product, 'status' | 'reviewStatus'>): ProductLifecycleStatus {
  if (product.status === 'blocked') return 'blocked';
  if (product.reviewStatus === 'pending') return 'pending_review';
  if (product.reviewStatus === 'rejected') return 'rejected';
  return product.status;
}

export function getProductLifecycleLabel(status: ProductLifecycleStatus) {
  if (status === 'draft') return '草稿';
  if (status === 'pending_review') return '待审核';
  if (status === 'rejected') return '已驳回';
  if (status === 'published') return '已发布';
  if (status === 'offline') return '已下架';
  return '平台封禁';
}

export function mapProduct(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    merchantId: String(row.merchant_id),
    title: String(row.title),
    description: String(row.description),
    priceCents: Number(row.price_cents),
    stock: Number(row.stock),
    slug: String(row.slug),
    imageUrl: row.image_url ? String(row.image_url) : null,
    shippingTemplateId: row.shipping_template_id ? String(row.shipping_template_id) : null,
    refundPolicyId: row.refund_policy_id ? String(row.refund_policy_id) : null,
    status: String(row.status) as ProductStatus,
    reviewStatus: String(row.review_status || 'not_submitted') as ProductReviewStatus,
    submittedAt: row.submitted_at ? String(row.submitted_at) : null,
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    reviewedByAdminId: row.reviewed_by_admin_id ? String(row.reviewed_by_admin_id) : null,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    reviewInternalNote: row.review_internal_note ? String(row.review_internal_note) : null,
    blockedReason: row.blocked_reason ? String(row.blocked_reason) : null,
    blockedAt: row.blocked_at ? String(row.blocked_at) : null,
    blockedByAdminId: row.blocked_by_admin_id ? String(row.blocked_by_admin_id) : null,
    approvedShippingSnapshot: row.approved_shipping_snapshot ? String(row.approved_shipping_snapshot) : null,
    approvedRefundSnapshot: row.approved_refund_snapshot ? String(row.approved_refund_snapshot) : null,
    introTemplate: normalizeIntroTemplate(row.intro_template),
    intro: parseProductIntroJson(row.intro_json ? String(row.intro_json) : null),
    enhancedImageUrl: row.enhanced_image_url ? String(row.enhanced_image_url) : null,
    displayImageMode: normalizeDisplayImageMode(row.display_image_mode),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    publishedAt: row.published_at ? String(row.published_at) : null
  };
}

function slugify(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .trim()
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'product';
}

async function createUniqueSlug(title: string) {
  const database = await getDatabase();
  const base = slugify(title);
  let slug = base;
  let suffix = 2;

  while (queryOne(database, 'SELECT 1 AS found FROM products WHERE slug = ?', [slug])) {
    slug = `${base}-${suffix}`;
    suffix += 1;
  }

  return slug;
}

export async function listProducts(merchantId = DEMO_MERCHANT_ID) {
  await ensureMerchantShippingDefaults(merchantId);
  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT *
    FROM products
    WHERE merchant_id = ?
    ORDER BY created_at DESC
  `, [merchantId]);

  return rows.map(mapProduct);
}

export async function getProductCounts(merchantId = DEMO_MERCHANT_ID) {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN review_status = 'pending' AND status <> 'blocked' THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN review_status = 'rejected' AND status <> 'blocked' THEN 1 ELSE 0 END) AS rejected,
      SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
      SUM(CASE WHEN status = 'blocked' THEN 1 ELSE 0 END) AS blocked,
      SUM(CASE WHEN status = 'draft' AND review_status = 'not_submitted' THEN 1 ELSE 0 END) AS drafts,
      SUM(CASE WHEN status = 'offline' AND review_status = 'not_submitted' THEN 1 ELSE 0 END) AS offline,
      SUM(CASE WHEN stock < 10 THEN 1 ELSE 0 END) AS low_stock
    FROM products
    WHERE merchant_id = ?
  `, [merchantId]);

  return {
    total: Number(row?.total || 0),
    pending: Number(row?.pending || 0),
    rejected: Number(row?.rejected || 0),
    published: Number(row?.published || 0),
    blocked: Number(row?.blocked || 0),
    drafts: Number(row?.drafts || 0),
    offline: Number(row?.offline || 0),
    lowStock: Number(row?.low_stock || 0)
  };
}

export async function createProduct(input: {
  merchantId?: string;
  title: string;
  description: string;
  priceCents: number;
  stock: number;
  imageUrl: string;
  shippingTemplateId: string;
  refundPolicyId: string | null;
  introTemplate?: ProductIntroTemplate;
  intro?: ProductIntroContent | null;
  enhancedImageUrl?: string | null;
  displayImageMode?: ProductDisplayImageMode;
}) {
  const database = await getDatabase();
  const id = `prd_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
  const merchantId = input.merchantId || DEMO_MERCHANT_ID;
  const now = new Date().toISOString();
  const slug = await createUniqueSlug(input.title);

  const introTemplate = normalizeIntroTemplate(input.introTemplate ?? DEFAULT_INTRO_TEMPLATE);
  const introJson = serializeProductIntro(input.intro);
  const enhancedImageUrl = input.enhancedImageUrl || null;
  const displayImageMode = enhancedImageUrl ? normalizeDisplayImageMode(input.displayImageMode) : 'original';

  writeDatabase(database, `
    INSERT INTO products (
      id, merchant_id, title, description, price_cents, stock, slug, image_url,
      shipping_template_id, refund_policy_id, status, review_status,
      intro_template, intro_json, enhanced_image_url, display_image_mode,
      created_at, updated_at, published_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 'not_submitted', ?, ?, ?, ?, ?, ?, NULL)
  `, [
    id,
    merchantId,
    input.title,
    input.description,
    input.priceCents,
    input.stock,
    slug,
    input.imageUrl,
    input.shippingTemplateId,
    input.refundPolicyId,
    introTemplate,
    introJson,
    enhancedImageUrl,
    displayImageMode,
    now,
    now
  ]);

  return id;
}

export async function getMerchantTradingStatus(merchantId: string): Promise<'active' | 'suspended' | null> {
  const database = await getDatabase();
  const row = queryOne(database, `SELECT status FROM merchants WHERE id = ? LIMIT 1`, [merchantId]);
  if (!row) return null;
  return String(row.status) as 'active' | 'suspended';
}

export async function getPublishedProductBySlug(slug: string) {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT p.*
    FROM products p
    WHERE p.status = 'published' AND p.review_status = 'approved' AND p.slug = ?
      AND EXISTS (
        SELECT 1 FROM merchant_kyc_cases k
        WHERE k.merchant_id = p.merchant_id
          AND k.status = 'approved'
          AND (k.expires_at IS NULL OR k.expires_at > ?)
      )
    LIMIT 1
  `, [slug, new Date().toISOString()]);

  if (!row) return null;

  const product = mapProduct(row);
  if (!product.shippingTemplateId) {
    await ensureMerchantShippingDefaults(product.merchantId);
  }
  return product;
}

export async function getProductById(id: string, merchantId?: string) {
  const database = await getDatabase();
  const row = merchantId
    ? queryOne(database, 'SELECT * FROM products WHERE id = ? AND merchant_id = ? LIMIT 1', [id, merchantId])
    : queryOne(database, 'SELECT * FROM products WHERE id = ? LIMIT 1', [id]);

  return row ? mapProduct(row) : null;
}

export type UpdateProductResult = 'updated' | 'not_found' | 'pending_review' | 'published' | 'blocked';

export async function updateProduct(input: {
  id: string;
  title: string;
  description: string;
  priceCents: number;
  stock: number;
  imageUrl: string;
  shippingTemplateId: string;
  refundPolicyId: string | null;
  introTemplate?: ProductIntroTemplate;
  intro?: ProductIntroContent | null;
  enhancedImageUrl?: string | null;
  displayImageMode?: ProductDisplayImageMode;
  merchantId?: string;
}): Promise<UpdateProductResult> {
  const database = await getDatabase();
  const merchantId = input.merchantId || DEMO_MERCHANT_ID;
  const existing = queryOne(database, `
    SELECT status, review_status FROM products WHERE id = ? AND merchant_id = ? LIMIT 1
  `, [input.id, merchantId]);
  if (!existing) return 'not_found';
  if (String(existing.review_status) === 'pending') return 'pending_review';
  if (String(existing.status) === 'published') return 'published';
  if (String(existing.status) === 'blocked') return 'blocked';

  const now = new Date().toISOString();
  const introTemplate = normalizeIntroTemplate(input.introTemplate ?? DEFAULT_INTRO_TEMPLATE);
  const introJson = serializeProductIntro(input.intro);
  const enhancedImageUrl = input.enhancedImageUrl || null;
  const displayImageMode = enhancedImageUrl ? normalizeDisplayImageMode(input.displayImageMode) : 'original';
  writeDatabase(database, `
    UPDATE products
    SET title = ?, description = ?, price_cents = ?, stock = ?, image_url = ?,
        shipping_template_id = ?, refund_policy_id = ?,
        intro_template = ?, intro_json = ?, enhanced_image_url = ?, display_image_mode = ?,
        updated_at = ?
    WHERE id = ? AND merchant_id = ?
  `, [
    input.title,
    input.description,
    input.priceCents,
    input.stock,
    input.imageUrl,
    input.shippingTemplateId,
    input.refundPolicyId,
    introTemplate,
    introJson,
    enhancedImageUrl,
    displayImageMode,
    now,
    input.id,
    merchantId
  ]);

  return 'updated';
}

export async function updatePublishedProductStock(input: {
  id: string;
  merchantId: string;
  stock: number;
}) {
  const database = await getDatabase();
  const existing = queryOne(database, `
    SELECT status, review_status FROM products WHERE id = ? AND merchant_id = ? LIMIT 1
  `, [input.id, input.merchantId]);
  if (!existing) return 'not_found' as const;
  if (String(existing.status) !== 'published' || String(existing.review_status) !== 'approved') {
    return 'not_published' as const;
  }

  writeDatabase(database, `
    UPDATE products SET stock = ?, updated_at = ? WHERE id = ? AND merchant_id = ?
  `, [input.stock, new Date().toISOString(), input.id, input.merchantId]);
  return 'updated' as const;
}

export async function setProductOfflineForEdit(id: string, merchantId: string) {
  const database = await getDatabase();
  const existing = queryOne(database, `
    SELECT status FROM products WHERE id = ? AND merchant_id = ? LIMIT 1
  `, [id, merchantId]);
  if (!existing || String(existing.status) !== 'published') return false;

  const now = new Date().toISOString();
  writeDatabase(database, `
    UPDATE products
    SET status = 'offline', review_status = 'not_submitted',
        submitted_at = NULL, reviewed_at = NULL, reviewed_by_admin_id = NULL,
        rejection_reason = NULL, review_internal_note = NULL, updated_at = ?
    WHERE id = ? AND merchant_id = ?
  `, [now, id, merchantId]);
  return true;
}

export type DeleteProductResult =
  | { ok: true; imageUrl: string | null; enhancedImageUrl: string | null }
  | { ok: false; reason: 'not_found' | 'pending_review' | 'published' | 'blocked' | 'has_orders' | 'previously_published' };

export async function deleteProduct(id: string, merchantId: string): Promise<DeleteProductResult> {
  const database = await getDatabase();
  const product = queryOne(database, `
    SELECT id, image_url, enhanced_image_url, status, review_status, published_at
    FROM products WHERE id = ? AND merchant_id = ? LIMIT 1
  `, [id, merchantId]);
  if (!product) return { ok: false, reason: 'not_found' };
  if (String(product.review_status) === 'pending') return { ok: false, reason: 'pending_review' };
  if (String(product.status) === 'published') return { ok: false, reason: 'published' };
  if (String(product.status) === 'blocked') return { ok: false, reason: 'blocked' };
  if (product.published_at) return { ok: false, reason: 'previously_published' };

  const order = queryOne(database, 'SELECT 1 AS found FROM orders WHERE product_id = ? LIMIT 1', [id]);
  if (order) return { ok: false, reason: 'has_orders' };

  database.run('BEGIN');
  try {
    database.run('DELETE FROM merchant_notifications WHERE product_id = ?', [id]);
    database.run('DELETE FROM product_moderation_events WHERE product_id = ?', [id]);
    database.run('DELETE FROM product_reviews WHERE product_id = ?', [id]);
    database.run('DELETE FROM products WHERE id = ? AND merchant_id = ?', [id, merchantId]);
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return { ok: true, imageUrl: product.image_url ? String(product.image_url) : null, enhancedImageUrl: product.enhanced_image_url ? String(product.enhanced_image_url) : null };
}
