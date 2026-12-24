'use client';

import { useCallback, useEffect, useEffectEvent, useState } from 'react';

export interface Loaded<T> {
  /** آخر نتيجة وصلت، ولو كانت لمفتاح سابق (تبقى معروضة حتى تصل الجديدة). */
  data: T | null;
  /** نتيجة المفتاح الحالي لم تصل بعد. */
  loading: boolean;
  /** رسالة فشل المفتاح الحالي. */
  error: string | null;
  reload: () => void;
}

/**
 * يحمّل بيانات تتبع key ويعيد التحميل كلما تغيّر. الرد المتأخر لمفتاح سابق يُهمَل،
 * فلا يستبدل نتيجة أحدث. load يستدعي apply مرة، أو مرتين مع cachedLoad (المخزّن ثم الشبكة).
 */
export function useLoad<T>(
  key: string,
  load: (apply: (data: T) => void) => Promise<void>,
  errorText: string,
): Loaded<T> {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: T } | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const loadKey = `${attempt}|${key}`;
  const start = useEffectEvent(load);

  useEffect(() => {
    let active = true;
    start((data) => {
      if (active) setResult({ key: loadKey, data });
    }).catch((e: unknown) => {
      if (active) setFailure({ key: loadKey, message: typeof e === 'string' ? e : errorText });
    });
    return () => {
      active = false;
    };
  }, [loadKey, errorText]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const failed = failure?.key === loadKey;
  return {
    data: result?.data ?? null,
    loading: result?.key !== loadKey && !failed,
    error: failed && result?.key !== loadKey ? failure.message : null,
    reload,
  };
}
