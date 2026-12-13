import { MorrowUi, NotFoundView } from '@/components/morrow-ui';

export default function NotFound() {
  return (
    <MorrowUi as="div">
      <NotFoundView actionHref="/login" actionLabel="返回登录" />
    </MorrowUi>
  );
}
