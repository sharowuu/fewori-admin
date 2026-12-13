import type { ReactNode } from 'react';
import { MorrowUi } from '@/components/morrow-ui';

export default function DevUiLayout({ children }: { children: ReactNode }) {
  return (
    <MorrowUi className="mui-dev-root" as="div">
      {children}
    </MorrowUi>
  );
}
