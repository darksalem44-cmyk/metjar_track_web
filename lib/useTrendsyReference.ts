'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  getTrendsyReferenceState,
  loadTrendsyReference,
  subscribeTrendsyReference,
  type TrendsyReferenceState,
} from '@/lib/data/trendsyReference';
import { emptyLabels, indexReference, type TrendsyIndex, type TrendsyLabels } from '@/lib/trendsy/reference';

const SERVER_STATE: TrendsyReferenceState = { reference: null, error: null };

export interface TrendsyReferenceHook {
  /** null أثناء التحميل الأول أو عند تعذّره بلا نسخة محفوظة. */
  index: TrendsyIndex | null;
  /** صالحة دائماً: قبل وصول المراجع تعيد الرموز كما هي. */
  labels: TrendsyLabels;
  loading: boolean;
  /** «تعذّر تحميل تصنيفات ترندسي» */
  error: string | null;
  retry: () => void;
}

/** مراجع ترندسي لأي شاشة: نسخة واحدة مشتركة تُحمَّل مرة وتُحدَّث في الخلفية. */
export function useTrendsyReference(): TrendsyReferenceHook {
  const { reference, error } = useSyncExternalStore(
    subscribeTrendsyReference,
    getTrendsyReferenceState,
    () => SERVER_STATE,
  );
  // الخطأ يصل عبر الحالة المشتركة
  const retry = useCallback(() => void loadTrendsyReference().catch(() => {}), []);
  useEffect(retry, [retry]);

  const index = reference ? indexReference(reference) : null;
  return { index, labels: index ?? emptyLabels, loading: !reference && !error, error, retry };
}
