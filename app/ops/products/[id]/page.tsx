import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/admin-auth';
import {
  getMerchantKycEligibility,
  getProductKycGateMessage,
  KYC_ELIGIBILITY_LABELS
} from '@/lib/kyc';
import {
  getAdminProductDetail,
  getReviewDecisionLabel
} from '@/lib/product-moderation';
import {
  getProductLifecycleLabel,
  getProductLifecycleStatus
} from '@/lib/products';
import { ModerationActionBar } from './moderation-actions';

export const dynamic = 'force-dynamic';

const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  maximumFractionDigits: 2
});

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

const EVENT_PAGE_SIZE = 5;

function parseEventPage(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  const page = Number.parseInt(raw || '1', 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

function eventPageHref(productId: string, page: number) {
  const path = `/ops/products/${encodeURIComponent(productId)}`;
  return page > 1 ? `${path}?eventPage=${page}` : path;
}

function eventLabel(action: string) {
  if (action === 'submitted') return '商家提交审核';
  if (action === 'withdrawn') return '商家撤回审核';
  if (action === 'approved') return '管理员审核通过';
  if (action === 'rejected') return '管理员驳回审核';
  if (action === 'blocked') return '管理员封禁商品';
  if (action === 'restored') return '管理员解除封禁';
  if (action === 'kyc_gate_offline') return '支付资质失效，商品自动下架';
  return action;
}

function shippingDescription(template: { rateType: string; feeCents: number; freeOverCents: number | null }) {
  if (template.rateType === 'free') return '包邮';
  if (template.rateType === 'free_over') {
    return template.freeOverCents === null
      ? `固定运费 ${money.format(template.feeCents / 100)}`
      : `满 ${money.format(template.freeOverCents / 100)} 包邮，否则 ${money.format(template.feeCents / 100)}`;
  }
  return `固定运费 ${money.format(template.feeCents / 100)}`;
}

export default async function OpsProductDetailPage({
  params,
  searchParams
}: {
  params: { id: string };
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  await requireAdmin();
  const detail = await getAdminProductDetail(params.id, {
    eventPage: parseEventPage(searchParams?.eventPage),
    eventPageSize: EVENT_PAGE_SIZE
  });
  if (!detail) notFound();

  const {
    product,
    pendingReview,
    reviews,
    events,
    eventPage,
    eventTotal,
    eventTotalPages
  } = detail;
  const kyc = await getMerchantKycEligibility(product.merchantId);
  const kycMessage = getProductKycGateMessage(kyc);
  const lifecycle = getProductLifecycleStatus(product);
  const latestSnapshotReview = pendingReview
    || reviews.find(review => review.status === 'approved')
    || reviews[0]
    || null;
  const snapshot = latestSnapshotReview?.snapshot;
  const rejectionCount = reviews.filter(review => review.status === 'rejected').length;
  const approvedCount = reviews.filter(review => review.status === 'approved').length;
  const notice = typeof searchParams?.approved === 'string'
    ? '审核已通过，商品已经自动发布。'
    : typeof searchParams?.rejected === 'string'
      ? '审核已驳回，商家可以在通知中看到驳回原因。'
      : typeof searchParams?.blocked === 'string'
        ? '商品已封禁，商家端已进入只读状态。'
        : typeof searchParams?.restored === 'string'
          ? '封禁已解除，商品已恢复为“已下架”，需要商家重新送审。'
          : '';
  const error = typeof searchParams?.error === 'string' ? decodeURIComponent(searchParams.error) : '';

  return (
    <main className="ops-page ops-review-detail-page">
      <header className="ops-header detail">
        <div>
          <Link className="back-link" href="/ops/products">← 返回商品审核</Link>
          <p className="eyebrow">Moderation case</p>
          <h1>{product.title}</h1>
          <p>商品 ID <code>{product.id}</code> · 商家 {detail.merchantName} · 最后更新 {dateFormatter.format(new Date(product.updatedAt))}</p>
        </div>
        <div className="ops-review-header-actions">
          <div className="ops-review-header-status">
            <span className={`status ${lifecycle}`}><i />{getProductLifecycleLabel(lifecycle)}</span>
            {lifecycle === 'published' ? (
              <Link className="quiet-button" href={`/p/${encodeURIComponent(product.slug)}`} target="_blank">打开商品页</Link>
            ) : null}
          </div>
          <ModerationActionBar
            key={lifecycle}
            productId={product.id}
            pendingReviewId={pendingReview?.id || null}
            isBlocked={lifecycle === 'blocked'}
            kycApproved={kyc.approved}
          />
        </div>
      </header>

      {notice ? <div className="notice-banner"><span>✓</span><p>{notice}</p></div> : null}
      {error ? <div className="notice-banner error"><span>!</span><p>{error}</p></div> : null}
      {!kyc.approved ? (
        <div className="notice-banner warning">
          <span>!</span>
          <p>
            <strong>商家支付资质{KYC_ELIGIBILITY_LABELS[kyc.status]}：</strong>{kycMessage}
            {kyc.caseId ? <>{' '}<Link href={`/ops/kyc/${encodeURIComponent(kyc.caseId)}`}>查看资质审核 →</Link></> : null}
          </p>
        </div>
      ) : null}

      <section className="ops-detail-stats moderation-detail-stats">
        <div><span>{snapshot?.sandboxUsdPrice?'USD 审核售价':'CNY 模拟售价'}</span><strong>{snapshot?.sandboxUsdPrice?new Intl.NumberFormat('zh-CN',{style:'currency',currency:'USD'}).format(snapshot.sandboxUsdPrice.priceCents/100):money.format(product.priceCents / 100)}</strong><small>{snapshot?.sandboxUsdPrice?`测试运费 USD ${(snapshot.sandboxUsdPrice.shippingCents/100).toFixed(2)}`:'不作为 USD 收款金额'}</small></div>
        <div><span>库存</span><strong>{product.stock}</strong><small>件</small></div>
        <div><span>审核次数</span><strong>{reviews.length}</strong><small>{approvedCount} 次通过 · {rejectionCount} 次驳回</small></div>
        <div><span>当前提交</span><strong className="date-metric">{product.submittedAt ? dateFormatter.format(new Date(product.submittedAt)) : '未提交'}</strong><small>{pendingReview ? '等待管理员处理' : '当前没有待审核记录'}</small></div>
      </section>

      <section className="ops-review-detail-grid">
        <div className="ops-review-main-stack">
          <section className="ops-card">
            <div className="ops-card-head"><div><p className="eyebrow">Merchant</p><h2>商家信息</h2></div></div>
            <div className="ops-info-list">
              <div><span>商家名称</span><strong>{detail.merchantName}</strong></div>
              <div><span>登录邮箱</span><strong>{detail.merchantEmail || '—'}</strong></div>
              <div>
                <span>支付资质</span>
                <span className={`kyc-status-pill ${kyc.status}`}><i />{KYC_ELIGIBILITY_LABELS[kyc.status]}</span>
              </div>
              <div><span>商品 ID</span><code>{product.id}</code></div>
              <div><span>当前状态</span><strong>{getProductLifecycleLabel(lifecycle)}</strong></div>
            </div>
            <div className="ops-action-form">
              <Link className="ops-inline-link" href={`/ops/merchants/${encodeURIComponent(product.merchantId)}`}>查看商家详情 →</Link>
              {kyc.caseId ? <Link className="ops-inline-link" href={`/ops/kyc/${encodeURIComponent(kyc.caseId)}`}>查看支付资质审核 →</Link> : null}
            </div>
          </section>

          <section className="ops-card">
            <div className="ops-card-head"><div><p className="eyebrow">Submitted product</p><h2>商品内容</h2></div><span className="ops-muted">/p/{product.slug}</span></div>
            <div className="moderation-product-summary">
              <div className="moderation-product-image">
                {product.imageUrl ? <img src={product.imageUrl} alt={product.title} /> : <span>{product.title.slice(0, 1)}</span>}
              </div>
              <div className="moderation-product-copy">
                <div className="moderation-product-title-row"><div><h3>{product.title}</h3><span>创建于 {dateFormatter.format(new Date(product.createdAt))}</span></div><strong>{money.format(product.priceCents / 100)}</strong></div>
                <p>{product.description}</p>
                <div className="moderation-product-facts">
                  <div><span>库存</span><strong>{product.stock} 件</strong></div>
                  <div><span>商品 slug</span><strong>{product.slug}</strong></div>
                  <div><span>首次发布时间</span><strong>{product.publishedAt ? dateFormatter.format(new Date(product.publishedAt)) : '尚未发布'}</strong></div>
                </div>
              </div>
            </div>
          </section>

          <section className="ops-card">
            <div className="ops-card-head"><div><p className="eyebrow">Policy snapshot</p><h2>本轮配送与退款政策</h2></div>{snapshot ? <span className="ops-muted">快照于 {dateFormatter.format(new Date(snapshot.capturedAt))}</span> : <span className="ops-muted">暂无审核快照</span>}</div>
            {snapshot ? (
              <div className="moderation-policy-grid">
                <div className="moderation-policy-card"><span>运费模板</span><strong>{snapshot.shippingTemplate.name}</strong><p>{shippingDescription(snapshot.shippingTemplate)}</p></div>
                <div className="moderation-policy-card"><span>退款政策</span><strong>{snapshot.refundPolicy.title}</strong><p>{snapshot.refundPolicy.returnWindowDays === null ? '未设置固定退货期限' : `${snapshot.refundPolicy.returnWindowDays} 天退货期限`}</p><small>{snapshot.refundPolicy.content}</small></div>
              </div>
            ) : <div className="ops-empty">这个商品还没有形成审核快照。</div>}
          </section>

        </div>

        <aside className="ops-review-side-stack">
          <section className="ops-card">
            <div className="ops-card-head"><div><p className="eyebrow">Review history</p><h2>审核历史</h2></div><span className="ops-muted">{reviews.length} 轮</span></div>
            <div className="moderation-history">
              {reviews.map(review => (
                <article className="moderation-history-row" key={review.id}>
                  <span className={`moderation-history-dot ${review.status}`} />
                  <div className="moderation-history-copy">
                    <div><strong>{getReviewDecisionLabel(review.status)}</strong><span>{dateFormatter.format(new Date(review.submittedAt))} 提交</span></div>
                    <p>{review.status === 'pending' ? '等待管理员审核当前提交版本。' : review.status === 'approved' ? '审核通过，商品已自动发布。' : review.status === 'withdrawn' ? '商家在审核完成前撤回了这次提交。' : '本轮审核未通过。'}</p>
                    {review.rejectionReason ? <div className="moderation-history-reason"><span>驳回原因</span><p>{review.rejectionReason}</p></div> : null}
                    {review.reviewNote ? <small>内部备注：{review.reviewNote}</small> : null}
                    <footer><span>审核人：{review.reviewedByAdminName || review.reviewedByAdminId || '—'}</span><span>处理时间：{review.reviewedAt ? dateFormatter.format(new Date(review.reviewedAt)) : '—'}</span></footer>
                  </div>
                </article>
              ))}
              {reviews.length === 0 ? <div className="ops-empty">商家尚未提交审核。</div> : null}
            </div>
          </section>

          <section className="ops-card">
            <div className="ops-card-head"><div><p className="eyebrow">Audit trail</p><h2>操作记录</h2></div><span className="ops-muted">{eventTotal} 条</span></div>
            <div className="moderation-events">
              {events.map(event => (
                <div className="moderation-event-row" key={event.id}>
                  <time>{dateFormatter.format(new Date(event.createdAt))}</time>
                  <div><strong>{eventLabel(event.action)}</strong><span>{event.adminName || (event.adminId ? '平台管理员' : '商家')}</span></div>
                  <p>{event.reason || `${event.fromStatus || '—'} → ${event.toStatus || '—'}`}</p>
                </div>
              ))}
              {events.length === 0 ? <div className="ops-empty">还没有操作记录。</div> : null}
            </div>
            {eventTotalPages > 1 ? (
              <nav className="moderation-pagination" aria-label="操作记录分页">
                <span>第 {eventPage} / {eventTotalPages} 页</span>
                <div className="moderation-pagination-actions">
                  {eventPage > 1 ? (
                    <Link className="moderation-pagination-link" href={eventPageHref(product.id, eventPage - 1)} scroll={false}>
                      ← 上一页
                    </Link>
                  ) : (
                    <span className="moderation-pagination-link disabled" aria-disabled="true">← 上一页</span>
                  )}
                  {eventPage < eventTotalPages ? (
                    <Link className="moderation-pagination-link" href={eventPageHref(product.id, eventPage + 1)} scroll={false}>
                      下一页 →
                    </Link>
                  ) : (
                    <span className="moderation-pagination-link disabled" aria-disabled="true">下一页 →</span>
                  )}
                </div>
              </nav>
            ) : null}
          </section>
        </aside>
      </section>
    </main>
  );
}
