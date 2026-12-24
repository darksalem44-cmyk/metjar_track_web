import { useEffect, useRef } from 'react';

/** يضع المؤشر على أول حقل فيه خطأ بعد كل حفظ مرفوض. المرجع يوضع على حاوية الحقول. */
export function useErrorFocus<T extends HTMLElement = HTMLFieldSetElement>(rejectedSaves: number) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (rejectedSaves === 0) return;
    const field = ref.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]');
    field?.scrollIntoView({ block: 'center' });
    field?.focus({ preventScroll: true });
  }, [rejectedSaves]);
  return ref;
}
