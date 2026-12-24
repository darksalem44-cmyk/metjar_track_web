import { describe, expect, it, vi } from 'vitest';
import {
  buildActivityTrendSeries,
  buildTopEntities,
  formatDelta,
  trendToCsv,
  weekDelta,
  type TrendEventLike,
} from '@/lib/trends';
import { NOW } from './helpers/alerts';

vi.mock('@/lib/supabase', () => import('./helpers/supabase'));

const ahmad = { actorId: 'u1', actorName: 'أحمد' };
const cookie = { entityType: 'product', entityId: 'p1', entityName: 'كوكيز' } as const;
const events: TrendEventLike[] = [
  { action: 'created', entityType: 'store', entityId: 's1', entityName: 'س1', ...ahmad, eventAt: '2026-09-21T09:00:00' },
  { action: 'created', ...cookie, ...ahmad, eventAt: '2026-09-22T09:00:00' },
  { action: 'updated', ...cookie, actorId: 'u2', actorName: 'سارة', eventAt: '2026-09-22T15:00:00' },
  { action: 'created', entityType: 'branch', entityId: 'b1', entityName: 'فرع', ...ahmad, eventAt: '2026-09-16T09:00:00' },
  // خارج النافذة
  { action: 'deleted', entityType: 'store', entityId: 's9', entityName: 'قديم', ...ahmad, eventAt: '2026-08-01T09:00:00' },
];
const series = buildActivityTrendSeries(events, { weeks: 2, now: NOW });
const tops = buildTopEntities(events, { weeks: 2, now: NOW, limit: 2 });

describe('buildActivityTrendSeries', () => {
  it('مفاتيح الأسابيع: بداية كل أسبوع (الأحد) بالتاريخ المحلي لا UTC، والأحدث أولاً', () => {
    const empty = buildActivityTrendSeries([], { weeks: 4, now: NOW });
    expect(empty.map((week) => week.key)).toEqual(['2026-09-20', '2026-09-13', '2026-09-06', '2026-08-30']);
    expect(empty.map((week) => new Date(week.start))).toEqual([
      new Date(2026, 8, 20),
      new Date(2026, 8, 13),
      new Date(2026, 8, 6),
      new Date(2026, 7, 30),
    ]);
  });

  it('الأسبوع الحالي: الإجمالي والإضافات والتعديلات والفاعلون والكيانات المختلفة', () => {
    expect(series[0]).toMatchObject({ total: 3, created: 2, updated: 1, deleted: 0, actorCount: 2, entityCount: 2 });
  });

  it('الأسبوع السابق', () => {
    expect(series[1]).toMatchObject({ total: 1, created: 1 });
  });

  it('الأقدم خارج النافذة', () => {
    expect(series.map((week) => week.deleted)).toEqual([0, 0]);
  });
});

describe('الفرق بين الأسابيع', () => {
  it('weekDelta الحالي', () => {
    expect(weekDelta(series[0], series)).toBe(2);
  });

  it('weekDelta بلا سابق', () => {
    expect(weekDelta(series[1], series)).toBeNull();
  });

  it.each([
    ['صفر', 0, 'مطابق للأسبوع السابق'],
    ['واحد', 1, 'زيادة حدث واحد عن الأسبوع السابق'],
    ['اثنان', -2, 'نقص حدثين عن الأسبوع السابق'],
    ['5', 5, 'زيادة 5 أحداث عن الأسبوع السابق'],
    ['12', 12, 'زيادة 12 حدثاً عن الأسبوع السابق'],
    ['100', -100, 'نقص 100 حدث عن الأسبوع السابق'],
    ['null', null, ''],
  ])('formatDelta %s', (_name, delta, expected) => {
    expect(formatDelta(delta)).toBe(expected);
  });
});

describe('buildTopEntities', () => {
  it('top actors: الحد والترتيب والعدد', () => {
    expect(tops.actors.map((actor) => [actor.id, actor.count])).toEqual([['u1', 3], ['u2', 1]]);
  });

  it('top entity الأول وعدده', () => {
    expect(tops.entities).toHaveLength(2);
    expect(tops.entities[0]).toMatchObject({ name: 'كوكيز', count: 2, created: 1, updated: 1 });
  });
});

describe('trendToCsv', () => {
  const lines = trendToCsv(series, tops).split('\r\n');

  it('رأس', () => {
    expect(lines[0]).toMatch(/^"الأسبوع","من","إلى","الإجمالي"/);
  });

  it('سطر الأسبوع مع فرقه: لا يبدأ بإشارة فيقرؤه Excel صيغة', () => {
    expect(lines[1]).toBe(
      '"20/09 – 26/09","2026/9/20","2026/9/26","3","2","1","0","2","2","زيادة حدثين عن الأسبوع السابق"',
    );
  });

  it('اسم يبدأ كصيغة يبقى معطَّلاً', () => {
    const csv = trendToCsv([], { actors: [{ ...tops.actors[0], name: '=SUM(A1)' }], entities: [] });
    expect(csv).toContain(`"'=SUM(A1) (3)"`);
  });

  it('أسطر: الأسابيع ثم أكثر الموظفين ثم أكثر الكيانات', () => {
    // رأس + أسبوعان + فاصل + عنوان الموظفين + موظفان + فاصل + عنوان الكيانات + كيانان
    expect(lines).toHaveLength(11);
    expect(lines[5]).toContain('أحمد (3)');
    expect(lines[9]).toContain('كوكيز (2)');
  });
});
