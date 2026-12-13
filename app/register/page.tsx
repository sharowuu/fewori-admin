import Link from 'next/link';
import { redirect } from 'next/navigation';
import { MorrowUi } from '@/components/morrow-ui';
import { getCurrentMerchant } from '@/lib/auth';
import { AuthForm } from '../login/auth-form';

export const dynamic = 'force-dynamic';

export default async function RegisterPage() {
  const merchant = await getCurrentMerchant();
  if (merchant) redirect('/merchant/products');

  return (
    <MorrowUi as="div">
      <main className="auth-page mui-auth-shell">
        <div className="auth-layout">
          <section className="auth-brand-panel register-panel mui-auth-brand">
            <Link className="brand auth-brand" href="/login"><span className="brand-mark">m</span><span>morrow</span></Link>
            <div className="auth-brand-copy">
              <h1>不用建店，<br /><em>只发布商品页。</em></h1>
              <p>创建自己的商家工作区，商品和订单会与其他商家完全隔离。</p>
            </div>
            <div className="auth-feature-list">
              <span>上传商品</span><span>发布页面</span><span>获取订单</span>
            </div>
          </section>

          <section className="auth-form-panel mui-auth-form-panel">
            <div className="auth-form-wrap mui-auth-card">
              <h2>创建商家账号</h2>
              <p className="auth-subtitle">已经有账号？<Link href="/login">直接登录</Link></p>
              <AuthForm mode="register" />
            </div>
          </section>
        </div>
      </main>
    </MorrowUi>
  );
}
