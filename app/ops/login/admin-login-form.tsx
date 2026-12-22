'use client';

import { type FormEvent, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { adminLoginAction } from '@/app/actions/admin-auth';
import { Button, Input } from '@/components/fewori-ui';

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
    <form className="auth-form mui-stack" onSubmit={handleSubmit}>
      {error ? <div className="form-error" role="alert">{error}</div> : null}
      <Input name="email" label="管理员邮箱" type="email" required autoComplete="email" placeholder="admin@example.com" autoFocus />
      <Input name="password" label="密码" type="password" required minLength={8} maxLength={128} autoComplete="current-password" placeholder="至少 8 位" />
      <Button className="auth-submit" variant="primary" size="lg" type="submit" loading={isPending} style={{ width: '100%' }}>
        登录平台后台
      </Button>
      <div className="demo-account mui-auth-demo">
        <span>演示管理员</span>
        <code>admin@fewori.local</code>
        <code>admin1234</code>
      </div>
    </form>
  );
}
