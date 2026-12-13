import { getDatabase, queryAll, queryOne, writeDatabase } from './db';
import type { ProductReviewStatus, ProductStatus } from './products';

export type MerchantSummary = {
  id: string;
  name: string;
  email: string;
  status: 'active' | 'suspended';
  createdAt: string;
  productCount: number;
  publishedProductCount: number;
  orderCount: number;
  paidOrderCount: number;
  grossRevenueCents: number;
};

export type PlatformSummary = {
  merchantCount: number;
  activeMerchantCount: number;
  suspendedMerchantCount: number;
  productCount: number;
  publishedProductCount: number;
  buyerCount: number;
  orderCount: number;
  paidOrderCount: number;
  grossRevenueCents: number;
  awaitingSettlementCents: number;
};

export async function getPlatformSummary(): Promise<PlatformSummary> {
  const database = await getDatabase();
  const merchants = queryOne(database, `
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspended
    FROM merchants
  `);
  const products = queryOne(database, `
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published
    FROM products
  `);
  const buyers = queryOne(database, 'SELECT COUNT(*) AS total FROM buyer_users');
  const orders = queryOne(database, `
    SELECT COUNT(*) AS total,
      SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid,
      SUM(CASE WHEN status = 'paid' AND currency = 'CNY' THEN total_cents ELSE 0 END) AS revenue,
      SUM(CASE WHEN status = 'paid' AND currency = 'CNY' AND (settlement_available_at IS NULL OR julianday(settlement_available_at) > julianday('now')) THEN total_cents ELSE 0 END) AS awaiting
    FROM orders
  `);

  return {
    merchantCount: Number(merchants?.total || 0),
    activeMerchantCount: Number(merchants?.active || 0),
    suspendedMerchantCount: Number(merchants?.suspended || 0),
    productCount: Number(products?.total || 0),
    publishedProductCount: Number(products?.published || 0),
    buyerCount: Number(buyers?.total || 0),
    orderCount: Number(orders?.total || 0),
    paidOrderCount: Number(orders?.paid || 0),
    grossRevenueCents: Number(orders?.revenue || 0),
    awaitingSettlementCents: Number(orders?.awaiting || 0)
  };
}

export async function listMerchantSummaries(query = ''): Promise<MerchantSummary[]> {
  const database = await getDatabase();
  const search = query.trim().toLowerCase();
  const rows = queryAll(database, `
    SELECT
      m.id, m.name, m.status, m.created_at,
      u.email,
      COUNT(DISTINCT p.id) AS product_count,
      COUNT(DISTINCT CASE WHEN p.status = 'published' THEN p.id END) AS published_product_count,
      COUNT(DISTINCT o.id) AS order_count,
      COUNT(DISTINCT CASE WHEN o.status = 'paid' THEN o.id END) AS paid_order_count,
      COALESCE((SELECT SUM(s.total_cents) FROM orders s WHERE s.merchant_id = m.id AND s.status = 'paid' AND s.currency = 'CNY'), 0) AS gross_revenue_cents
    FROM merchants m
    LEFT JOIN merchant_users u ON u.merchant_id = m.id
    LEFT JOIN products p ON p.merchant_id = m.id
    LEFT JOIN orders o ON o.merchant_id = m.id
    WHERE (? = '' OR LOWER(m.name) LIKE ? OR LOWER(COALESCE(u.email, '')) LIKE ?)
    GROUP BY m.id, m.name, m.status, m.created_at, u.email
    ORDER BY m.created_at DESC
  `, [search, `%${search}%`, `%${search}%`]);

  return rows.map(row => ({
    id: String(row.id),
    name: String(row.name),
    email: String(row.email || '—'),
    status: String(row.status) as 'active' | 'suspended',
    createdAt: String(row.created_at),
    productCount: Number(row.product_count || 0),
    publishedProductCount: Number(row.published_product_count || 0),
    orderCount: Number(row.order_count || 0),
    paidOrderCount: Number(row.paid_order_count || 0),
    grossRevenueCents: Number(row.gross_revenue_cents || 0)
  }));
}

export async function getMerchantDetail(id: string) {
  const database = await getDatabase();
  const merchant = queryOne(database, `
    SELECT m.*, u.email, u.name AS owner_name
    FROM merchants m
    LEFT JOIN merchant_users u ON u.merchant_id = m.id
    WHERE m.id = ?
    LIMIT 1
  `, [id]);
  if (!merchant) return null;

  const products = queryAll(database, `
    SELECT id, title, slug, status, review_status, price_cents, stock, image_url, created_at
    FROM products WHERE merchant_id = ? ORDER BY created_at DESC
  `, [id]);
  const orders = queryAll(database, `
    SELECT id, order_number, public_token, product_title, total_cents, currency, status, fulfillment_status,
           confirmed_at, settlement_available_at, created_at
    FROM orders WHERE merchant_id = ? ORDER BY created_at DESC
  `, [id]);

  const paidOrders = orders.filter(order => order.status === 'paid');
  const paidCnyOrders = paidOrders.filter(order => order.currency === 'CNY');
  return {
    id: String(merchant.id),
    name: String(merchant.name),
    email: String(merchant.email || '—'),
    ownerName: String(merchant.owner_name || merchant.name),
    status: String(merchant.status) as 'active' | 'suspended',
    createdAt: String(merchant.created_at),
    productCount: products.length,
    publishedProductCount: products.filter(product => product.status === 'published').length,
    orderCount: orders.length,
    paidOrderCount: paidOrders.length,
    grossRevenueCents: paidCnyOrders.reduce((sum, order) => sum + Number(order.total_cents), 0),
    awaitingSettlementCents: paidCnyOrders.filter(order => !order.settlement_available_at || new Date(String(order.settlement_available_at)).getTime() > Date.now()).reduce((sum, order) => sum + Number(order.total_cents), 0),
    products: products.map(product => ({
      id: String(product.id), title: String(product.title), slug: String(product.slug),
      status: String(product.status) as ProductStatus, priceCents: Number(product.price_cents),
      reviewStatus: String(product.review_status || 'not_submitted') as ProductReviewStatus,
      stock: Number(product.stock), imageUrl: product.image_url ? String(product.image_url) : null,
      createdAt: String(product.created_at)
    })),
    orders: orders.map(order => ({
      id: String(order.id), orderNumber: String(order.order_number),
      publicToken: String(order.public_token),
      productTitle: String(order.product_title), totalCents: Number(order.total_cents), currency: String(order.currency || 'CNY'),
      status: String(order.status), fulfillmentStatus: String(order.fulfillment_status),
      confirmedAt: order.confirmed_at ? String(order.confirmed_at) : null,
      settlementAvailableAt: order.settlement_available_at ? String(order.settlement_available_at) : null,
      createdAt: String(order.created_at)
    }))
  };
}

export async function setMerchantStatus(id: string, status: 'active' | 'suspended') {
  const database = await getDatabase();
  writeDatabase(database, 'UPDATE merchants SET status = ? WHERE id = ?', [status, id]);
}
