import Link from 'next/link';
import { MerchantShell } from '@/app/merchant/merchant-shell';
import { requestWithdrawalAction } from '@/app/actions/finance';
import { Notice, ButtonLink, PageHeader } from '@/components/morrow-ui';
import { requireMerchant } from '@/lib/auth';
import { getFinanceSummary, MIN_WITHDRAWAL_CENTS, WITHDRAWAL_FEE_CENTS } from '@/lib/finance';
import { formatFinanceMoney } from '@/lib/finance-ui';
import { getUnreadNotificationCount } from '@/lib/product-moderation';

export const dynamic = 'force-dynamic';

function safeDecode(value: string | undefined) {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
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
  const canWithdraw = finance.availableCents >= MIN_WITHDRAWAL_CENTS && finance.pendingWithdrawalCount === 0;

  return (
    <MerchantShell
      merchantName={merchant.name}
      merchantEmail={merchant.email}
      active="finance"
      notificationCount={notificationCount}
    >
      <div className="mui-breadcrumbs" style={{ marginBottom: 12 }}>
        <Link href="/merchant/finance">资金</Link>
        <span>/</span>
        <span>申请提现</span>
      </div>
      <PageHeader title="申请提现" />

      {error ? (
        <Notice tone="error">
<p>{error}</p>
</Notice>
      ) : null}
      {!canWithdraw ? (
        <Notice tone="warning">
<p>
            {finance.pendingWithdrawalCount > 0
              ? '当前已有处理中的提现申请，请等待处理完成后再提交。'
              : `当前可提现余额不足最低提现额 ${formatFinanceMoney(MIN_WITHDRAWAL_CENTS)}。`}
          </p>
</Notice>
      ) : null}

      <div className="mui-narrow">
        <details className="mui-collapse">
          <summary>了解提现规则</summary>
          <div className="mui-collapse__body">
            <p>提现只记录收款账户摘要，不保存完整银行卡号。当前为模拟提现流程。</p>
            <p>提交后资金会立即冻结，平台审核前可取消。最低提现 {formatFinanceMoney(MIN_WITHDRAWAL_CENTS)}，手续费 {formatFinanceMoney(WITHDRAWAL_FEE_CENTS)}。</p>
            <p>提交后进入平台人工审核。审核通过并进入处理中的申请，商家端不能取消。</p>
            <p>本次提现不会调用银行或 Stripe Payout。管理员完成“模拟打款”后，状态会变为“已到账”。</p>
            <p>同时只能有一笔处理中的提现。</p>
          </div>
        </details>

        <section className="mui-panel">
          <div className="mui-panel__head">
            <h2 className="mui-identity__title">提现信息</h2>
            <span className="mui-tiny">可提现 {formatFinanceMoney(finance.availableCents)}</span>
          </div>
          <div className="mui-panel__body">
            {canWithdraw ? (
              <form action={requestWithdrawalAction} className="mui-stack">
                <label className="mui-field">
                  <span>提现金额（元）</span>
                  <input
                    className="mui-input"
                    name="amount"
                    type="number"
                    inputMode="decimal"
                    min={minimum}
                    max={finance.availableCents / 100}
                    step="0.01"
                    required
                    defaultValue={(finance.availableCents / 100).toFixed(2)}
                    placeholder={`最低 ${minimum.toFixed(2)} 元`}
                  />
                  <small>
                    最低提现 {formatFinanceMoney(MIN_WITHDRAWAL_CENTS)}，手续费{' '}
                    {formatFinanceMoney(WITHDRAWAL_FEE_CENTS)}。
                  </small>
                </label>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <label className="mui-field">
                    <span>银行名称</span>
                    <input className="mui-input" name="bankName" type="text" required maxLength={80} placeholder="例如：中国工商银行" />
                  </label>
                  <label className="mui-field">
                    <span>账户户名</span>
                    <input className="mui-input" name="bankAccountHolder" type="text" required maxLength={80} placeholder="与银行开户名一致" />
                  </label>
                  <label className="mui-field">
                    <span>银行卡后四位</span>
                    <input
                      className="mui-input"
                      name="bankAccountLast4"
                      type="text"
                      inputMode="numeric"
                      pattern="\d{4}"
                      maxLength={4}
                      required
                      placeholder="例如：4821"
                    />
                    <small>为保护账户信息，仅保存后四位。</small>
                  </label>
                  <label className="mui-field">
                    <span>账户标签（选填）</span>
                    <input className="mui-input" name="bankAccountLabel" type="text" maxLength={80} placeholder="例如：公司对公账户" />
                  </label>
                </div>

                <label className="mui-field">
                  <span>备注（选填）</span>
                  <textarea className="mui-textarea" name="merchantNote" rows={4} maxLength={500} placeholder="补充说明，例如预计到账用途" />
                </label>

                <div className="mui-row-actions" style={{ justifyContent: 'flex-start' }}>
                  <ButtonLink href="/merchant/finance" variant="secondary">
                    取消
                  </ButtonLink>
                  <button className="mui-btn mui-btn--primary" type="submit">
                    提交提现申请
                  </button>
                </div>
              </form>
            ) : (
              <div className="mui-stack">
                <p className="mui-muted">当前无法提交提现申请。</p>
                <div className="mui-row-actions" style={{ justifyContent: 'flex-start' }}>
                  <ButtonLink href="/merchant/finance" variant="secondary">
                    返回资金
                  </ButtonLink>
                  <ButtonLink href="/merchant/orders" variant="ghost">
                    查看订单
                  </ButtonLink>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </MerchantShell>
  );
}
