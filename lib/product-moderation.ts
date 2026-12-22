import { randomUUID } from 'node:crypto';
import { getDatabase, persistDatabase, queryAll, queryOne } from './db';
import { getMerchantKycEligibility } from './kyc';
import {
  getProductDisplayImageUrl,
  type ProductDisplayImageMode,
  type ProductIntroContent,
  type ProductIntroTemplate
} from './product-intro';
import {
  getProductById,
  mapProduct,
  type Product,
  type ProductReviewStatus
} from './products';
import {
  calculateShippingCents,
  describeShippingRule,
  getProductOfferDetails,
  getRefundPolicyForMerchant,
  getShippingTemplateForMerchant,
  type ProductOfferDetails,
  type RefundPolicy,
  type ShippingTemplate
} from './shipping';

export type ReviewDecision = 'approved' | 'rejected' | 'withdrawn';

export type ReviewSnapshot = {
  product: {
    id: string;
    merchantId: string;
    title: string;
    description: string;
    priceCents: number;
    stock: number;
    slug: string;
    imageUrl: string | null;
    enhancedImageUrl?: string | null;
    displayImageMode?: ProductDisplayImageMode;
    displayImageUrl?: string | null;
    introTemplate?: ProductIntroTemplate;
    intro?: ProductIntroContent | null;
    shippingTemplateId: string | null;
    refundPolicyId: string | null;
  };
  shippingTemplate: ShippingTemplate;
  refundPolicy: RefundPolicy;
  sandboxUsdPrice?: { priceCents: number; shippingCents: number } | null;
  capturedAt: string;
};

export type ProductReview = {
  id: string;
  productId: string;
  merchantId: string;
  submittedByUserId: string | null;
  status: ReviewDecision | 'pending';
  snapshot: ReviewSnapshot | null;
  snapshotJson: string;
  rejectionReason: string | null;
  reviewNote: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedByAdminId: string | null;
  reviewedByAdminName: string | null;
};

export type ModerationEvent = {
  id: string;
  productId: string;
  merchantId: string;
  adminId: string | null;
  adminName: string | null;
  merchantUserId: string | null;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
};

export type MerchantNotification = {
  id: string;
  merchantId: string;
  productId: string | null;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
};

export type AdminProductListItem = Product & {
  merchantName: string;
  merchantEmail: string;
  pendingReviewId: string | null;
  reviewCount: number;
  rejectionCount: number;
};

export type AdminProductDetail = {
  product: Product;
  merchantName: string;
  merchantEmail: string;
  pendingReview: ProductReview | null;
  reviews: ProductReview[];
  events: ModerationEvent[];
  eventPage: number;
  eventPageSize: number;
  eventTotal: number;
  eventTotalPages: number;
};

