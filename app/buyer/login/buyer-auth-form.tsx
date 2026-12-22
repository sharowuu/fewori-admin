'use client';

import { type FormEvent, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { buyerLoginAction, buyerRegisterAction } from '@/app/actions/buyer-auth';
import { Button, Input } from '@/components/fewori-ui';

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
    <form className="auth-form mui-stack" onSubmit={handleSubmit}>
      {error ? <div className="form-error" role="alert">{error}</div> : null}

      {isRegister ? (
        <Input name="name" label="姓名" type="text" required maxLength={80} placeholder="你的名字" autoFocus />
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
        {isRegister ? '创建买家账号' : '登录买家账号'}
      </Button>

      {!isRegister ? (
        <div className="demo-account mui-auth-demo">
          <span>演示买家</span>
          <code>buyer@fewori.local</code>
          <code>buyer1234</code>
        </div>
      ) : null}
    </form>
  );
}
