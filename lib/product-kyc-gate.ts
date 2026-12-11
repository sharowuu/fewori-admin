import { randomUUID } from 'node:crypto';
import { queryAll, type Database } from './db';

export type KycOfflinedProduct = {
  id: string;
  slug: string;
  title: string;
};

export function offlinePublishedProductsForKyc(
  database: Database,
  input: {
    merchantId: string;
    reason: string;
    adminId?: string | null;
  }
): KycOfflinedProduct[] {
  const products = queryAll(database, `
    SELECT id, slug, title
    FROM products
    WHERE merchant_id = ? AND status = 'published'
    ORDER BY created_at ASC
  `, [input.merchantId]);
  if (products.length === 0) return [];

  const now = new Date().toISOString();
  const offlined = products.map(product => ({
    id: String(product.id),
    slug: String(product.slug),
    title: String(product.title)
  }));

  for (const product of offlined) {
    database.run(`
      UPDATE products
      SET status = 'offline', review_status = 'not_submitted',
          submitted_at = NULL, reviewed_at = NULL, reviewed_by_admin_id = NULL,
          rejection_reason = NULL, review_internal_note = NULL, updated_at = ?
      WHERE id = ? AND merchant_id = ? AND status = 'published'
    `, [now, product.id, input.merchantId]);

    database.run(`
      INSERT INTO product_moderation_events (
        id, product_id, merchant_id, admin_id, merchant_user_id,
        action, from_status, to_status, reason, metadata_json, created_at
      ) VALUES (?, ?, ?, ?, NULL, 'kyc_gate_offline', 'published/approved', 'offline/not_submitted', ?, ?, ?)
    `, [
      `pme_${randomUUID().replaceAll('-', '').slice(0, 20)}`,
      product.id,
      input.merchantId,
      input.adminId || null,
      input.reason,
      JSON.stringify({ source: 'kyc_publish_gate' }),
      now
    ]);

    database.run(`
      INSERT INTO merchant_notifications (
        id, merchant_id, product_id, type, title, body, link, created_at
      ) VALUES (?, ?, ?, 'product_kyc_gate_offline', '商品已因支付资质失效下架', ?, ?, ?)
    `, [
      `ntf_${randomUUID().replaceAll('-', '').slice(0, 20)}`,
      input.merchantId,
      product.id,
      `「${product.title}」已停止展示。${input.reason} 支付资质审核通过后，请重新提交商品审核。`,
      `/merchant/products/${encodeURIComponent(product.id)}/edit`,
      now
    ]);
  }

  return offlined;
}
