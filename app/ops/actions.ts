'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { requireAdmin } from '@/lib/admin-auth';
import { setMerchantStatus } from '@/lib/ops';

export async function setMerchantStatusAction(formData: FormData) {
  await requireAdmin();
  const parsed = z.object({
    merchantId: z.string().min(1),
    status: z.enum(['active', 'suspended'])
  }).safeParse({ merchantId: formData.get('merchantId'), status: formData.get('status') });
  if (!parsed.success) redirect('/ops/merchants');

  await setMerchantStatus(parsed.data.merchantId, parsed.data.status);
  revalidatePath('/ops');
  revalidatePath('/ops/merchants');
  revalidatePath(`/ops/merchants/${parsed.data.merchantId}`);
  redirect(`/ops/merchants/${parsed.data.merchantId}?updated=1`);
}
