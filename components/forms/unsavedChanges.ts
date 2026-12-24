'use client';

import { useCallback, useEffect, useState } from 'react';

/** النموذج المفتوح الذي فيه ما لم يُحفظ. لا يُفتح إلا نموذج واحد. */
let unsaved: object | null = null;

export const hasUnsavedChanges = () => unsaved !== null;

/** وافق المستخدم على ضياع ما كتبه. */
export const discardUnsavedChanges = () => {
  unsaved = null;
};

/**
 * يسأل قبل مغادرة نموذج تغيّر: تنقل التطبيق وزر الرجوع (RouterContext)، وإغلاق الصفحة أو تحديثها.
 * الدالة المعادة تُستدعى بعد الحفظ وقبل الانتقال.
 */
export function useUnsavedChanges(changed: boolean): () => void {
  const [form] = useState(() => ({}));
  const saved = useCallback(() => {
    // حفظ انتهى بعد مغادرة نموذجه لا يخص النموذج المفتوح الآن
    if (unsaved === form) unsaved = null;
  }, [form]);

  useEffect(() => {
    if (!changed) return;
    unsaved = form;
    const onUnload = (e: BeforeUnloadEvent) => {
      if (unsaved === form) e.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      saved();
    };
  }, [changed, form, saved]);

  return saved;
}
