import Link from 'next/link';
import { MerchantSidebar } from '@/app/merchant/merchant-sidebar';
import { checkStripeSandboxConnectionAction, refreshStripeSandboxAccountAction, startStripeOnboardingAction } from '@/app/actions/stripe';
import { StripeSandboxSubmitButton } from './sandbox-submit-button';
import { EmbeddedOnboarding } from './embedded-onboarding';
import { getOnboardingPublishableKey, getVerifiedOnboardingAccount } from '@/lib/stripe-embedded-onboarding';
import { requireMerchant } from '@/lib/auth';
import { getMerchantKycEligibility, getMerchantKycSummary, KYC_STATUS_LABELS } from '@/lib/kyc';
import { getUnreadNotificationCount } from '@/lib/product-moderation';
import { getAppUrl } from '@/lib/stripe';
import { getMerchantStripeAccount, getStripeOnboardingStatus } from '@/lib/stripe-connect';
import { isSandboxCheckoutEnabled, SANDBOX_CHECKOUT_PATH, SANDBOX_CHECKOUT_PRODUCT } from '@/lib/stripe-sandbox-checkout-config';
import { getStripeSandboxConfiguration, hasUnexpiredKyc, logStripeSandboxError } from '@/lib/stripe-sandbox';
import { merchantDirectEnabled } from '@/lib/merchant-direct-config';
import { getMerchantProvisioning } from '@/lib/stripe-merchant-provisioning';

export const dynamic = 'force-dynamic';

