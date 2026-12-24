import { periodOptions } from '@/lib/constants';
import type { PeriodKey } from '@/lib/types';
import { localDate } from '@/lib/format';
import { formatDateLocal, getPeriodRange } from '@/lib/utils';

/** الفترات المشتركة مع الموبايل، و«الكل» في قائمة الحسابات. */
export type ActivityPeriod = PeriodKey | 'all';

export interface PeriodSelection {
  key: ActivityPeriod;
  /** حدّا «مخصص» بصيغة YYYY-MM-DD؛ فارغ = لم يُحدَّد. */
  customFrom: string;
  customTo: string;
}

/** from مشمول وto غير مشمول، كما تقرأ الاستعلامات event_at. */
export interface DateRange {
  from: Date;
  to: Date;
}

export const allPeriodOption: { value: ActivityPeriod; label: string } = { value: 'all', label: 'الكل' };

function localMidnight(value: string, addDays = 0): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + addDays) : null;
}

/** حدّا «مخصص» مرتّبان: الحد الناقص يساوي الآخر، والمعكوسان يُبدَّلان. */
function customBounds({ customFrom, customTo }: PeriodSelection): [string, string] | null {
  const bounds = [customFrom || customTo, customTo || customFrom].sort();
  return bounds[0] ? [bounds[0], bounds[1]] : null;
}

/** اختيار فترة. «مخصص» يبدأ بآخر 7 أيام كما يفتح منتقي التاريخ في الموبايل. */
export function selectPeriod(current: PeriodSelection, key: ActivityPeriod, now: Date): PeriodSelection {
  if (key !== 'custom' || customBounds(current)) return { ...current, key };
  return { key, customFrom: localDate(getPeriodRange('last7', now).from), customTo: localDate(now) };
}

export function resolvePeriod(selection: PeriodSelection, now: Date): DateRange {
  if (selection.key === 'all') return { from: new Date(2000, 0, 1), to: now };
  if (selection.key !== 'custom') return getPeriodRange(selection.key, now);
  const bounds = customBounds(selection);
  const from = bounds && localMidnight(bounds[0]);
  const to = bounds && localMidnight(bounds[1], 1);
  return from && to ? { from, to } : getPeriodRange('last7', now);
}

/** عنوان يوم في سجل النشاط: «اليوم» أو «أمس» أو تاريخه. */
export function dayLabel(value: string, now: Date = new Date()): string {
  const day = formatDateLocal(value);
  if (day === formatDateLocal(now)) return 'اليوم';
  return day === formatDateLocal(getPeriodRange('yesterday', now).from) ? 'أمس' : day;
}

/** يميّز الفترة في مفاتيح التحميل والكاش. */
export function periodId(selection: PeriodSelection): string {
  if (selection.key !== 'custom') return selection.key;
  return `custom:${customBounds(selection)?.join(':') ?? ''}`;
}

export function periodLabel(selection: PeriodSelection): string {
  const bounds = selection.key === 'custom' ? customBounds(selection) : null;
  if (bounds) {
    const [from, to] = bounds.map((value) => formatDateLocal(localMidnight(value)!));
    return from === to ? from : `${from} – ${to}`;
  }
  return [...periodOptions, allPeriodOption].find((o) => o.value === selection.key)?.label ?? '';
}
