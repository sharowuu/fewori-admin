import { redirect } from 'next/navigation';
import { getCurrentAdmin } from '@/lib/admin-auth';
import { AdminLoginForm } from './admin-login-form';
import { FeworiUi } from '@/components/fewori-ui';

export const dynamic = 'force-dynamic';

export default async function AdminLoginPage({ searchParams }: { searchParams?: { error?: string } }) {
  const admin = await getCurrentAdmin();
  if (admin) redirect('/ops');
  return (
    <FeworiUi as="div">
    <main className="auth-page ops-auth-page mui-auth-shell">
      <div className="auth-layout">
        <section className="auth-brand-panel ops-brand-panel mui-auth-brand">
          <span className="brand auth-brand"><span className="brand-mark">m</span><span>fewori</span></span>
          <div className="auth-brand-copy"><h1>看住平台，<br /><em>不干扰生意。</em></h1><p>平台管理员独立后台，用于查看商家、商品和交易概览。</p></div>
          <div className="auth-feature-list"><span>商家台账</span><span>平台概览</span><span>账号处置</span></div>
        </section>
        <section className="auth-form-panel mui-auth-form-panel"><div className="auth-form-wrap mui-auth-card"><h2>平台后台</h2><p className="auth-subtitle">此入口仅供平台管理员使用</p>{searchParams?.error ? <div className="form-error">{searchParams.error}</div> : null}<AdminLoginForm /></div></section>
      </div>
    </main>
    </FeworiUi>
  );
}