export default async function StripeSettingsPage({
  searchParams
}: {
  searchParams?: { error?: string; return?: string; refresh?: string; synced?: string; connection?: string };
}) {
  const merchant = await requireMerchant();
  const [storedAccount, notificationCount, kyc, eligibility] = await Promise.all([
    getMerchantStripeAccount(merchant.merchantId),
    getUnreadNotificationCount(merchant.merchantId),
    getMerchantKycSummary(merchant.merchantId),
    getMerchantKycEligibility(merchant.merchantId)
  ]);
  let account = storedAccount;
  const direct = merchantDirectEnabled();
  const config = getStripeSandboxConfiguration();
  const showTestCheckout = isSandboxCheckoutEnabled() && merchant.merchantId === SANDBOX_CHECKOUT_PRODUCT.merchantId;
  const configured = config.status === 'ready';
  let syncFailed = false;
  if (configured && account?.stripeAccountId && searchParams?.return) {
    try {
      await getVerifiedOnboardingAccount(merchant.merchantId, false);
      account = await getMerchantStripeAccount(merchant.merchantId);
    } catch (error) {
      logStripeSandboxError('return_sync', error);
      syncFailed = true;
    }
  }
  let callbackUrl: string | null = null;
  try { callbackUrl = getAppUrl(); } catch { /* Show only a safe config status below. */ }
  const connected = Boolean(account?.stripeAccountId);
  let onboarding = await getStripeOnboardingStatus(account?.stripeAccountId);
  if (direct && configured && connected && !syncFailed && onboarding?.cardPaymentsActive == null) {
    try {
      await getVerifiedOnboardingAccount(merchant.merchantId, false);
      account = await getMerchantStripeAccount(merchant.merchantId);
      onboarding = await getStripeOnboardingStatus(account?.stripeAccountId);
    } catch (error) {
      logStripeSandboxError('legacy_card_status_sync', error);
      syncFailed = true;
    }
  }
  const publishableKey = configured ? getOnboardingPublishableKey() : null;
  const provisioning = await getMerchantProvisioning(merchant.merchantId);
  const stripeReady = Boolean(account?.detailsSubmitted && account?.chargesEnabled && (direct
    ? onboarding?.cardPaymentsActive
    : account?.payoutsEnabled && onboarding && !onboarding.dueCount && !onboarding.overdueCount && !onboarding.pendingCount && !onboarding.restricted));
  const kycApproved = hasUnexpiredKyc(eligibility);
  const paymentsReady = configured && kycApproved && stripeReady && !syncFailed && merchant.merchantStatus === 'active';
  const errorMessages: Record<string, string> = {
    kyc_required: '平台支付资质须已通过且未过期，才能开始沙箱开户。',
    not_configured: '尚未配置服务端测试密钥。请在本机配置后重启沙箱服务。',
    test_key_required: '仅允许 Stripe 测试密钥，真实密钥或无效格式已被阻止。',
    sandbox_required: '此服务未启用沙箱连接；当前仅可查看模拟界面。',
    invalid_app_url: '沙箱回调须使用本机 HTTP 地址且与当前端口一致。',
    account_mismatch: '账户不属于当前沙箱商家，或密钥已切换至其他沙箱。未更改账户绑定。',
    binding_conflict: '该商家已有不同的沙箱账户绑定，未覆盖原有绑定。',
    account_create_failed: 'Stripe 测试账户创建未成功，请检查测试权限、Connect 设置及本机网络。',
    connect_setup_required: 'Stripe 提示需要先启用 Connect。请在当前测试平台完成 Connect 设置。',
    connect_country_not_supported: 'Stripe 提示当前平台不支持所选商家国家。请确认平台地区、Connect 模式及测试商家地区，再决定是否调整。',
    platform_profile_required: 'Stripe 提示平台业务资料尚未完成。请在测试 Dashboard 完成平台初始设置。',
    test_auth_failed: 'Stripe 拒绝了测试密钥，请在本机检查有效性及所属沙箱，不要发送密钥。',
    test_permission_required: '当前测试密钥没有所需账户权限，请在 Stripe 检查 Connect 测试权限。',
    stripe_connection_failed: '本机服务未能连接 Stripe API。请检查本机网络；浏览器能打开 Stripe 不代表 Node 服务也能连接。',
    onboarding_link_failed: '测试账户已创建，但开户链接暂时无法生成，可以重试继续开户。',
    account_sync_failed: '账户状态同步失败，保留了上次同步结果，请重试。',
    profile_required: '尚无已审核的美国企业资料，请先完成 Morrow 资质审核。',
    profile_changed: '开户发起后资料版本发生变化，请联系平台核对后再继续。',
    retry_review: '上次开户结果需要人工核对，未重复创建账户。'
  };
  const errorMessage = searchParams?.error ? errorMessages[searchParams.error] || '沙箱操作未完成，请稍后重试。' : '';

  return (
    <div className="app-shell">
      <MerchantSidebar
        merchantName={merchant.name}
        merchantEmail={merchant.email}
        active="settings"
        notificationCount={notificationCount}
      />

      <main className="main settings-page">
        <header className="page-header">
          <div>
            <p className="eyebrow">Payments settings</p>
            <h1>Stripe 沙箱开户</h1>
            <p className="page-subtitle">{direct ? 'Morrow 审核通过后自动创建或复用 Stripe 测试子账户；收款开通后可用已审核商品测试付款。' : showTestCheckout ? '验证测试商家开户、账户状态与独立 USD 测试订单。' : '查看 Stripe 测试开户与收款状态。'}</p>
          </div>
          <Link className="quiet-button back-navigation-button" href="/merchant/finance">查看资金</Link>
        </header>

        <nav className="settings-tabs" aria-label="设置分类">
          <Link href="/merchant/settings/shipping">配送与售后</Link>
          <Link className="active" href="/merchant/settings/stripe">Stripe 收款</Link>
          <Link href="/merchant/settings/stripe/kyc">支付资质</Link>
        </nav>

        <section className="notice-banner" aria-label="Stripe 测试环境说明">
          <span aria-hidden="true">i</span>
          <p><strong>{config.enabled ? 'Stripe 沙箱 · 无真实资金' : '本地模拟 · 尚未连接 Stripe'}</strong> {config.enabled ? '与模拟预览使用不同数据库和登录 Cookie。' : 'Stripe 外部接口已禁用。'}请只填写 Stripe 官方测试资料，不上传真实证件或银行卡。{config.enabled && merchant.email === 'sandbox-merchant@example.com' ? '当前商家的“平台已通过”是专用虚构数据，不是实际审核结论。' : ''}</p>
        </section>
        {config.enabled && !configured ? <div className="notice-banner warning"><span>!</span><p>{config.status === 'missing' ? errorMessages.not_configured : errorMessages.test_key_required}</p></div> : null}
        {configured && !callbackUrl ? <div className="notice-banner error"><span>!</span><p>{errorMessages.invalid_app_url}</p></div> : null}
        {syncFailed ? <div className="notice-banner error"><span>!</span><p>{errorMessages.account_sync_failed}</p></div> : null}
        {searchParams?.error ? <div className="notice-banner error"><span>!</span><p>{errorMessage}</p></div> : null}
        {searchParams?.return && !syncFailed ? <div className="notice-banner"><span>✓</span><p>已返回 Morrow，已读取最新沙箱账户状态；返回本身不代表验证完成。</p></div> : null}
        {searchParams?.connection === 'ok' ? <div className="notice-banner"><span>✓</span><p>测试密钥已通过 Stripe API 的只读连接检查。这不代表 Connect 已启用或商家开户完成。</p></div> : null}
        {searchParams?.synced ? <div className="notice-banner"><span>✓</span><p>已同步沙箱账户状态。</p></div> : null}
        {searchParams?.refresh ? <div className="notice-banner warning"><span>!</span><p>开户链接已过期，请点击下方按钮继续完成 Stripe 开户。</p></div> : null}

        <section className="stripe-connect-hero">
          <div className="stripe-mark">S</div>
          <div>
            <p className="eyebrow">Stripe Connect</p>
            <h2>{paymentsReady ? 'Stripe 沙箱可收款' : kycApproved ? connected ? '继续完成 Stripe 测试验证' : direct ? '等待平台创建测试子账户' : '连接 Stripe 测试账户' : '先完成平台支付资质审核'}</h2>
            <p>{kycApproved ? '平台预审已通过。Stripe 页面中的身份与银行信息仅使用官方测试资料；不会发起真实扣款或提现。' : '平台预审与 Stripe 测试验证相互独立；平台审核通过后才能开始沙箱开户。'}</p>
          </div>
          <span className={`stripe-status ${paymentsReady ? 'ready' : kycApproved && connected ? 'pending' : ''}`}><i />{paymentsReady ? '测试能力就绪' : kycApproved ? connected ? '待测试验证' : '未连接' : '待资质审核'}</span>
        </section>

        <div className="payment-gate-grid" aria-label="收款开通条件">
          <div className={`payment-gate-card ${merchant.merchantStatus === 'active' ? 'ready' : 'blocked'}`}>
            <span>01 · 商家账号</span>
            <strong>{merchant.merchantStatus === 'active' ? '正常' : '已暂停'}</strong>
            <small>账号必须保持正常状态</small>
          </div>
          <Link className={`payment-gate-card ${kycApproved ? 'ready' : 'pending'}`} href="/merchant/settings/stripe/kyc">
            <span>02 · 平台支付资质</span>
            <strong>{KYC_STATUS_LABELS[kyc.status]}</strong>
            <small>{kycApproved ? '平台预审已通过' : '填写经营档案并上传企业资质'}</small>
          </Link>
          <div className={`payment-gate-card ${stripeReady ? 'ready' : 'pending'}`}>
            <span>03 · Stripe 测试验证</span>
            <strong>{stripeReady ? '测试能力就绪' : connected ? '进行中' : '未开始'}</strong>
            <small>不代表真实环境的身份审核结果</small>
          </div>
        </div>

        <div className="stripe-settings-grid">
          <section className="ops-card">
            <div className="ops-card-head">
              <div><p className="eyebrow">Account status</p><h2>Stripe 账户状态</h2></div>
              <span className={`kyc-status-pill ${stripeReady ? 'approved' : connected ? 'in_review' : 'draft'}`}><i />{stripeReady ? '已就绪' : connected ? '待完成' : '未连接'}</span>
            </div>
            <div className="ops-info-list">
              <div><span>Stripe 账户</span><code>{account?.stripeAccountId || '尚未创建'}</code></div>
              <div><span>Stripe 身份资料</span><strong>{account?.detailsSubmitted ? '已提交' : '未完成'}</strong></div>
              <div><span>收款能力</span><strong>{account?.chargesEnabled ? '已启用' : '未启用'}</strong></div>
              <div><span>提现能力</span><strong>{account?.payoutsEnabled ? '已启用' : '未启用'}</strong></div>
              <div><span>测试提现计划</span><strong>{account?.payoutSchedule === 'manual' ? 'Manual（已核验）' : account?.payoutSchedule && account.payoutSchedule !== 'unknown' ? '非手动计划' : '尚未核验'}</strong></div>
              <div><span>状态同步时间</span><strong>{account?.syncedAt ? new Date(account.syncedAt).toLocaleString('zh-CN') : '尚未同步'}</strong></div>
              {onboarding ? <>
                <div><span>待补充资料</span><strong>{onboarding.dueCount} 项{onboarding.overdueCount ? ` · ${onboarding.overdueCount} 项已逾期` : ''}</strong></div>
                <div><span>Stripe 核验中</span><strong>{onboarding.pendingCount} 项</strong></div>
                {onboarding.restricted ? <div><span>账户限制</span><strong>请在 Stripe 表单查看待办</strong></div> : null}
              </> : null}
            </div>
            <div className="stripe-connect-action">
              {!kycApproved ? (
                <div className="stripe-config-warning">
                  <strong>Stripe 开户入口尚未解锁</strong>
                  <span>请先完成平台支付资质审核。</span>
                  <Link className="quiet-button" href="/merchant/settings/stripe/kyc">前往支付资质</Link>
                </div>
              ) : !configured || !callbackUrl ? (
                <div className="stripe-config-warning">测试配置尚未就绪，请检查上方说明。密钥不会显示在页面或日志中。</div>
              ) : direct && !connected ? (
                <div className="stripe-config-warning" role="status">
                  <strong>{provisioning?.status === 'failed' ? 'Stripe 自动开户未完成' : '等待 Stripe 测试子账户'}</strong>
                  <span>{provisioning?.status === 'pending' ? '正在等待平台创建或核对测试账户。' : '请联系 Morrow 平台管理员核对；无需重新提交资料。'}</span>
                </div>
              ) : (
                <div>
                  {direct && paymentsReady ? <Link className="primary-button" href="/merchant/products">前往商品测试收款 →</Link>
                    : publishableKey ? <EmbeddedOnboarding publishableKey={publishableKey} connected={connected} />
                    : <p className="stripe-help-note">尚未配置测试公钥；可使用下方 Stripe 托管入口。</p>}
                  <details>
                    <summary>表单加载失败？使用 Stripe 托管入口</summary>
                    <p>使用同一个关联账户，不会更换绑定。</p>
                    <form action={startStripeOnboardingAction}>
                      <StripeSandboxSubmitButton className="quiet-button">转到 Stripe 测试验证 ↗</StripeSandboxSubmitButton>
                    </form>
                  </details>
                  {connected ? <form action={refreshStripeSandboxAccountAction}><StripeSandboxSubmitButton className="quiet-button" pendingText="正在同步…">同步测试账户状态</StripeSandboxSubmitButton></form> : null}
                  <form action={checkStripeSandboxConnectionAction}><StripeSandboxSubmitButton className="quiet-button" pendingText="正在检查连接…">检查测试连接（只读）</StripeSandboxSubmitButton></form>
                </div>
              )}
            </div>
          </section>

          <section className="ops-card">
            <div className="ops-card-head">
              <div><p className="eyebrow">Platform pre-review</p><h2>平台支付资质</h2></div>
              <span className={`kyc-status-pill ${kyc.status}`}><i />{KYC_STATUS_LABELS[kyc.status]}</span>
            </div>
            <div className="ops-info-list">
              <div><span>审核状态</span><strong>{KYC_STATUS_LABELS[kyc.status]}</strong></div>
              <div><span>资料版本</span><strong>v{kyc.version}</strong></div>
              <div><span>提交时间</span><strong>{kyc.submittedAt ? new Date(kyc.submittedAt).toLocaleString('zh-CN') : '尚未提交'}</strong></div>
              <div><span>审核时间</span><strong>{kyc.reviewedAt ? new Date(kyc.reviewedAt).toLocaleString('zh-CN') : '尚未审核'}</strong></div>
              <div><span>审核说明</span><strong>{kyc.merchantVisibleReason || '暂无'}</strong></div>
            </div>
            <div className="stripe-connect-action">
              <Link className="primary-button" href="/merchant/settings/stripe/kyc">{kyc.status === 'approved' ? '查看支付资质' : '填写支付资质'} <span>→</span></Link>
            </div>
          </section>

          <aside className="stripe-help-card">
            <p className="eyebrow">Sandbox setup</p>
            <h2>沙箱配置</h2>
            <ol>
              <li>在独立测试数据中完成平台预审</li>
              <li>在目标 Stripe Sandbox 中完成 Connect 设置</li>
              <li>使用同一沙箱的测试密钥</li>
              <li>{direct ? '平台预审通过后，Morrow 创建或复用子账户；商家在 Stripe 表单完成测试验证' : '完成平台预审后，在 Morrow 打开 Stripe 嵌入式测试表单'}</li>
              <li>在 Stripe 提交测试资料后，返回同步；已配置的 Webhook 也会更新状态</li>
            </ol>
            <div className="stripe-endpoint"><span>本机回调</span><code>{callbackUrl ? `${callbackUrl}/api/stripe/webhook` : '未配置'}</code></div>
            <div className="stripe-endpoint"><span>Webhook</span><code>{config.webhookConfigured ? '已配置签名密钥' : '尚未配置（可先手动同步）'}</code></div>
            <div className="stripe-endpoint"><span>当前接入</span><code>Express · 嵌入式测试开户</code></div>
            {showTestCheckout ? <p className="stripe-help-note">独立测试订单不进入原有资金余额。{!config.webhookConfigured ? '需先配置付款回调才能进入测试收银台。' : '仍须确认测试商家卡支付能力。'} <Link className="quiet-button" href={SANDBOX_CHECKOUT_PATH}>打开 10 美元测试订单</Link></p> : <p className="stripe-help-note">{direct ? '测试收款就绪后，已上架且有 USD 测试售价的商品可从原商品页下单。此处不办理退款或提现。' : '此处只查看账户和验证状态，不办理退款或提现。'}</p>}
          </aside>
        </div>

        <footer className="footer"><span>Morrow · Stripe Connect</span><span>当前商家：{merchant.name}</span></footer>
      </main>
    </div>
  );
}
