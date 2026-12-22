import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Fewori — 商家后台',
  description: '独立商品页电商平台的最小后台'
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
