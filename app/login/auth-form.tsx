'use client';

import { type FormEvent, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { loginAction, registerAction } from '@/app/actions/auth';

export function AuthForm({ mode, sandbox = false }: { mode: 'login' | 'register'; sandbox?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [isPending, startTransition] = useTransition();
  const isRegister = mode === 'register';

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const formData = new FormData(event.currentTarget);

    startTransition(async () => {
      const result = isRegister
        ? await registerAction(formData)
        : await loginAction(formData);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      router.push('/merchant/products');
      router.refresh();
    });
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      {error ? <div className="form-error" role="alert">{error}</div> : null}

      {isRegister ? (
        <label className="field">
          <span>商家名称</span>
          <input name="merchantName" type="text" required maxLength={80} placeholder="例如：Morrow Studio" autoFocus />
          <small>会显示在商家后台和后续商品页中。</small>
        </label>
      ) : null}

      <label className="field">
        <span>邮箱</span>
        <input name="email" type="email" required autoComplete="email" placeholder="you@example.com" autoFocus={!isRegister} />
      </label>

      <label className="field">
        <span>密码</span>
        <input name="password" type="password" required minLength={8} maxLength={128} autoComplete={isRegister ? 'new-password' : 'current-password'} placeholder="至少 8 位" />
      </label>

      {isRegister ? (
        <label className="field">
          <span>确认密码</span>
          <input name="confirmPassword" type="password" required minLength={8} maxLength={128} autoComplete="new-password" placeholder="再次输入密码" />
        </label>
      ) : null}

      <button className="primary-button auth-submit" type="submit" disabled={isPending}>
        {isPending ? '请稍候…' : isRegister ? '创建商家账号' : '登录商家后台'} <span>→</span>
      </button>

      {!isRegister ? (
        <div className="demo-account">
          <span>{sandbox ? 'Stripe 沙箱专用测试账号' : '演示账号'}</span>
          <code>{sandbox ? 'sandbox-merchant@example.com' : 'demo@morrow.local'}</code>
          <code>{sandbox ? 'sandbox1234' : 'morrow1234'}</code>
        </div>
      ) : null}
    </form>
  );
}
