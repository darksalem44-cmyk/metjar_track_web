import { describe, expect, it } from 'vitest';
import type { StoreProductStats } from '@/lib/data/storeProductStats';
import { arrangeStats, buildStatsCsv, percentOf, productsText, sumStats, type StatsColumn } from '../storeStats';

const store = (storeId: string, storeName: string, total: number, unpriced: number, ready: number): StoreProductStats => ({
  storeId, storeName, total, unpriced, priced: total - unpriced, ready,
});
const rows = [
  store('a', 'أحذية الشام', 10, 4, 5),
  store('b', 'بيت الستائر', 20, 0, 2),
  store('c', 'تحف دمشق', 0, 0, 0),
  store('d', 'أزياء ليلى', 10, 4, 5),
];
const ids = (key: StatsColumn, ascending = false) => arrangeStats(rows, { sort: { key, ascending } }).map((r) => r.storeId);

describe('arrangeStats', () => {
  it('ترتّب بأي عمود، والتساوي يُفصل بالاسم في الاتجاهين', () => {
    expect(ids('total')).toEqual(['b', 'a', 'd', 'c']);
    expect(ids('total', true)).toEqual(['c', 'a', 'd', 'b']);
    expect(ids('storeName', true)).toEqual(['a', 'd', 'b', 'c']);
    expect(ids('unpriced')).toEqual(['a', 'd', 'b', 'c']);
  });

  it('متجر بلا منتجات لا نسبة له، فيأتي بعد الجميع', () => {
    expect(ids('pricedRatio')).toEqual(['b', 'a', 'd', 'c']);
    expect(ids('readyRatio')).toEqual(['a', 'd', 'b', 'c']);
  });

  it('البحث لا يفرّق بين صور الألف، ويجتمع مع فلتر الفترة', () => {
    const sort = { key: 'total', ascending: false } as const;
    expect(arrangeStats(rows, { search: 'احذيه', sort }).map((r) => r.storeId)).toEqual(['a']);
    expect(arrangeStats(rows, { storeIds: new Set(['b', 'c']), sort }).map((r) => r.storeId)).toEqual(['b', 'c']);
    expect(arrangeStats(rows, { search: 'أزياء', storeIds: new Set(['b']), sort })).toEqual([]);
    expect(rows.map((r) => r.storeId)).toEqual(['a', 'b', 'c', 'd']);
  });
});

it('productsText: المعدود بعد المئة بحسب آخر خانتين', () => {
  expect([2, 3, 11, 100, 103, 110, 111, 1200].map(productsText)).toEqual([
    'منتجان', '3 منتجات', '11 منتجاً', '100 منتج', '103 منتجات', '110 منتجات', '111 منتجاً', '1,200 منتج',
  ]);
});

it('sumStats تجمع كل الأرقام', () => {
  expect(sumStats(rows)).toEqual({ total: 40, unpriced: 8, priced: 32, ready: 12 });
  expect(sumStats([])).toEqual({ total: 0, unpriced: 0, priced: 0, ready: 0 });
});

it('ملف CSV: كل الأعمدة وصف المجموع، والنسبة فارغة لمتجر بلا منتجات', () => {
  const csv = buildStatsCsv([store('a', 'أحذية "الشام"، فرع', 3, 1, 1), store('b', 'تحف, دمشق', 0, 0, 0)]);
  expect(csv).toBe(
    '\ufeff"اسم المتجر","إجمالي المنتجات","غير مسعّرة","مسعّرة","نسبة التسعير","جاهز لترندسي","نسبة الجاهزية"\r\n' +
      '"أحذية ""الشام""، فرع","3","1","2","66%","1","33%"\r\n' +
      '"تحف, دمشق","0","0","0","","0",""\r\n' +
      '"المجموع","3","1","2","66%","1","33%"\r\n',
  );
});

it('اسم متجر يبدأ كصيغة لا ينفّذه Excel', () => {
  const names = ['=HYPERLINK("http://x","اضغط")', '+963 سنتر', '-1', '@النور'];
  const lines = buildStatsCsv(names.map((name) => store(name, name, 1, 0, 0))).split('\r\n').slice(1, 5);
  expect(lines.map((line) => line.slice(0, 3))).toEqual([`"'=`, `"'+`, `"'-`, `"'@`]);
});

it('النسبة تُقرَّب للأسفل: 100% فقط حين لا يبقى شيء', () => {
  expect(percentOf(299, 300)).toBe(99);
  expect(percentOf(300, 300)).toBe(100);
  expect(percentOf(29, 100)).toBe(29);
  expect(percentOf(0, 0)).toBeNull();
  expect(buildStatsCsv([store('a', 'أ', 300, 1, 299)])).toContain('"99%","299","99%"');
});
