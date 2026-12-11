'use client';

import { type FormEvent, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { buyerLoginAction, buyerRegisterAction } from '@/app/actions/buyer-auth';

export function BuyerAuthForm({ mode }: { mode: 'login' | 'register' }) {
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
        ? await buyerRegisterAction(formData)
        : await buyerLoginAction(formData);

      if (!result.ok) {
        setError(result.error);
        return;
      }

      router.push('/account');
      router.refresh();
    });
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      {error ? <div className="form-error" role="alert">{error}</div> : null}

      {isRegister ? (
        <label className="field">
          <span>姓名</span>
          <input name="name" type="text" required maxLength={80} placeholder="你的名字" autoFocus />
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
        {isPending ? '请稍候…' : isRegister ? '创建买家账号' : '登录买家账号'} <span>→</span>
      </button>

      {!isRegister ? (
        <div className="demo-account">
          <span>演示买家</span>
          <code>buyer@morrow.local</code>
          <code>buyer1234</code>
        </div>
      ) : null}
    </form>
  );
}
