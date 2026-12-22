'use client';

import { type FormEvent, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { loginAction, registerAction } from '@/app/actions/auth';
import { Button, Input } from '@/components/fewori-ui';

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
    <form className="auth-form mui-stack" onSubmit={handleSubmit}>
      {error ? <div className="form-error" role="alert">{error}</div> : null}

      {isRegister ? (
        <Input
          name="merchantName"
          label="商家名称"
          hint="会显示在商家后台和后续商品页中。"
          type="text"
          required
          maxLength={80}
          placeholder="例如：Fewori Studio"
          autoFocus
        />
      ) : null}

      <Input
        name="email"
        label="邮箱"
        type="email"
        required
        autoComplete="email"
        placeholder="you@example.com"
        autoFocus={!isRegister}
      />

      <Input
        name="password"
        label="密码"
        type="password"
        required
        minLength={8}
        maxLength={128}
        autoComplete={isRegister ? 'new-password' : 'current-password'}
        placeholder="至少 8 位"
      />

      {isRegister ? (
        <Input
          name="confirmPassword"
          label="确认密码"
          type="password"
          required
          minLength={8}
          maxLength={128}
          autoComplete="new-password"
          placeholder="再次输入密码"
        />
      ) : null}

      <Button className="auth-submit" variant="primary" size="lg" type="submit" loading={isPending} style={{ width: '100%' }}>
        {isRegister ? '创建商家账号' : '登录商家后台'}
      </Button>

      {!isRegister ? (
        <div className="demo-account mui-auth-demo">
          <span>{sandbox ? 'Stripe 沙箱专用测试账号' : '演示账号'}</span>
          <code>{sandbox ? 'sandbox-merchant@example.com' : 'demo@fewori.local'}</code>
          <code>{sandbox ? 'sandbox1234' : 'fewori1234'}</code>
        </div>
      ) : null}
    </form>
  );
}
