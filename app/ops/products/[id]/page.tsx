import Link from 'next/link';
import { Notice, MetricCard, PageHeader, StatusBadge, EphemeralToast } from '@/components/morrow-ui';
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
import { getProductStatusTone } from '@/lib/ui-status';
import { ModerationActionBar } from './moderation-actions';
import {
  getIntroTemplateLabel,
  getProductDisplayImageUrl,
  hasStructuredIntro,
  normalizeDisplayImageMode,
  normalizeIntroTemplate
} from '@/lib/product-intro';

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

function statusCodeLabel(status: string | null | undefined) {
  if (!status) return '—';
  const labels: Record<string, string> = {
    draft: '草稿',
    pending_review: '待审核',
    pending: '待审核',
    approved: '已通过',
    rejected: '已驳回',
    published: '已发布',
    offline: '已下架',
    blocked: '平台封禁',
    withdrawn: '已撤回'
  };
  return labels[status] || status;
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
  const reviewIntroTemplate = normalizeIntroTemplate(snapshot?.product.introTemplate ?? product.introTemplate);
  const reviewIntro = snapshot?.product.intro !== undefined ? snapshot.product.intro : product.intro;
  const reviewEnhancedImageUrl = snapshot?.product.enhancedImageUrl !== undefined
    ? snapshot.product.enhancedImageUrl
    : product.enhancedImageUrl;
  const reviewDisplayImageMode = normalizeDisplayImageMode(
    snapshot?.product.displayImageMode ?? product.displayImageMode
  );
  const reviewDisplayImageUrl = getProductDisplayImageUrl({
    imageUrl: snapshot?.product.imageUrl ?? product.imageUrl,
    enhancedImageUrl: reviewEnhancedImageUrl,
    displayImageMode: reviewDisplayImageMode
  });
  const reviewOriginalImageUrl = snapshot?.product.imageUrl ?? product.imageUrl;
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
    <>
      <div className="mui-breadcrumbs" style={{ marginBottom: 12 }}>
        <Link href="/ops/products">商品审核</Link>
        <span>/</span>
        <span>{product.title}</span>
      </div>
      <PageHeader
        title={product.title}
        actions={
          <>
            <StatusBadge tone={getProductStatusTone(lifecycle)}>{getProductLifecycleLabel(lifecycle)}</StatusBadge>
            <ModerationActionBar
              key={lifecycle}
              productId={product.id}
              pendingReviewId={pendingReview?.id || null}
              isBlocked={lifecycle === 'blocked'}
              kycApproved={kyc.approved}
              productSlug={product.slug}
              showProductPage={lifecycle === 'published'}
            />
          </>
        }
      />
      <p className="mui-muted" style={{ marginTop: 0, marginBottom: 16 }}>
        商品 ID {product.id} · 商家 {detail.merchantName} · 最后更新 {dateFormatter.format(new Date(product.updatedAt))}
      </p>

      {notice ? <EphemeralToast message={notice} tone="success" /> : null}
      {error ? <EphemeralToast message={error} tone="error" /> : null}
      {!kyc.approved ? (
        <Notice tone="warning">
<p>
            <strong>商家支付资质{KYC_ELIGIBILITY_LABELS[kyc.status]}：</strong>{kycMessage}
            {kyc.caseId ? <>{' '}<Link href={`/ops/kyc/${encodeURIComponent(kyc.caseId)}`}>查看资质审核</Link></> : null}
          </p>
</Notice>
      ) : null}

      <section className="mui-metrics" aria-label="商品审核指标">
        <MetricCard title={snapshot?.sandboxUsdPrice ? 'USD 审核售价' : 'CNY 模拟售价'} value={snapshot?.sandboxUsdPrice ? new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'USD' }).format(snapshot.sandboxUsdPrice.priceCents / 100) : money.format(product.priceCents / 100)} />
        <MetricCard title="库存" value={product.stock} />
        <MetricCard title="审核次数" value={reviews.length} />
        <MetricCard className="ops-product-submit-metric" title="当前提交" value={product.submittedAt ? dateFormatter.format(new Date(product.submittedAt)) : '未提交'} />
      </section>

      <section className="ops-review-detail-grid">
        <div className="ops-review-main-stack">
          <section className="mui-panel">
            <div className="mui-panel__head">
              <h2 className="mui-identity__title">商家信息</h2>
              <div className="ops-merchant-info-actions">
                <Link className="ops-inline-link" href={`/ops/merchants/${encodeURIComponent(product.merchantId)}`}>查看商家详情</Link>
                {kyc.caseId ? <Link className="ops-inline-link" href={`/ops/kyc/${encodeURIComponent(kyc.caseId)}`}>查看支付资质审核</Link> : null}
              </div>
            </div>
            <div className="mui-panel__body mui-stack">
              <div className="ops-merchant-info-row"><span>商家名称</span><strong>{detail.merchantName}</strong></div>
              <div className="ops-merchant-info-row"><span>登录邮箱</span><strong>{detail.merchantEmail || '—'}</strong></div>
              <div className="ops-merchant-info-row">
                <span>支付资质</span>
                <span className={`kyc-status-pill ${kyc.status}`}><i />{KYC_ELIGIBILITY_LABELS[kyc.status]}</span>
              </div>
              <div className="ops-merchant-info-row"><span>商品 ID</span><code>{product.id}</code></div>
              <div className="ops-merchant-info-row"><span>当前状态</span><strong>{getProductLifecycleLabel(lifecycle)}</strong></div>
            </div>
          </section>

          <section className="mui-panel">
            <div className="mui-panel__head"><div><h2 className="mui-identity__title">商品内容</h2></div><span className="mui-tiny">/p/{product.slug}</span></div>
            <div className="mui-panel__body">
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
            </div>
          </section>


          <section className="mui-panel">
            <div className="mui-panel__head">
              <div><h2 className="mui-identity__title">将公开的介绍页、模板与选用图片</h2></div>
              <span className="mui-tiny">模板：{getIntroTemplateLabel(reviewIntroTemplate)}</span>
            </div>
            <div className="mui-panel__body mui-stack">
              <div className="ops-merchant-info-row">
                <span>选用模板</span>
                <strong>{getIntroTemplateLabel(reviewIntroTemplate)}</strong>
              </div>
              <div className="ops-merchant-info-row">
                <span>公开页展示图</span>
                <strong>
                  {reviewDisplayImageMode === 'enhanced' && reviewEnhancedImageUrl
                    ? 'AI 保守美化图（订单记录仍使用商品原图）'
                    : '商品原图'}
                </strong>
              </div>

              {reviewEnhancedImageUrl ? (
                <div className="ops-intro-compare-images">
                  <div className="ops-intro-compare-card">
                    <span className="mui-tiny">
                      真实商品原图（订单记录图）{reviewDisplayImageMode === 'original' ? ' · 当前公开选用' : ''}
                    </span>
                    {reviewOriginalImageUrl ? <img src={reviewOriginalImageUrl} alt="商品原图" /> : <span className="mui-muted">无原图</span>}
                  </div>
                  <div className="ops-intro-compare-card">
                    <span className="mui-tiny">
                      AI 美化图（仅介绍页展示）{reviewDisplayImageMode === 'enhanced' ? ' · 当前公开选用' : ''}
                    </span>
                    <img src={reviewEnhancedImageUrl} alt="AI 美化图" />
                  </div>
                </div>
              ) : reviewDisplayImageUrl ? (
                <div className="ops-intro-compare-card" style={{ maxWidth: 260 }}>
                  <span className="mui-tiny">公开页展示图（商品原图）</span>
                  <img src={reviewDisplayImageUrl} alt={product.title} />
                </div>
              ) : null}

              {hasStructuredIntro(reviewIntro) && reviewIntro ? (
                <div className="mui-stack">
                  {reviewIntro.summary ? (
                    <div>
                      <span className="mui-tiny">简短导语</span>
                      <p className="mui-intro-paragraph">{reviewIntro.summary}</p>
                    </div>
                  ) : null}
                  {reviewIntro.highlights.length > 0 ? (
                    <div>
                      <span className="mui-tiny">核心卖点（{reviewIntro.highlights.length} 条）</span>
                      <ul className="mui-intro-highlights-list" style={{ marginTop: 8 }}>
                        {reviewIntro.highlights.map((item, idx) => (
                          <li key={`ops-hl-${idx}`}>
                            <strong>{item.title}</strong>
                            {item.body ? <p>{item.body}</p> : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {reviewIntro.detailSections.length > 0 ? (
                    <div>
                      <span className="mui-tiny">详情分段（{reviewIntro.detailSections.length} 段）</span>
                      <div className="mui-intro-detail-list" style={{ marginTop: 8 }}>
                        {reviewIntro.detailSections.map((sec, idx) => (
                          <div className="mui-intro-detail-item" key={`ops-sec-${idx}`}>
                            {sec.heading ? <h3>{sec.heading}</h3> : null}
                            <p className="mui-intro-paragraph">{sec.body}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {reviewIntro.useCases.length > 0 ? (
                    <div>
                      <span className="mui-tiny">适用场景</span>
                      <ul className="mui-intro-usecases" style={{ marginTop: 8 }}>
                        {reviewIntro.useCases.map((uc, idx) => (
                          <li key={`ops-uc-${idx}`}>{uc}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {reviewIntro.specs.length > 0 ? (
                    <div>
                      <span className="mui-tiny">规格参数表（{reviewIntro.specs.length} 项，商家提供）</span>
                      <table className="mui-intro-specs-table" style={{ marginTop: 8, border: '1px solid var(--border-default)' }}>
                        <tbody>
                          {reviewIntro.specs.map((spec, idx) => (
                            <tr key={`ops-sp-${idx}`}>
                              <th scope="row">{spec.label}</th>
                              <td>{spec.value}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className="mui-muted">未配置结构化介绍，公开商品页将按「{getIntroTemplateLabel(reviewIntroTemplate)}」模板展示原有商品描述。</p>
              )}
            </div>
          </section>

          <section className="mui-panel">
            <div className="mui-panel__head"><div><h2 className="mui-identity__title">本轮配送与退款政策</h2></div>{snapshot ? <span className="mui-tiny">快照于 {dateFormatter.format(new Date(snapshot.capturedAt))}</span> : <span className="mui-tiny">暂无审核快照</span>}</div>
            {snapshot ? (
              <div className="mui-panel__body mui-stack">
                <div>
                  <span className="mui-tiny">运费模板</span>
                  <p className="mui-identity__title">{snapshot.shippingTemplate.name}</p>
                  <p className="mui-muted">{shippingDescription(snapshot.shippingTemplate)}</p>
                </div>
                <div>
                  <span className="mui-tiny">退款政策</span>
                  <p className="mui-identity__title">{snapshot.refundPolicy.title}</p>
                  <p className="mui-muted">{snapshot.refundPolicy.returnWindowDays === null ? '未设置固定退货期限' : `${snapshot.refundPolicy.returnWindowDays} 天退货期限`}</p>
                  <details className="mui-collapse" style={{ marginTop: 8 }}>
                    <summary>查看政策全文</summary>
                    <div className="mui-collapse__body"><p>{snapshot.refundPolicy.content}</p></div>
                  </details>
                </div>
              </div>
            ) : <div className="mui-panel__body mui-muted">这个商品还没有形成审核快照。</div>}
          </section>

        </div>

        <aside className="ops-review-side-stack mui-side-sticky--ops">
          <section className="mui-panel">
            <div className="mui-panel__head"><div><h2 className="mui-identity__title">审核历史</h2></div><span className="mui-tiny">{reviews.length} 轮</span></div>
            <div className="mui-panel__body mui-stack mui-scroll-list--md">
              {reviews.map(review => (
                <article className="mui-stack" style={{ borderBottom: '1px solid var(--border-default)', paddingBottom: 12 }} key={review.id}>
                  <span className={`moderation-history-dot ${review.status}`} />
                  <div className="mui-stack">
                    <div className="ops-review-history-headline"><strong>{getReviewDecisionLabel(review.status)}</strong><span>{dateFormatter.format(new Date(review.submittedAt))} 提交</span></div>
                    <p>{review.status === 'pending' ? '等待管理员审核当前提交版本。' : review.status === 'approved' ? '审核通过，商品已自动发布。' : review.status === 'withdrawn' ? '商家在审核完成前撤回了这次提交。' : '本轮审核未通过。'}</p>
                    {review.rejectionReason ? <Notice tone="warning"><p><strong>驳回原因：</strong>{review.rejectionReason}</p></Notice> : null}
                    {review.reviewNote ? <small>内部备注：{review.reviewNote}</small> : null}
                    <footer><span>审核人：{review.reviewedByAdminName || review.reviewedByAdminId || '—'}</span><span>处理时间：{review.reviewedAt ? dateFormatter.format(new Date(review.reviewedAt)) : '—'}</span></footer>
                  </div>
                </article>
              ))}
              {reviews.length === 0 ? <div className="mui-panel__body mui-muted">商家尚未提交审核。</div> : null}
            </div>
          </section>

          <section className="mui-panel">
            <div className="mui-panel__head"><div><h2 className="mui-identity__title">操作记录</h2></div><span className="mui-tiny">{eventTotal} 条</span></div>
            <div className="mui-panel__body mui-stack mui-scroll-list--md">
              {events.map(event => (
                <div className="mui-stack" style={{ borderBottom: '1px solid var(--border-default)', paddingBottom: 12 }} key={event.id}>
                  <time>{dateFormatter.format(new Date(event.createdAt))}</time>
                  <div className="ops-event-headline"><strong>{eventLabel(event.action)}</strong><span>{event.adminName || (event.adminId ? '平台管理员' : '商家')}</span></div>
                  <p>{event.reason || `${statusCodeLabel(event.fromStatus)} → ${statusCodeLabel(event.toStatus)}`}</p>
                </div>
              ))}
              {events.length === 0 ? <div className="mui-panel__body mui-muted">还没有操作记录。</div> : null}
            </div>
            {eventTotalPages > 1 ? (
              <nav className="moderation-pagination" aria-label="操作记录分页">
                <span>第 {eventPage} / {eventTotalPages} 页</span>
                <div className="moderation-pagination-actions">
                  {eventPage > 1 ? (
                    <Link className="moderation-pagination-link" href={eventPageHref(product.id, eventPage - 1)} scroll={false}>
                      上一页
                    </Link>
                  ) : (
                    <span className="moderation-pagination-link disabled" aria-disabled="true">上一页</span>
                  )}
                  {eventPage < eventTotalPages ? (
                    <Link className="moderation-pagination-link" href={eventPageHref(product.id, eventPage + 1)} scroll={false}>
                      下一页
                    </Link>
                  ) : (
                    <span className="moderation-pagination-link disabled" aria-disabled="true">下一页</span>
                  )}
                </div>
              </nav>
            ) : null}
          </section>
        </aside>
      </section>
    </>
  );
}
