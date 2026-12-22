import { FeworiUi, NotFoundView } from '@/components/fewori-ui';

export default function NotFound() {
  return (
    <FeworiUi as="div">
      <NotFoundView actionHref="/login" actionLabel="返回登录" />
    </FeworiUi>
  );
}
