import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cancelWithdrawalAction } from '@/app/actions/finance';
import { ConfirmSubmitButton } from '@/app/confirm-submit-button';
import { MerchantSidebar } from '@/app/merchant/merchant-sidebar';
import { requireMerchant } from '@/lib/auth';
import {
  WITHDRAWAL_STATUS_LABELS,
  getWithdrawalById
} from '@/lib/finance';
import {
  formatFinanceDate,
  formatFinanceMoney,
  WITHDRAWAL_STATUS_CLASS,
  withdrawalTimelineStatusLabel
} from '@/lib/finance-ui';
import { getUnreadNotificationCount } from '@/lib/product-moderation';

export const dynamic = 'force-dynamic';

function safeDecode(value: string | undefined) {
  if (!value) return '';
  try { return decodeURIComponent(value); } catch { return value; }
}

export default async function WithdrawalDetailPage({
  params,
  searchParams
}: {
  params: { id: string };
  searchParams?: { requested?: string; cancelled?: string; error?: string };
}) {
  const merchant = await requireMerchant();
  const [withdrawal, notificationCount] = await Promise.all([
    getWithdrawalById(params.id, merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId)
  ]);
  if (!withdrawal) notFound();
  const error = safeDecode(searchParams?.error);
  const notice = searchParams?.requested
    ? '提现申请已提交，资金已冻结，等待平台审核。'
    : searchParams?.cancelled
      ? '提现申请已取消，冻结金额已释放。'
      : '';
  const canCancel = withdrawal.status === 'requested';
  const reason = withdrawal.rejectionReason || withdrawal.failureReason;

  return (
    <div className="app-shell">
      <MerchantSidebar
        merchantName={merchant.name}
        merchantEmail={merchant.email}
        active="finance"
        notificationCount={notificationCount}
      />

      <main className="main finance-detail-page">
        <header className="order-detail-header">
          <div>
            <Link className="back-link" href="/merchant/finance">← 返回资金</Link>
            <p className="eyebrow">Withdrawal detail</p>
            <h1>{withdrawal.withdrawalNumber}</h1>
            <p className="page-subtitle">提交于 {formatFinanceDate(withdrawal.requestedAt, true)}</p>
          </div>
          <div className="finance-detail-header-actions">
            <span className={`finance-status-pill large ${WITHDRAWAL_STATUS_CLASS[withdrawal.status]}`}>
              <i />{WITHDRAWAL_STATUS_LABELS[withdrawal.status]}
            </span>
            {canCancel ? (
              <form action={cancelWithdrawalAction}>
                <input type="hidden" name="withdrawalId" value={withdrawal.id} />
                <ConfirmSubmitButton
                  className="quiet-button"
                  title="取消这笔提现申请？"
                  description="取消后，冻结金额会立即释放回可提现余额。此操作提交后无法恢复。"
                  confirmLabel="确认取消"
                  eyebrow="Cancel withdrawal"
                >
                  取消申请
                </ConfirmSubmitButton>
              </form>
            ) : null}
          </div>
        </header>

        {notice ? <div className="notice-banner"><span>✓</span><p>{notice}</p></div> : null}
        {error ? <div className="notice-banner error"><span>!</span><p>{error}</p></div> : null}
        {reason ? <div className="notice-banner error"><span>!</span><p>{withdrawal.rejectionReason ? '驳回原因' : '失败原因'}：{reason}</p></div> : null}

        <section className="finance-detail-summary">
          <div><span>提现金额</span><strong>{formatFinanceMoney(withdrawal.amountCents, withdrawal.currency)}</strong></div>
          <div><span>手续费</span><strong>{formatFinanceMoney(withdrawal.feeCents, withdrawal.currency)}</strong></div>
          <div><span>到账金额</span><strong>{formatFinanceMoney(withdrawal.netAmountCents, withdrawal.currency)}</strong></div>
          <div><span>当前状态</span><strong>{WITHDRAWAL_STATUS_LABELS[withdrawal.status]}</strong></div>
        </section>

        <div className="finance-detail-grid">
          <div className="finance-detail-main">
            <section className="settings-card">
              <div className="settings-card-head">
                <div><p className="eyebrow">Bank account</p><h2>收款账户</h2><p>平台只保存账户摘要，不保存完整卡号。</p></div>
              </div>
              <dl className="finance-description-list">
                <div><dt>银行名称</dt><dd>{withdrawal.bankName}</dd></div>
                <div><dt>户名</dt><dd>{withdrawal.bankAccountHolder}</dd></div>
                <div><dt>账户标签</dt><dd>{withdrawal.bankAccountLabel}</dd></div>
                <div><dt>卡号后四位</dt><dd>•••• {withdrawal.bankAccountLast4}</dd></div>
                <div><dt>商家备注</dt><dd>{withdrawal.merchantNote || '—'}</dd></div>
                <div><dt>平台备注</dt><dd>{withdrawal.reviewNote || '—'}</dd></div>
              </dl>
            </section>

            <section className="settings-card">
              <div className="settings-card-head">
                <div><p className="eyebrow">Timeline</p><h2>处理进度</h2></div>
                <span className="finance-state-note">所有状态变化都会追加记录</span>
              </div>
              <ol className="finance-timeline">
                {withdrawal.events.map(event => (
                  <li key={event.id} className={event.status === withdrawal.status ? 'current' : ''}>
                    <span className="finance-timeline-dot" aria-hidden="true" />
                    <div>
                      <strong>{withdrawalTimelineStatusLabel(event.status)}</strong>
                      <time>{formatFinanceDate(event.createdAt, true)}</time>
                      {event.note ? <p>{event.note}</p> : null}
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          </div>

          <aside className="finance-detail-side">
            <section className="finance-rule-card">
              <p className="eyebrow">Status</p>
              <h2>{WITHDRAWAL_STATUS_LABELS[withdrawal.status]}</h2>
              <div><span>申请时间</span><strong>{formatFinanceDate(withdrawal.requestedAt, true)}</strong></div>
              <div><span>审核时间</span><strong>{formatFinanceDate(withdrawal.reviewedAt, true)}</strong></div>
              <div><span>处理开始</span><strong>{formatFinanceDate(withdrawal.processingAt, true)}</strong></div>
              <div><span>完成时间</span><strong>{formatFinanceDate(withdrawal.completedAt, true)}</strong></div>
              <p>{canCancel ? '平台审核前可以取消，取消后冻结金额会立即释放。' : '申请进入审核或处理流程后，商家端不能自行取消。'}</p>
            </section>
            <section className="finance-rule-card muted">
              <p className="eyebrow">Simulation notice</p>
              <h2>模拟资金</h2>
              <p>当前状态用于验证提现审核和处理流程，不代表真实银行到账。</p>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
