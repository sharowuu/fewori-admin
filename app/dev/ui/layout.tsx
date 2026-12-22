import type { ReactNode } from 'react';
import { FeworiUi } from '@/components/fewori-ui';

export default function DevUiLayout({ children }: { children: ReactNode }) {
  return (
    <FeworiUi className="mui-dev-root" as="div">
      {children}
    </FeworiUi>
  );
}