function parseJson(value: string | null): unknown {
  if (!value) return null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function mapReview(row: Record<string, unknown>): ProductReview {
  const snapshotJson = String(row.snapshot_json || '');
  const parsed = parseJson(snapshotJson);
  return {
    id: String(row.id),
    productId: String(row.product_id),
    merchantId: String(row.merchant_id),
    submittedByUserId: row.submitted_by_user_id ? String(row.submitted_by_user_id) : null,
    status: String(row.status) as ProductReview['status'],
    snapshot: parsed && typeof parsed === 'object' ? parsed as ReviewSnapshot : null,
    snapshotJson,
    rejectionReason: row.rejection_reason ? String(row.rejection_reason) : null,
    reviewNote: row.review_note ? String(row.review_note) : null,
    submittedAt: String(row.submitted_at),
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    reviewedByAdminId: row.reviewed_by_admin_id ? String(row.reviewed_by_admin_id) : null,
    reviewedByAdminName: row.reviewer_name ? String(row.reviewer_name) : null
  };
}

function mapEvent(row: Record<string, unknown>): ModerationEvent {
  const metadata = parseJson(row.metadata_json ? String(row.metadata_json) : null);
  return {
    id: String(row.id),
    productId: String(row.product_id),
    merchantId: String(row.merchant_id),
    adminId: row.admin_id ? String(row.admin_id) : null,
    adminName: row.admin_name ? String(row.admin_name) : null,
    merchantUserId: row.merchant_user_id ? String(row.merchant_user_id) : null,
    action: String(row.action),
    fromStatus: row.from_status ? String(row.from_status) : null,
    toStatus: row.to_status ? String(row.to_status) : null,
    reason: row.reason ? String(row.reason) : null,
    metadata: metadata && typeof metadata === 'object' ? metadata as Record<string, unknown> : null,
    createdAt: String(row.created_at)
  };
}

function mapNotification(row: Record<string, unknown>): MerchantNotification {
  return {
    id: String(row.id),
    merchantId: String(row.merchant_id),
    productId: row.product_id ? String(row.product_id) : null,
    type: String(row.type),
    title: String(row.title),
    body: String(row.body),
    link: row.link ? String(row.link) : null,
    readAt: row.read_at ? String(row.read_at) : null,
    createdAt: String(row.created_at)
  };
}

function insertEvent(
  database: Awaited<ReturnType<typeof getDatabase>>,
  input: {
    productId: string;
    merchantId: string;
    adminId?: string | null;
    merchantUserId?: string | null;
    action: string;
    fromStatus: string;
    toStatus: string;
    reason?: string | null;
    metadata?: Record<string, unknown>;
  }
) {
  database.run(`
    INSERT INTO product_moderation_events (
      id, product_id, merchant_id, admin_id, merchant_user_id,
      action, from_status, to_status, reason, metadata_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    `pme_${randomUUID().replaceAll('-', '').slice(0, 20)}`,
    input.productId,
    input.merchantId,
    input.adminId || null,
    input.merchantUserId || null,
    input.action,
    input.fromStatus,
    input.toStatus,
    input.reason || null,
    input.metadata ? JSON.stringify(input.metadata) : null,
    new Date().toISOString()
  ]);
}

function insertNotification(
  database: Awaited<ReturnType<typeof getDatabase>>,
  input: {
    merchantId: string;
    productId: string;
    type: string;
    title: string;
    body: string;
    link: string;
  }
) {
  database.run(`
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

export async function buildReviewSnapshot(product: Product) {
  const [shippingTemplate, refundPolicy] = await Promise.all([
    getShippingTemplateForMerchant(product.shippingTemplateId, product.merchantId),
    getRefundPolicyForMerchant(product.refundPolicyId, product.merchantId)
  ]);

  if (!shippingTemplate) throw new Error('商品的运费模板不可用，请重新选择');
  if (!refundPolicy) throw new Error('商品的退款政策不可用，请重新选择');

  return {
    product: {
      id: product.id,
      merchantId: product.merchantId,
      title: product.title,
      description: product.description,
      priceCents: product.priceCents,
      stock: product.stock,
      slug: product.slug,
      imageUrl: product.imageUrl,
      enhancedImageUrl: product.enhancedImageUrl,
      displayImageMode: product.displayImageMode,
      displayImageUrl: getProductDisplayImageUrl(product),
      introTemplate: product.introTemplate,
      intro: product.intro,
      shippingTemplateId: product.shippingTemplateId,
      refundPolicyId: product.refundPolicyId
    },
    shippingTemplate,
    refundPolicy,
    capturedAt: new Date().toISOString()
  } satisfies ReviewSnapshot;
}

export type SubmitProductResult =
  | { ok: true; reviewId: string }
  | { ok: false; reason: 'not_found' | 'pending' | 'published' | 'blocked' | 'invalid_product' | 'configuration' | 'kyc_required' | 'usd_price_required' };

export async function submitProductForReview(
  productId: string,
  merchantId: string,
  merchantUserId: string
): Promise<SubmitProductResult> {
  const product = await getProductById(productId, merchantId);
  if (!product) return { ok: false, reason: 'not_found' };
  if (product.status === 'published') return { ok: false, reason: 'published' };
  if (product.status === 'blocked') return { ok: false, reason: 'blocked' };
  if (product.reviewStatus === 'pending') return { ok: false, reason: 'pending' };
  const kyc = await getMerchantKycEligibility(merchantId);
  if (!kyc.approved) return { ok: false, reason: 'kyc_required' };
  if (!product.imageUrl || !product.title.trim() || !product.description.trim() || product.priceCents <= 0) {
    return { ok: false, reason: 'invalid_product' };
  }

  let snapshot: ReviewSnapshot;
  try {
    snapshot = await buildReviewSnapshot(product);
  } catch {
    return { ok: false, reason: 'configuration' };
  }

  const database = await getDatabase();
  const reviewId = `rev_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
  const now = new Date().toISOString();
  const previousLifecycle = product.status;
  if (process.env.FEWORI_STRIPE_SANDBOX === '1') {
    const price = queryOne(database, 'SELECT usd_cents, shipping_usd_cents FROM platform_product_prices WHERE product_id=? AND merchant_id=?', [product.id, merchantId]);
    if (!price || Number(price.usd_cents) < 50) {
      return { ok: false, reason: 'usd_price_required' };
    }
    snapshot.sandboxUsdPrice = { priceCents: Number(price.usd_cents), shippingCents: Number(price.shipping_usd_cents) };
  }

  database.run('BEGIN');
  try {
    database.run(`
      INSERT INTO product_reviews (
        id, product_id, merchant_id, submitted_by_user_id, status,
        snapshot_json, submitted_at
      ) VALUES (?, ?, ?, ?, 'pending', ?, ?)
    `, [reviewId, product.id, merchantId, merchantUserId, JSON.stringify(snapshot), now]);
    database.run(`
      UPDATE products
      SET review_status = 'pending', submitted_at = ?, reviewed_at = NULL,
          reviewed_by_admin_id = NULL, rejection_reason = NULL,
          review_internal_note = NULL, updated_at = ?
      WHERE id = ? AND merchant_id = ?
    `, [now, now, product.id, merchantId]);
    insertEvent(database, {
      productId: product.id,
      merchantId,
      merchantUserId,
      action: 'submitted',
      fromStatus: `${previousLifecycle}/${product.reviewStatus}`,
      toStatus: `${previousLifecycle}/pending`,
      metadata: { reviewId }
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return { ok: true, reviewId };
}

export type WithdrawReviewResult = 'withdrawn' | 'not_found' | 'not_pending';

export async function withdrawProductReview(
  productId: string,
  merchantId: string,
  merchantUserId: string
): Promise<WithdrawReviewResult> {
  const database = await getDatabase();
  const product = queryOne(database, `
    SELECT status, review_status FROM products WHERE id = ? AND merchant_id = ? LIMIT 1
  `, [productId, merchantId]);
  if (!product) return 'not_found';
  if (String(product.review_status) !== 'pending') return 'not_pending';

  const pending = queryOne(database, `
    SELECT id FROM product_reviews
    WHERE product_id = ? AND merchant_id = ? AND status = 'pending'
    LIMIT 1
  `, [productId, merchantId]);
  if (!pending) return 'not_pending';

  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE product_reviews SET status = 'withdrawn', reviewed_at = ? WHERE id = ?
    `, [now, String(pending.id)]);
    database.run(`
      UPDATE products
      SET review_status = 'not_submitted', submitted_at = NULL, updated_at = ?
      WHERE id = ? AND merchant_id = ?
    `, [now, productId, merchantId]);
    insertEvent(database, {
      productId,
      merchantId,
      merchantUserId,
      action: 'withdrawn',
      fromStatus: `${String(product.status)}/pending`,
      toStatus: `${String(product.status)}/not_submitted`,
      metadata: { reviewId: String(pending.id) }
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return 'withdrawn';
}

export type ReviewActionResult =
  | { ok: true; slug: string; productId: string }
  | { ok: false; reason: 'not_found' | 'not_pending' | 'invalid_reason' | 'invalid_snapshot' | 'kyc_required' };

export async function approveProductReview(
  reviewId: string,
  adminId: string,
  note?: string
): Promise<ReviewActionResult> {
  const database = await getDatabase();
  const reviewRow = queryOne(database, `
    SELECT * FROM product_reviews WHERE id = ? LIMIT 1
  `, [reviewId]);
  if (!reviewRow) return { ok: false, reason: 'not_found' };
  if (String(reviewRow.status) !== 'pending') return { ok: false, reason: 'not_pending' };

  const review = mapReview(reviewRow);
  if (!review.snapshot) return { ok: false, reason: 'invalid_snapshot' };
  const product = await getProductById(review.productId, review.merchantId);
  if (!product) return { ok: false, reason: 'not_found' };
  if (product.status === 'blocked' || product.reviewStatus !== 'pending') {
    return { ok: false, reason: 'not_pending' };
  }
  const kyc = await getMerchantKycEligibility(review.merchantId);
  if (!kyc.approved) return { ok: false, reason: 'kyc_required' };

  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE product_reviews
      SET status = 'approved', reviewed_at = ?, reviewed_by_admin_id = ?, review_note = ?
      WHERE id = ? AND status = 'pending'
    `, [now, adminId, note?.trim() || null, reviewId]);
    if (database.getRowsModified() !== 1) {
      database.run('ROLLBACK');
      return { ok: false, reason: 'not_pending' };
    }
    if (process.env.FEWORI_STRIPE_SANDBOX === '1') {
      const price = queryOne(database, 'SELECT usd_cents, shipping_usd_cents FROM platform_product_prices WHERE product_id=? AND merchant_id=?', [review.productId, review.merchantId]);
      const snap = review.snapshot.sandboxUsdPrice;
      if ((price && (!snap || price.usd_cents !== snap.priceCents || price.shipping_usd_cents !== snap.shippingCents)) || (!price && snap)) {
        database.run('ROLLBACK');
        return { ok: false, reason: 'invalid_snapshot' };
      }
    }
    database.run(`
      UPDATE products
      SET status = 'published', review_status = 'approved', reviewed_at = ?,
          reviewed_by_admin_id = ?, rejection_reason = NULL, review_internal_note = ?,
          approved_shipping_snapshot = ?, approved_refund_snapshot = ?,
          published_at = COALESCE(published_at, ?), updated_at = ?
      WHERE id = ? AND merchant_id = ?
    `, [
      now,
      adminId,
      note?.trim() || null,
      JSON.stringify(review.snapshot.shippingTemplate),
      JSON.stringify(review.snapshot.refundPolicy),
      now,
      now,
      review.productId,
      review.merchantId
    ]);
    insertEvent(database, {
      productId: review.productId,
      merchantId: review.merchantId,
      adminId,
      action: 'approved',
      fromStatus: `${product.status}/pending`,
      toStatus: 'published/approved',
      metadata: { reviewId }
    });
    insertNotification(database, {
      merchantId: review.merchantId,
      productId: review.productId,
      type: 'product_approved',
      title: '商品审核已通过',
      body: `「${review.snapshot.product.title}」已通过平台审核并自动发布。`,
      link: `/merchant/products/${encodeURIComponent(review.productId)}/edit`
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return { ok: true, slug: product.slug, productId: product.id };
}

export async function rejectProductReview(
  reviewId: string,
  adminId: string,
  reason: string,
  note?: string
): Promise<ReviewActionResult> {
  const trimmedReason = reason.trim();
  if (!trimmedReason) return { ok: false, reason: 'invalid_reason' };

  const database = await getDatabase();
  const reviewRow = queryOne(database, `
    SELECT * FROM product_reviews WHERE id = ? LIMIT 1
  `, [reviewId]);
  if (!reviewRow) return { ok: false, reason: 'not_found' };
  if (String(reviewRow.status) !== 'pending') return { ok: false, reason: 'not_pending' };

  const review = mapReview(reviewRow);
  const product = await getProductById(review.productId, review.merchantId);
  if (!product) return { ok: false, reason: 'not_found' };
  if (product.status === 'blocked' || product.reviewStatus !== 'pending') {
    return { ok: false, reason: 'not_pending' };
  }

  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE product_reviews
      SET status = 'rejected', rejection_reason = ?, review_note = ?,
          reviewed_at = ?, reviewed_by_admin_id = ?
      WHERE id = ? AND status = 'pending'
    `, [trimmedReason, note?.trim() || null, now, adminId, reviewId]);
    database.run(`
      UPDATE products
      SET review_status = 'rejected', rejection_reason = ?, review_internal_note = ?,
          reviewed_at = ?, reviewed_by_admin_id = ?, updated_at = ?
      WHERE id = ? AND merchant_id = ?
    `, [trimmedReason, note?.trim() || null, now, adminId, now, review.productId, review.merchantId]);
    insertEvent(database, {
      productId: review.productId,
      merchantId: review.merchantId,
      adminId,
      action: 'rejected',
      fromStatus: `${product.status}/pending`,
      toStatus: `${product.status}/rejected`,
      reason: trimmedReason,
      metadata: { reviewId }
    });
    insertNotification(database, {
      merchantId: review.merchantId,
      productId: review.productId,
      type: 'product_rejected',
      title: '商品审核未通过',
      body: `「${review.snapshot?.product.title || product.title}」需要修改：${trimmedReason}`,
      link: `/merchant/products/${encodeURIComponent(review.productId)}/edit`
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return { ok: true, slug: product.slug, productId: product.id };
}

export type BlockProductResult = 'blocked' | 'not_found' | 'already_blocked' | 'invalid_reason';

export async function blockProduct(
  productId: string,
  adminId: string,
  reason: string
): Promise<BlockProductResult> {
  const trimmedReason = reason.trim();
  if (!trimmedReason) return 'invalid_reason';

  const database = await getDatabase();
  const product = await getProductById(productId);
  if (!product) return 'not_found';
  if (product.status === 'blocked') return 'already_blocked';

  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE product_reviews
      SET status = 'rejected', rejection_reason = ?, reviewed_at = ?, reviewed_by_admin_id = ?,
          review_note = COALESCE(review_note, '商品被平台封禁，本轮审核终止')
      WHERE product_id = ? AND status = 'pending'
    `, [`平台封禁：${trimmedReason}`, now, adminId, productId]);
    database.run(`
      UPDATE products
      SET status = 'blocked', review_status = 'not_submitted', submitted_at = NULL,
          blocked_reason = ?, blocked_at = ?, blocked_by_admin_id = ?, updated_at = ?
      WHERE id = ?
    `, [trimmedReason, now, adminId, now, productId]);
    insertEvent(database, {
      productId,
      merchantId: product.merchantId,
      adminId,
      action: 'blocked',
      fromStatus: `${product.status}/${product.reviewStatus}`,
      toStatus: 'blocked/not_submitted',
      reason: trimmedReason
    });
    insertNotification(database, {
      merchantId: product.merchantId,
      productId,
      type: 'product_blocked',
      title: '商品已被平台封禁',
      body: `「${product.title}」已被平台封禁：${trimmedReason}`,
      link: `/merchant/products/${encodeURIComponent(productId)}/edit`
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return 'blocked';
}

export type RestoreProductResult = 'restored' | 'not_found' | 'not_blocked';

export async function restoreBlockedProduct(
  productId: string,
  adminId: string,
  reason?: string
): Promise<RestoreProductResult> {
  const database = await getDatabase();
  const product = await getProductById(productId);
  if (!product) return 'not_found';
  if (product.status !== 'blocked') return 'not_blocked';

  const now = new Date().toISOString();
  database.run('BEGIN');
  try {
    database.run(`
      UPDATE products
      SET status = 'offline', review_status = 'not_submitted', submitted_at = NULL,
          blocked_reason = NULL, blocked_at = NULL, blocked_by_admin_id = NULL, updated_at = ?
      WHERE id = ?
    `, [now, productId]);
    insertEvent(database, {
      productId,
      merchantId: product.merchantId,
      adminId,
      action: 'restored',
      fromStatus: 'blocked/not_submitted',
      toStatus: 'offline/not_submitted',
      reason: reason?.trim() || null,
      metadata: { previousBlockedReason: product.blockedReason }
    });
    insertNotification(database, {
      merchantId: product.merchantId,
      productId,
      type: 'product_restored',
      title: '商品限制已解除',
      body: `「${product.title}」已恢复为已下架状态，请修改后重新提交审核。`,
      link: `/merchant/products/${encodeURIComponent(productId)}/edit`
    });
    database.run('COMMIT');
    persistDatabase(database);
  } catch (error) {
    database.run('ROLLBACK');
    throw error;
  }

  return 'restored';
}

export async function listAdminProducts(filters?: {
  status?: string;
  q?: string;
  merchantId?: string;
}): Promise<AdminProductListItem[]> {
  const database = await getDatabase();
  const status = filters?.status || 'all';
  const search = (filters?.q || '').trim().toLowerCase();
  const merchantId = filters?.merchantId || '';
  const rows = queryAll(database, `
    SELECT
      p.*, m.name AS merchant_name, COALESCE(u.email, '') AS merchant_email,
      (SELECT id FROM product_reviews r WHERE r.product_id = p.id AND r.status = 'pending' LIMIT 1) AS pending_review_id,
      (SELECT COUNT(*) FROM product_reviews r WHERE r.product_id = p.id) AS review_count,
      (SELECT COUNT(*) FROM product_reviews r WHERE r.product_id = p.id AND r.status = 'rejected') AS rejection_count
    FROM products p
    JOIN merchants m ON m.id = p.merchant_id
    LEFT JOIN merchant_users u ON u.merchant_id = m.id
    WHERE (? = '' OR LOWER(p.title) LIKE ? OR LOWER(p.slug) LIKE ? OR LOWER(m.name) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ?)
      AND (? = '' OR p.merchant_id = ?)
      AND (
        ? = 'all'
        OR (? = 'pending' AND p.review_status = 'pending' AND p.status <> 'blocked')
        OR (? = 'rejected' AND p.review_status = 'rejected' AND p.status <> 'blocked')
        OR (? = 'published' AND p.status = 'published')
        OR (? = 'offline' AND p.status = 'offline' AND p.review_status <> 'pending')
        OR (? = 'blocked' AND p.status = 'blocked')
        OR (? = 'not_submitted' AND p.review_status = 'not_submitted' AND p.status IN ('draft', 'offline'))
      )
    ORDER BY
      CASE WHEN p.review_status = 'pending' AND p.status <> 'blocked' THEN 0 ELSE 1 END,
      COALESCE(p.submitted_at, p.updated_at) ASC,
      p.created_at DESC
  `, [
    search,
    `%${search}%`,
    `%${search}%`,
    `%${search}%`,
    `%${search}%`,
    merchantId,
    merchantId,
    status,
    status,
    status,
    status,
    status,
    status,
    status
  ]);

  return rows.map(row => ({
    ...mapProduct(row),
    merchantName: String(row.merchant_name),
    merchantEmail: String(row.merchant_email || ''),
    pendingReviewId: row.pending_review_id ? String(row.pending_review_id) : null,
    reviewCount: Number(row.review_count || 0),
    rejectionCount: Number(row.rejection_count || 0)
  }));
}

export async function getAdminProductDetail(
  id: string,
  pagination?: { eventPage?: number; eventPageSize?: number }
): Promise<AdminProductDetail | null> {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT p.*, m.name AS merchant_name, COALESCE(u.email, '') AS merchant_email
    FROM products p
    JOIN merchants m ON m.id = p.merchant_id
    LEFT JOIN merchant_users u ON u.merchant_id = m.id
    WHERE p.id = ?
    LIMIT 1
  `, [id]);
  if (!row) return null;

  const reviews = queryAll(database, `
    SELECT r.*, a.name AS reviewer_name
    FROM product_reviews r
    LEFT JOIN admin_users a ON a.id = r.reviewed_by_admin_id
    WHERE r.product_id = ?
    ORDER BY r.submitted_at DESC
  `, [id]).map(mapReview);
  const eventPageSize = Math.min(20, Math.max(1, Math.trunc(pagination?.eventPageSize || 5)));
  const eventCount = queryOne(database, `
    SELECT COUNT(*) AS total
    FROM product_moderation_events
    WHERE product_id = ?
  `, [id]);
  const eventTotal = Number(eventCount?.total || 0);
  const eventTotalPages = Math.max(1, Math.ceil(eventTotal / eventPageSize));
  const eventPage = Math.min(
    eventTotalPages,
    Math.max(1, Math.trunc(pagination?.eventPage || 1))
  );
  const events = queryAll(database, `
    SELECT e.*, a.name AS admin_name
    FROM product_moderation_events e
    LEFT JOIN admin_users a ON a.id = e.admin_id
    WHERE e.product_id = ?
    ORDER BY e.created_at DESC, e.id DESC
    LIMIT ? OFFSET ?
  `, [id, eventPageSize, (eventPage - 1) * eventPageSize]).map(mapEvent);

  return {
    product: mapProduct(row),
    merchantName: String(row.merchant_name),
    merchantEmail: String(row.merchant_email || ''),
    pendingReview: reviews.find(review => review.status === 'pending') || null,
    reviews,
    events,
    eventPage,
    eventPageSize,
    eventTotal,
    eventTotalPages
  };
}

export async function getModerationCounts() {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT
      SUM(CASE WHEN review_status = 'pending' AND status <> 'blocked' THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN review_status = 'rejected' AND status <> 'blocked' THEN 1 ELSE 0 END) AS rejected,
      SUM(CASE WHEN status = 'blocked' THEN 1 ELSE 0 END) AS blocked,
      SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published,
      SUM(CASE WHEN status = 'offline' AND review_status <> 'pending' THEN 1 ELSE 0 END) AS offline,
      SUM(CASE WHEN review_status = 'not_submitted' AND status IN ('draft', 'offline') THEN 1 ELSE 0 END) AS not_submitted,
      COUNT(*) AS total
    FROM products
  `);
  return {
    pending: Number(row?.pending || 0),
    rejected: Number(row?.rejected || 0),
    blocked: Number(row?.blocked || 0),
    published: Number(row?.published || 0),
    offline: Number(row?.offline || 0),
    notSubmitted: Number(row?.not_submitted || 0),
    total: Number(row?.total || 0)
  };
}

export async function listMerchantNotifications(merchantId: string): Promise<MerchantNotification[]> {
  const database = await getDatabase();
  const rows = queryAll(database, `
    SELECT * FROM merchant_notifications WHERE merchant_id = ? ORDER BY created_at DESC
  `, [merchantId]);
  return rows.map(mapNotification);
}

export async function getUnreadNotificationCount(merchantId: string) {
  const database = await getDatabase();
  const row = queryOne(database, `
    SELECT COUNT(*) AS count FROM merchant_notifications
    WHERE merchant_id = ? AND read_at IS NULL
  `, [merchantId]);
  return Number(row?.count || 0);
}

export async function markNotificationRead(merchantId: string, notificationId: string) {
  const database = await getDatabase();
  const now = new Date().toISOString();
  database.run(`
    UPDATE merchant_notifications SET read_at = COALESCE(read_at, ?)
    WHERE id = ? AND merchant_id = ?
  `, [now, notificationId, merchantId]);
  persistDatabase(database);
}

export async function markAllNotificationsRead(merchantId: string) {
  const database = await getDatabase();
  const now = new Date().toISOString();
  database.run(`
    UPDATE merchant_notifications SET read_at = COALESCE(read_at, ?)
    WHERE merchant_id = ? AND read_at IS NULL
  `, [now, merchantId]);
  persistDatabase(database);
}

function isShippingTemplate(value: unknown): value is ShippingTemplate {
  return Boolean(value && typeof value === 'object' && 'name' in value && 'rateType' in value);
}

function isRefundPolicy(value: unknown): value is RefundPolicy {
  return Boolean(value && typeof value === 'object' && 'title' in value && 'content' in value);
}

export async function getApprovedProductOfferDetails(
  product: Product,
  subtotalCents: number
): Promise<ProductOfferDetails> {
  const shipping = parseJson(product.approvedShippingSnapshot);
  const refund = parseJson(product.approvedRefundSnapshot);

  if (isShippingTemplate(shipping) && isRefundPolicy(refund)) {
    return {
      shippingTemplate: shipping,
      shippingCents: calculateShippingCents(shipping, subtotalCents),
      shippingDescription: describeShippingRule(shipping),
      refundPolicy: refund
    };
  }

  return getProductOfferDetails({
    merchantId: product.merchantId,
    shippingTemplateId: product.shippingTemplateId,
    refundPolicyId: product.refundPolicyId,
    subtotalCents
  });
}

export function getReviewDecisionLabel(status: ProductReviewStatus | ReviewDecision) {
  if (status === 'pending') return '待审核';
  if (status === 'approved') return '已通过';
  if (status === 'rejected') return '已驳回';
  if (status === 'withdrawn') return '已撤回';
  return '未提交';
}
