'use client';

import { useFormStatus } from 'react-dom';

export function StripeSandboxSubmitButton({ children, pendingText = '正在连接测试账户…', className = 'primary-button' }: { children: React.ReactNode; pendingText?: string; className?: string }) {
  const { pending } = useFormStatus();
  return <button className={className} type="submit" disabled={pending} aria-busy={pending}>{pending ? pendingText : children}</button>;
}
