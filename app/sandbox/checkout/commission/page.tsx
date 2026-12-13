import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createSandboxCommissionOrderAction } from '@/app/actions/stripe-sandbox-checkout';
import { StripeSandboxSubmitButton } from '@/app/merchant/settings/stripe/sandbox-submit-button';
import { getSandboxCheckoutOverview, inspectSandboxPaymentReadiness } from '@/lib/stripe-sandbox-checkout';
import { isSandboxCheckoutEnabled, SANDBOX_CHECKOUT_PATH, SANDBOX_COMMISSION_PRODUCT as product } from '@/lib/stripe-sandbox-checkout-config';
import { checkoutErrorMessage } from '../copy';
import styles from '../checkout.module.css';
import { MorrowUi } from '@/components/morrow-ui';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Morrow · 2% 沙箱抽佣', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function CommissionPage({ searchParams }: { searchParams?: { check?: string; error?: string } }) {
  if (!isSandboxCheckoutEnabled()) notFound();
  const overview = await getSandboxCheckoutOverview(product);
  let readiness: Awaited<ReturnType<typeof inspectSandboxPaymentReadiness>> | null = null;
  let checkError = false;
  if (searchParams?.check === '1' && overview.configuration.status === 'ready' && overview.accountBound) {
    try { readiness = await inspectSandboxPaymentReadiness(product); } catch { checkError = true; }
  }
  const canCreate = readiness?.ready && overview.configuration.webhookConfigured && overview.stock > 0;
  const error = checkoutErrorMessage(searchParams?.error);
  return <MorrowUi as="div"><main className={styles.main}>
    <nav className={styles.nav} aria-label="抽佣测试导航">
      <Link className={styles.brand} href={SANDBOX_CHECKOUT_PATH}>MORROW</Link>
      <span className={styles.flag}>Stripe 沙箱 · 无真实扣款</span>
    </nav>
    <header className={styles.intro}>
      <h1>2% 平台服务费测试</h1>
      <p>买家直接向测试商家付款，Morrow 另收服务费。不是商家总费率 2%，也不是 5% 包干价。</p>
    </header>
    <section className={styles.card} aria-label="抽佣规则与测试状态">
      <h2>{product.title}</h2>
      <p className={styles.description}>仅测试一笔新订单。不改原 Custom/Express 绑定、已付款订单、人民币模拟余额或提现。</p>
      <dl className={styles.rows}>
        <div><dt>买家实付</dt><dd className={styles.total}>10.00 USD</dd></div>
        <div><dt>Morrow 服务费</dt><dd>2% · 0.20 USD</dd></div>
        <div><dt>Stripe 处理费</dt><dd>商家承担 · 按实际账单核对</dd></div>
        <div><dt>商家净额</dt><dd>9.80 USD 再减 Stripe 实际处理费</dd></div>
        <div><dt>无法追回的商家负余额</dt><dd>必须核验 Stripe 为责任方</dd></div>
        <div><dt>可用测试库存</dt><dd>{overview.stock} 件</dd></div>
      </dl>
      <div className={styles.notice}><p>Stripe 承担关联账户负余额不代表平台所有损失都由 Stripe 承担。本入口必须读回账户责任配置，不使用页面文字替代验证。</p></div>
      {!overview.accountBound && <div className={`${styles.notice} ${styles.warning}`}><p>还没有绑定符合责任模型的独立测试账户。原 Custom 不能替代，付款暂不开放。</p></div>}
      {!overview.configuration.webhookConfigured && <div className={`${styles.notice} ${styles.warning}`}><p>Webhook 尚未配置，请保持本机监听终端运行。</p></div>}
      {readiness && <div role="status" className={`${styles.notice} ${readiness.ready ? '' : styles.warning}`}>
        <p>{readiness.ready ? '账户责任配置及测试卡收款能力已核验通过。' : '责任配置已核验，但 Stripe 卡收款能力尚未启用。请完成官方测试入驻。'}</p>
        {!readiness.ready && <ul>{readiness.requirementCategories.map(category => <li key={category}>{category}</li>)}</ul>}
      </div>}
      {checkError && <div role="alert" className={`${styles.notice} ${styles.warning}`}><p>责任配置或状态核验失败，不会生成付款。</p></div>}
      {error && <div role="alert" className={`${styles.notice} ${styles.warning}`}><p>{error}</p></div>}
      <div className={styles.actions}>
        {canCreate && <form action={createSandboxCommissionOrderAction}>
          <input name="submissionId" type="hidden" value={randomUUID()} />
          <StripeSandboxSubmitButton pendingText="正在创建收费测试订单…">创建 2% 服务费测试订单</StripeSandboxSubmitButton>
        </form>}
        {overview.accountBound && <Link className="quiet-button" href="?check=1" prefetch={false}>核验账户责任与收款能力</Link>}
        <Link className="quiet-button" href={SANDBOX_CHECKOUT_PATH}>返回原支付测试</Link>
      </div>
    </section>
    <p className={styles.support}>付款成功与佣金到账分别核对；未收到应用费/余额交易时显示待核对，不按估算显示实收。争议中心、完整对账和退款另行开发。</p>
  </main></MorrowUi>;
}
