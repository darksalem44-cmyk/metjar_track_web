'use client';

import { useMemo } from 'react';
import FilterPills from '@/components/accounts/FilterPills';
import { useKeptState } from '@/components/keptState';
import { TextField } from '@/components/ui/fields';
import { periodOptions } from '@/lib/constants';
import { localDate } from '@/lib/format';
import {
  allPeriodOption,
  periodId,
  periodLabel,
  resolvePeriod,
  selectPeriod,
  type ActivityPeriod,
  type DateRange,
  type PeriodSelection,
} from './period';

export interface PeriodState {
  selection: PeriodSelection;
  setSelection: (selection: PeriodSelection) => void;
  /** ثابت ما لم يتغيّر الاختيار، فتبقى صفحات السجل على النافذة نفسها. */
  range: DateRange;
  id: string;
  label: string;
}

export function usePeriod(initial: ActivityPeriod): PeriodState {
  const [selection, setSelection] = useKeptState<PeriodSelection>('period', { key: initial, customFrom: '', customTo: '' });
  const range = useMemo(() => resolvePeriod(selection, new Date()), [selection]);
  return { selection, setSelection, range, id: periodId(selection), label: periodLabel(selection) };
}

/** أزرار الفترة، وحقلا التاريخ عند اختيار «مخصص». */
export default function PeriodFilter({
  period: { selection, setSelection },
  withAll,
}: {
  period: PeriodState;
  /** يضيف «الكل» (بلا حد زمني). */
  withAll?: boolean;
}) {
  const today = localDate(new Date());
  return (
    <div className="space-y-3">
      <FilterPills<ActivityPeriod>
        label="الفترة"
        options={withAll ? [...periodOptions, allPeriodOption] : periodOptions}
        value={selection.key}
        onChange={(key) => setSelection(selectPeriod(selection, key, new Date()))}
        className="overflow-x-auto pb-1"
      />
      {selection.key === 'custom' && (
        <div className="grid grid-cols-2 gap-2.5 max-w-md">
          <TextField
            label="من"
            type="date"
            value={selection.customFrom}
            max={selection.customTo || today}
            onChange={(e) => setSelection({ ...selection, customFrom: e.target.value })}
          />
          <TextField
            label="إلى"
            type="date"
            value={selection.customTo}
            min={selection.customFrom}
            max={today}
            onChange={(e) => setSelection({ ...selection, customTo: e.target.value })}
          />
        </div>
      )}
    </div>
  );
}
