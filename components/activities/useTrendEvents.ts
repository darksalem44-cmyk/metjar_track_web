'use client';

import { useLoad, type Loaded } from '@/components/accounts/useLoad';
import { fetchAdminAlertsResult, type AlertsFetchResult } from '@/lib/notifications';

/** نافذة الاتجاهات: 8 أسابيع كاملة، وما مضى من الأسبوع الحالي. */
export const TREND_WEEKS = 8;
const TREND_DAYS = TREND_WEEKS * 7 + 7;

/** أحداث المخطط الأسبوعي ولوحة الاتجاهات (الأحدث 500 حدث). */
export function useTrendEvents(): Loaded<AlertsFetchResult> {
  return useLoad<AlertsFetchResult>(
    'trends',
    (apply) => fetchAdminAlertsResult({ days: TREND_DAYS, limit: 500, prices: false }).then(apply),
    'تعذّر تحميل الاتجاهات',
  );
}
