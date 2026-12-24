'use client';

import { useLoad, type Loaded } from '@/components/accounts/useLoad';
import type { Profile } from '@/lib/types';
import { loadStoreTotals, type StoreTotals } from './storeTotals';

export function useStoreTotals(profile: Profile): Loaded<StoreTotals> {
  return useLoad<StoreTotals>(
    `${profile.id}|${profile.role}`,
    (apply) => loadStoreTotals(profile).then(apply),
    'تعذّر تحميل الأعداد',
  );
}
