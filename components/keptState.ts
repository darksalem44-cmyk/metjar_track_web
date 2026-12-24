'use client';

import { useCallback, useState } from 'react';

/** ما حفظته الشاشة في إدخالها من سجل المتصفح، ومعه مكدس RouterContext في الإدخال نفسه. */
export const KEPT_KEY = 'mtKept';

/**
 * useState تبقى قيمته مع مكان الشاشة في سجل المتصفح: من فتح سجلاً من قائمة ثم رجع يجد بحثه وصفحته،
 * ومن فتح القائمة من جديد يبدأ من initial. لا يظهر شيء منها في العنوان.
 */
export function useKeptState<T>(name: string, initial: T): [T, (next: T) => void] {
  const [value, setValue] = useState<T>(() => {
    const kept = typeof window === 'undefined' ? null : window.history.state?.[KEPT_KEY];
    return kept?.[name] ?? initial;
  });
  const keep = useCallback(
    (next: T) => {
      setValue(next);
      const { state } = window.history;
      window.history.replaceState({ ...state, [KEPT_KEY]: { ...state?.[KEPT_KEY], [name]: next } }, '');
    },
    [name],
  );
  return [value, keep];
}
