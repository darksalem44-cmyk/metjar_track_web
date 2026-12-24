import { describe, expect, it } from 'vitest';
import { periodId, periodLabel, resolvePeriod, selectPeriod, toDateInput, type PeriodSelection } from '../period';

const NOW = new Date(2026, 8, 23, 10, 30);
const custom = (customFrom: string, customTo: string): PeriodSelection => ({ key: 'custom', customFrom, customTo });
const preset = (key: PeriodSelection['key']): PeriodSelection => ({ key, customFrom: '', customTo: '' });

describe('resolvePeriod', () => {
  it('أمس: يوم أمس وحده', () => {
    const { from, to } = resolvePeriod(preset('yesterday'), NOW);
    expect(from).toEqual(new Date(2026, 8, 22));
    expect(to).toEqual(new Date(2026, 8, 22, 23, 59, 59, 999));
  });

  it('الكل: بلا حد عملي من الماضي حتى الآن', () => {
    expect(resolvePeriod(preset('all'), NOW)).toEqual({ from: new Date(2000, 0, 1), to: NOW });
  });

  it('مخصص: من بداية اليوم الأول حتى نهاية الأخير بالتوقيت المحلي', () => {
    expect(resolvePeriod(custom('2026-09-01', '2026-09-30'), NOW)).toEqual({
      from: new Date(2026, 8, 1),
      to: new Date(2026, 9, 1),
    });
  });

  it('مخصص: الحدان المعكوسان يُبدَّلان، والحد الناقص يعني يوماً واحداً', () => {
    expect(resolvePeriod(custom('2026-09-10', '2026-09-05'), NOW)).toEqual({
      from: new Date(2026, 8, 5),
      to: new Date(2026, 8, 11),
    });
    expect(resolvePeriod(custom('', '2026-09-05'), NOW)).toEqual({
      from: new Date(2026, 8, 5),
      to: new Date(2026, 8, 6),
    });
  });

  it('مخصص بلا تاريخين: آخر 7 أيام', () => {
    expect(resolvePeriod(custom('', ''), NOW)).toEqual(resolvePeriod(preset('last7'), NOW));
  });
});

describe('selectPeriod', () => {
  it('«مخصص» يبدأ بآخر 7 أيام', () => {
    expect(selectPeriod(preset('today'), 'custom', NOW)).toEqual(custom('2026-09-17', '2026-09-23'));
  });

  it('التاريخان المختاران يبقيان بعد التنقل بين الفترات', () => {
    const chosen = custom('2026-08-01', '2026-08-15');
    const elsewhere = selectPeriod(chosen, 'last30', NOW);
    expect(elsewhere.key).toBe('last30');
    expect(selectPeriod(elsewhere, 'custom', NOW)).toEqual(chosen);
  });
});

it('periodId: مفتاح مختلف لكل نافذة مخصصة، ولا يتأثر بترتيب الحدين', () => {
  expect(periodId(preset('last7'))).toBe('last7');
  expect(periodId(custom('2026-09-01', '2026-09-30'))).toBe('custom:2026-09-01:2026-09-30');
  expect(periodId(custom('2026-09-30', '2026-09-01'))).toBe('custom:2026-09-01:2026-09-30');
});

it('periodLabel', () => {
  expect(periodLabel(preset('yesterday'))).toBe('أمس');
  expect(periodLabel(preset('all'))).toBe('الكل');
  expect(periodLabel(custom('2026-09-01', '2026-09-30'))).toBe('2026/9/1 – 2026/9/30');
  expect(periodLabel(custom('2026-09-01', '2026-09-01'))).toBe('2026/9/1');
  expect(periodLabel(custom('', ''))).toBe('مخصص');
});

it('toDateInput بالتاريخ المحلي', () => {
  expect(toDateInput(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05');
});
