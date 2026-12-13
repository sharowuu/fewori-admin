'use client';

import { useEffect, useRef, useState } from 'react';
import { loadConnectAndInitialize } from '@stripe/connect-js/pure';
import type { StripeConnectInstance } from '@stripe/connect-js';
import { refreshStripeSandboxAccountAction } from '@/app/actions/stripe';
import { StripeSandboxSubmitButton } from './sandbox-submit-button';

export function EmbeddedOnboarding({ publishableKey, connected }: { publishableKey: string; connected: boolean }) {
  const mount = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<'loading' | 'loaded' | 'error' | 'exited'>('loading');
  const [error, setError] = useState('');

  useEffect(() => {
    const container = mount.current;
    if (!open || !container) return;
    const abort = new AbortController();
    let instance: StripeConnectInstance | undefined;
    let finished = false;
    const timeout = window.setTimeout(() => {
      if (!finished) {
        setError('Stripe 表单加载超时。可以关闭后重试，或使用 Stripe 托管入口。');
        setState('error');
      }
    }, 30000);
    try {
      instance = loadConnectAndInitialize({
        publishableKey,
        fetchClientSecret: async () => {
          const res = await fetch('/api/stripe/onboarding-session', { method: 'POST', cache: 'no-store', signal: abort.signal, credentials: 'same-origin' });
          const data = await res.json() as { clientSecret?: string; error?: string };
          if (!res.ok || !data.clientSecret) {
            const message = data.error === 'kyc_required' ? '平台资质尚未通过或已经过期。'
              : data.error === 'retry_review' || data.error === 'profile_changed' ? '之前的开户结果需要核对，请联系平台，避免重复开户。'
              : data.error === 'profile_required' ? '还没有可用于开户的已审核企业资料。'
              : data.error === 'account_mismatch' ? '当前商家与目标测试账户不匹配，未更改绑定。'
              : '暂时无法建立 Stripe 测试会话，请重试或使用托管入口。';
            if (!abort.signal.aborted) { finished = true; setError(message); setState('error'); }
            throw new Error('Onboarding session unavailable');
          }
          return data.clientSecret;
        }
      });
      const component = instance.create('account-onboarding');
      component.setOnStepChange(() => { if (!abort.signal.aborted) { finished = true; setState('loaded'); } });
      component.setOnLoadError(() => {
        if (abort.signal.aborted) return;
        finished = true;
        setError(previous => previous || 'Stripe 表单暂未加载。可重试，或使用 Stripe 托管入口；请勿输入真实资料。');
        setState('error');
      });
      component.setOnExit(() => {
        if (abort.signal.aborted) return;
        finished = true;
        container.replaceChildren();
        setState('exited');
      });
      container.replaceChildren(component);
    } catch {
      finished = true;
      setError('无法加载 Stripe 表单，请使用托管入口或稍后重试。');
      setState('error');
    }
    return () => {
      abort.abort();
      window.clearTimeout(timeout);
      container.replaceChildren();
      if (instance) void instance.logout().catch(() => undefined);
    };
  }, [open, publishableKey]);

  return <div className="stripe-onboarding-form">
    {!open ? <button className="mui-btn mui-btn--primary" type="button" onClick={() => { setError(''); setState('loading'); setOpen(true); }}>
      {connected ? '去补充 Stripe 资料' : '开始 Stripe 嵌入式开户'} <span aria-hidden="true">→</span>
    </button> : <>
      <button className="quiet-button" type="button" onClick={() => setOpen(false)}>关闭 Stripe 表单</button>
      {state === 'loading' ? <p role="status">正在加载 Stripe 测试表单…</p> : null}
      {state === 'error' ? <p role="alert">{error}</p> : null}
      {state === 'exited' ? <div>
        <p role="status">已退出表单。请同步 Stripe 状态，退出不代表审核完成。</p>
        <form action={refreshStripeSandboxAccountAction}><StripeSandboxSubmitButton className="quiet-button">同步测试账户状态</StripeSandboxSubmitButton></form>
      </div> : null}
      <div ref={mount} hidden={state === 'error' || state === 'exited'} aria-label="Stripe 测试开户表单" />
    </>}
  </div>;
}
