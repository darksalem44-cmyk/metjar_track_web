'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useKeptState } from '@/components/keptState';
import { cachedLoad, cacheKey } from '@/lib/cache';

interface PageResult<T> {
  items: T[];
  hasMore: boolean;
}

interface Options<T> {
  /** نطاق الكاش (stores / products ...) الذي يبطله cacheBump عند أي تعديل. */
  domain: string;
  /** نص يصف الاستعلام كاملاً (البحث + الفلاتر + النطاق): أي تغيّر فيه يعيد القائمة إلى الصفحة الأولى. */
  query: string;
  pageSize: number;
  fetchPage: (page: number) => Promise<PageResult<T>>;
  /** عدد النتائج لنفس الاستعلام، لا العدد الكلي. */
  fetchCount: () => Promise<number>;
  errorText: string;
}

export interface PagedList<T> {
  items: T[];
  page: number;
  hasMore: boolean;
  /** null: العدد غير معروف بعد أو فشل العد. */
  total: number | null;
  pageCount: number | null;
  /** أول تحميل، ولا شيء معروض بعد. */
  loading: boolean;
  /** نتيجة سابقة معروضة ريثما تصل الجديدة. */
  refreshing: boolean;
  error: string | null;
  goToPage: (page: number) => void;
  reload: () => void;
}

/**
 * قائمة مرقّمة بنمط الكاش أولاً. كل طلب مربوط باستعلامه، فالرد المتأخر لبحث قديم
 * يُهمَل ولا يستبدل نتيجة أحدث، والعدد يتبع نفس الاستعلام.
 */
export function usePagedList<T>({ domain, query, pageSize, fetchPage, fetchCount, errorText }: Options<T>): PagedList<T> {
  const [target, setTarget] = useKeptState('page', { query, page: 0 });
  const [reloads, setReloads] = useState(0);
  const [result, setResult] = useState<(PageResult<T> & { key: string }) | null>(null);
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null);
  const [count, setCount] = useState<{ key: string; total: number } | null>(null);

  const page = target.query === query ? target.page : 0;
  const queryKey = `${domain}|${query}|${reloads}`;
  const pageKey = `${queryKey}|${page}`;

  const latest = useRef({ fetchPage, fetchCount, errorText });
  useEffect(() => {
    latest.current = { fetchPage, fetchCount, errorText };
  });

  useEffect(() => {
    let active = true;
    cachedLoad(
      cacheKey(domain, `list:${query}:size${pageSize}:page${page}`),
      () => latest.current.fetchPage(page),
      (res) => {
        if (!active) return;
        setResult({ ...res, key: pageKey });
        setFailure(null);
      },
    ).catch((e: unknown) => {
      if (active) setFailure({ key: pageKey, message: typeof e === 'string' ? e : latest.current.errorText });
    });
    return () => {
      active = false;
    };
  }, [domain, query, page, pageSize, pageKey]);

  useEffect(() => {
    let active = true;
    latest.current
      .fetchCount()
      .then((total) => {
        if (active) setCount({ key: queryKey, total });
      })
      .catch(() => {
        // فشل العد لا يُفشل القائمة: يبقى التنقل بالتالي/السابق عبر hasMore
      });
    return () => {
      active = false;
    };
  }, [queryKey]);

  const settled = result?.key === pageKey || failure?.key === pageKey;
  const total = count?.key === queryKey ? count.total : null;

  const goToPage = useCallback((next: number) => setTarget({ query, page: Math.max(0, next) }), [query, setTarget]);
  const reload = useCallback(() => setReloads((n) => n + 1), []);

  return {
    items: result?.items ?? [],
    page,
    hasMore: result?.hasMore ?? false,
    total,
    pageCount: total === null ? null : Math.max(1, Math.ceil(total / pageSize)),
    loading: !settled && result === null,
    refreshing: !settled && result !== null,
    error: failure?.key === pageKey ? failure.message : null,
    goToPage,
    reload,
  };
}
