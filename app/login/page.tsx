import Link from 'next/link';
import { redirect } from 'next/navigation';
import { MorrowUi } from '@/components/morrow-ui';
import { getCurrentMerchant } from '@/lib/auth';
import { AuthForm } from './auth-form';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const merchant = await getCurrentMerchant();
  if (merchant) redirect('/merchant/products');

  return (
    <MorrowUi as="div">
      <main className="auth-page mui-auth-shell">
        <div className="auth-layout">
          <section className="auth-brand-panel mui-auth-brand">
            <Link className="brand auth-brand" href="/login"><span className="brand-mark">m</span><span>morrow</span></Link>
            <div className="auth-brand-copy">
              <h1>商品即页面，<br /><em>生意从这里开始。</em></h1>
              <p>登录后管理自己的商品、订单和独立商品页。</p>
            </div>
            <div className="auth-feature-list">
              <span>独立商品页</span><span>订单与物流</span><span>本地模拟支付</span>
            </div>
          </section>

          <section className="auth-form-panel mui-auth-form-panel">
            <div className="auth-form-wrap mui-auth-card">
              <h2>登录商家后台</h2>
              <p className="auth-subtitle">还没有账号？<Link href="/register">创建商家账号</Link></p>
              <AuthForm mode="login" sandbox={process.env.MORROW_STRIPE_SANDBOX === '1'} />
            </div>
          </section>
        </div>
      </main>
    </MorrowUi>
  );
}
