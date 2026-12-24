import type { StoreProductStats } from '@/lib/data/storeProductStats';
import { csvRow } from '@/lib/export';
import { countText } from '@/lib/utils';
import { matchesSearch } from './reference';

/** «منتج واحد»، «3 منتجات»، «11 منتجاً»، «100 منتج». */
export const productsText = (n: number) => countText(n, 'منتج واحد', 'منتجان', 'منتجات', 'منتجاً', 'منتج');

/** أرقام «إحصائية المنتجات»: لمتجر واحد، أو مجموع متاجر. */
export type StatsCounts = Pick<StoreProductStats, 'total' | 'unpriced' | 'priced' | 'ready'>;

/** أعمدة الجدول وملف CSV، وكلها قابلة للترتيب. */
export const statsColumns = [
  { key: 'storeName', label: 'اسم المتجر' },
  { key: 'total', label: 'إجمالي المنتجات' },
  { key: 'unpriced', label: 'غير مسعّرة' },
  { key: 'priced', label: 'مسعّرة' },
  { key: 'pricedRatio', label: 'نسبة التسعير' },
  { key: 'ready', label: 'جاهز لترندسي' },
  { key: 'readyRatio', label: 'نسبة الجاهزية' },
] as const;

export type StatsColumn = (typeof statsColumns)[number]['key'];

export interface StatsSort {
  key: StatsColumn;
  ascending: boolean;
}

/** نسبة من المنتجات (0..1)، أو null لمتجر بلا منتجات. */
export function ratioOf(part: number, total: number): number | null {
  return total > 0 ? part / total : null;
}

/** النسبة المئوية كما تُعرض، أو null لمتجر بلا منتجات. تُقرَّب للأسفل: 100% تعني أن كل المنتجات كذلك. */
export function percentOf(part: number, total: number): number | null {
  return total > 0 ? Math.floor((part * 100) / total) : null;
}

function valueOf(row: StoreProductStats, key: Exclude<StatsColumn, 'storeName'>): number {
  if (key === 'pricedRatio') return ratioOf(row.priced, row.total) ?? -1;
  if (key === 'readyRatio') return ratioOf(row.ready, row.total) ?? -1;
  return row[key];
}

/** الصفوف المطابقة للبحث وللمتاجر المسموحة، مرتّبة؛ التساوي يُفصل بالاسم. */
export function arrangeStats(
  rows: StoreProductStats[],
  { search = '', storeIds, sort }: { search?: string; storeIds?: Set<string> | null; sort: StatsSort },
): StoreProductStats[] {
  const { key, ascending } = sort;
  const byName = (a: StoreProductStats, b: StoreProductStats) => a.storeName.localeCompare(b.storeName, 'ar');
  return rows
    .filter((r) => (!storeIds || storeIds.has(r.storeId)) && matchesSearch(search, r.storeName))
    .sort((a, b) => {
      const order = key === 'storeName' ? byName(a, b) : valueOf(a, key) - valueOf(b, key);
      return order === 0 ? byName(a, b) : ascending ? order : -order;
    });
}

export function sumStats(rows: StatsCounts[]): StatsCounts {
  return rows.reduce<StatsCounts>(
    (sum, r) => ({
      total: sum.total + r.total,
      unpriced: sum.unpriced + r.unpriced,
      priced: sum.priced + r.priced,
      ready: sum.ready + r.ready,
    }),
    { total: 0, unpriced: 0, priced: 0, ready: 0 },
  );
}

/** ملف الإحصائية كما تُعرض، مع صف المجموع في آخره. */
export function buildStatsCsv(rows: StoreProductStats[]): string {
  const percent = (part: number, total: number) => (total > 0 ? `${percentOf(part, total)}%` : '');
  const cells = (name: string, r: StatsCounts) => [
    name, r.total, r.unpriced, r.priced, percent(r.priced, r.total), r.ready, percent(r.ready, r.total),
  ];
  const lines = [
    statsColumns.map((c) => c.label),
    ...rows.map((r) => cells(r.storeName, r)),
    cells('المجموع', sumStats(rows)),
  ];
  return `\ufeff${lines.map(csvRow).join('\r\n')}\r\n`;
}
