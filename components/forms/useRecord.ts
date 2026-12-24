'use client';

import { useEffect, useEffectEvent } from 'react';
import { useLoad, type Loaded } from '@/components/accounts/useLoad';
import { useRouter } from '@/components/RouterContext';
import { toastError } from '@/lib/toast';

const MISSING = 'missing';

/**
 * useLoad لسجل واحد: السجل غير الموجود (null) تنبيه ثم رجوع إلى الشاشة السابقة. الجواب المتأخر
 * بعد مغادرة الشاشة لا يُرجع شيئاً، فلا يُخرج المستخدم من الشاشة التي ذهب إليها.
 */
export function useRecord<T extends object>(
  id: string,
  load: (apply: (record: T | null) => void) => Promise<void>,
  { missingText, errorText }: { missingText: string; errorText: string },
): Loaded<T> {
  const router = useRouter();
  const result = useLoad<T | typeof MISSING>(id, (apply) => load((record) => apply(record ?? MISSING)), errorText);
  const missing = result.data === MISSING;
  const leave = useEffectEvent(() => {
    toastError(missingText);
    router.pop();
  });
  useEffect(() => {
    if (missing) leave();
  }, [missing]);
  return { ...result, data: result.data === MISSING ? null : result.data };
}
