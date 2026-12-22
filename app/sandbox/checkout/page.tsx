import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createSandboxOrderAction } from '@/app/actions/stripe-sandbox-checkout';
import { StripeSandboxSubmitButton } from '@/app/merchant/settings/stripe/sandbox-submit-button';
import { getSandboxCheckoutOverview, inspectSandboxPaymentReadiness } from '@/lib/stripe-sandbox-checkout';
import { isSandboxCheckoutEnabled, SANDBOX_COMMISSION_PATH, SANDBOX_CHECKOUT_PRODUCT as product } from '@/lib/stripe-sandbox-checkout-config';
import { checkoutErrorMessage } from './copy';
import styles from './checkout.module.css';
import { FeworiUi } from '@/components/fewori-ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Fewori · 10 美元沙箱订单', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function SandboxCheckoutPage({ searchParams }: {
  searchParams?: { error?: string; check?: string };
}) {
  if (!isSandboxCheckoutEnabled()) notFound();
  const overview = await getSandboxCheckoutOverview();
  const { configuration, accountBound } = overview;
  let readiness: Awaited<ReturnType<typeof inspectSandboxPaymentReadiness>> | null = null;
  let readinessError = false;
  if (searchParams?.check === '1' && configuration.status === 'ready' && accountBound) {
    try { readiness = await inspectSandboxPaymentReadiness(); }
    catch { readinessError = true; }
  }
  const error = checkoutErrorMessage(searchParams?.error);

  return (
    <FeworiUi as="div">
    <main className={styles.main}>
      <nav className={styles.nav} aria-label="沙箱导航">
        <Link className={styles.brand} href="/merchant/settings/stripe">FEWORI</Link>
        <span className={styles.flag}>Stripe 沙箱 · 无真实扣款</span>
      </nav>
      <header className={styles.intro}>
        <h1>10 美元沙箱订单</h1>
        <p>创建一笔独立测试订单，再进入 Stripe 测试收银台。请只使用官方测试卡。</p>
      </header>
      <section className={styles.card} aria-label="测试商品和付款条件">
        <h2>{product.title}</h2>
        <p className={styles.description}>Custom 独立测试夹具。固定一件，不收运费，不发货，不计入现有账户余额。原 Express 商家和订单保留，本入口不验证 Express 入驻。</p>
        <dl className={styles.rows}>
          <div><dt>可用测试库存</dt><dd>{overview.stock} 件</dd></div>
          <div><dt>运费</dt><dd>0.00 USD</dd></div>
          <div><dt>应付合计</dt><dd className={styles.total}>10.00 USD</dd></div>
        </dl>
        {!accountBound && <div className={`${styles.notice} ${styles.warning}`}><p>当前没有已绑定的测试商家，无法创建订单。</p></div>}
        {configuration.status !== 'ready' && <div className={`${styles.notice} ${styles.warning}`}><p>本机 Stripe 测试连接尚未配置。</p></div>}
        {!configuration.webhookConfigured && <div className={`${styles.notice} ${styles.warning}`}><p>付款回调（Webhook）尚未配置。可以预览，但暂不能进入测试收银台。</p></div>}
        {accountBound && !overview.chargesEnabled && !readiness && <div className={`${styles.notice} ${styles.warning}`}><p>上次同步时，Stripe 尚未启用商家收款能力。可检查最新状态。</p></div>}
        {readiness && <div role="status" className={`${styles.notice} ${readiness.ready ? '' : styles.warning}`}>
          <p>{readiness.ready ? 'Stripe 已启用该测试商家的卡支付能力。' : 'Stripe 尚未启用该测试商家的卡支付能力。'}</p>
          {!readiness.ready && readiness.requirementCategories.length > 0 && <ul>{readiness.requirementCategories.map(category => <li key={category}>{category}</li>)}</ul>}
          {readiness.verificationPending && <p>部分测试资料仍待 Stripe 验证。</p>}
        </div>}
        {readinessError && <div role="alert" className={`${styles.notice} ${styles.warning}`}><p>暂未能读取最新测试状态。请核对目标沙箱后再试。</p></div>}
        {error && <div role="alert" className={`${styles.notice} ${styles.warning}`}><p>{error}</p></div>}
        <div className={styles.actions}>
          {accountBound && overview.stock > 0 && <form action={createSandboxOrderAction}>
            <input name="submissionId" type="hidden" value={randomUUID()} />
            <StripeSandboxSubmitButton pendingText="正在创建订单…">创建测试订单</StripeSandboxSubmitButton>
          </form>}
          {configuration.status === 'ready' && accountBound && <Link className="quiet-button" href="?check=1" prefetch={false}>检查 Stripe 收款能力（只读）</Link>}
          <Link className="quiet-button" href={SANDBOX_COMMISSION_PATH} prefetch={false}>查看 2% 抽佣测试</Link>
        </div>
      </section>
      <p className={styles.support}>此处的测试商品、订单和支付记录独立于 Fewori 的模拟业务数据。</p>
    </main>
    </FeworiUi>
  );
}
