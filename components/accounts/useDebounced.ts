'use client';

import { useEffect, useState } from 'react';

/** القيمة بعد توقف المستخدم عن الكتابة، فلا يُرسل طلب مع كل حرف. */
export function useDebounced(value: string, delayMs = 400): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}
