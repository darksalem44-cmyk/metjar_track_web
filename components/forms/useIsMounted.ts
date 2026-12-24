'use client';

import { useCallback, useEffect, useRef } from 'react';

/**
 * هل ما زالت الشاشة مفتوحة؟ يُسأل بعد طلب طويل: زر الرجوع في المتصفح يغادرها أثناءه،
 * والانتقال المتأخر بعدها ينقل المستخدم من الشاشة التي ذهب إليها.
 */
export function useIsMounted(): () => boolean {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return useCallback(() => mounted.current, []);
}
