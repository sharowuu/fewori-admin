import { notFound } from 'next/navigation';
import { Showcase } from './showcase';

export const dynamic = 'force-dynamic';

/**
 * Local-only component gallery. Production builds must not expose this route.
 */
export default function DevUiPage() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }
  return <Showcase />;
}
