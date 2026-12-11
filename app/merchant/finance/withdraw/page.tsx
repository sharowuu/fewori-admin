import Link from 'next/link';
import { MerchantSidebar } from '@/app/merchant/merchant-sidebar';
import { requestWithdrawalAction } from '@/app/actions/finance';
import { requireMerchant } from '@/lib/auth';
import { getFinanceSummary, MIN_WITHDRAWAL_CENTS, WITHDRAWAL_FEE_CENTS } from '@/lib/finance';
import { formatFinanceMoney } from '@/lib/finance-ui';
import { getUnreadNotificationCount } from '@/lib/product-moderation';

export const dynamic = 'force-dynamic';

function safeDecode(value: string | undefined) {
  if (!value) return '';
  try { return decodeURIComponent(value); } catch { return value; }
}

export default async function WithdrawPage({
  searchParams
}: {
  searchParams?: { error?: string };
}) {
  const merchant = await requireMerchant();
  const [finance, notificationCount] = await Promise.all([
    getFinanceSummary(merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId)
  ]);
  const error = safeDecode(searchParams?.error);
  const minimum = MIN_WITHDRAWAL_CENTS / 100;
  const fee = WITHDRAWAL_FEE_CENTS / 100;
  const canWithdraw = finance.availableCents >= MIN_WITHDRAWAL_CENTS && finance.pendingWithdrawalCount === 0;

  return (
    <div className="app-shell">
      <MerchantSidebar
        merchantName={merchant.name}
        merchantEmail={merchant.email}
        active="finance"
        notificationCount={notificationCount}
      />

      <main className="main finance-form-page">
        <header className="order-detail-header">
          <div>
            <Link className="back-link" href="/merchant/finance">← 返回资金</Link>
            <p className="eyebrow">Withdrawal request</p>
            <h1>申请提现</h1>
            <p className="page-subtitle">提现只记录收款账户摘要，不保存完整银行卡号。当前为模拟提现流程。</p>
          </div>
        </header>

        {error ? <div className="notice-banner error"><span>!</span><p>{error}</p></div> : null}
        {!canWithdraw ? (
          <div className="notice-banner warning">
            <span>!</span>
            <p>{finance.pendingWithdrawalCount > 0 ? '当前已有处理中的提现申请，请等待处理完成后再提交。' : `当前可提现余额不足最低提现额 ${formatFinanceMoney(MIN_WITHDRAWAL_CENTS)}。`}</p>
          </div>
        ) : null}

        <div className="finance-form-grid">
          <section className="settings-card finance-form-card">
            <div className="settings-card-head">
              <div><p className="eyebrow">Payout details</p><h2>提现信息</h2><p>提交后资金会立即冻结，平台审核前可取消。</p></div>
              <span className="finance-balance-badge">可提现 {formatFinanceMoney(finance.availableCents)}</span>
            </div>

            <form action={requestWithdrawalAction} className="finance-form">
              <label className="field">
                <span>提现金额（元）</span>
                <input
                  name="amount"
                  type="number"
                  inputMode="decimal"
                  min={minimum}
                  max={finance.availableCents / 100}
                  step="0.01"
                  required
                  defaultValue={finance.availableCents >= MIN_WITHDRAWAL_CENTS ? (finance.availableCents / 100).toFixed(2) : ''}
                  placeholder={`最低 ${minimum.toFixed(2)} 元`}
                />
                <small>最低提现 {formatFinanceMoney(MIN_WITHDRAWAL_CENTS)}，手续费 {formatFinanceMoney(WITHDRAWAL_FEE_CENTS)}。</small>
              </label>

              <div className="form-grid-two">
                <label className="field">
                  <span>银行名称</span>
                  <input name="bankName" type="text" required maxLength={80} placeholder="例如：中国工商银行" />
                </label>
                <label className="field">
                  <span>账户户名</span>
                  <input name="bankAccountHolder" type="text" required maxLength={80} placeholder="与银行开户名一致" />
                </label>
                <label className="field">
                  <span>银行卡后四位</span>
                  <input name="bankAccountLast4" type="text" inputMode="numeric" pattern="\d{4}" maxLength={4} required placeholder="例如：4821" />
                  <small>为保护账户信息，仅保存后四位。</small>
                </label>
                <label className="field">
                  <span>账户标签（选填）</span>
                  <input name="bankAccountLabel" type="text" maxLength={80} placeholder="例如：公司对公账户" />
                </label>
              </div>

              <label className="field">
                <span>备注（选填）</span>
                <textarea name="merchantNote" rows={4} maxLength={500} placeholder="补充说明，例如预计到账用途" />
              </label>

              <div className="finance-form-summary">
                <div><span>提现金额</span><strong>{formatFinanceMoney(finance.availableCents)} 为当前上限</strong></div>
                <div><span>手续费</span><strong>{formatFinanceMoney(WITHDRAWAL_FEE_CENTS)}</strong></div>
                <div><span>到账金额</span><strong>提现金额 − {formatFinanceMoney(WITHDRAWAL_FEE_CENTS)}</strong></div>
              </div>

              <div className="form-actions finance-form-actions">
                <Link className="quiet-button" href="/merchant/finance">取消</Link>
                <button className="primary-button" type="submit" disabled={!canWithdraw}>提交提现申请 <span>→</span></button>
              </div>
            </form>
          </section>

          <aside className="finance-form-aside">
            <section className="finance-rule-card">
              <p className="eyebrow">Payout policy</p>
              <h2>提现规则</h2>
              <div><span>最低金额</span><strong>{formatFinanceMoney(MIN_WITHDRAWAL_CENTS)}</strong></div>
              <div><span>提现手续费</span><strong>{formatFinanceMoney(WITHDRAWAL_FEE_CENTS)}</strong></div>
              <div><span>当前限制</span><strong>同时只能有一笔处理中</strong></div>
              <p>提交后进入平台人工审核。审核通过并进入处理中的申请，商家端不能取消。</p>
            </section>
            <section className="finance-rule-card muted">
              <p className="eyebrow">Simulation</p>
              <h2>模拟资金</h2>
              <p>本次提现不会调用银行或 Stripe Payout。管理员完成“模拟打款”后，状态会变为“已到账”。</p>
            </section>
          </aside>
        </div>
      </main>
    </div>
  );
}
