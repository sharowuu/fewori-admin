'use client';

import { type FormEvent, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { adminLoginAction } from '@/app/actions/admin-auth';

export function AdminLoginForm() {
  const router = useRouter();
  const [error, setError] = useState('');
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await adminLoginAction(formData);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.push('/ops');
      router.refresh();
    });
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      {error ? <div className="form-error" role="alert">{error}</div> : null}
      <label className="field"><span>管理员邮箱</span><input name="email" type="email" required autoComplete="email" placeholder="admin@example.com" autoFocus /></label>
      <label className="field"><span>密码</span><input name="password" type="password" required minLength={8} maxLength={128} autoComplete="current-password" placeholder="至少 8 位" /></label>
      <button className="primary-button auth-submit" type="submit" disabled={isPending}>{isPending ? '正在登录…' : '登录平台后台'} <span>→</span></button>
      <div className="demo-account"><span>演示管理员</span><code>admin@morrow.local</code><code>admin1234</code></div>
    </form>
  );
}
