import { translateError } from '@/lib/constants';

/**
 * صف خام من Supabase. أنواع قاعدة البيانات المولَّدة غير متاحة لأن المخطط ليس في
 * المستودع (A12)، وهذا الحدّ الوحيد الذي يُعفى فيه الفحص من أي.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export interface PageParams {
  page: number;
  pageSize: number;
}

export interface PageResult<T> {
  items: T[];
  hasMore: boolean;
}

/** يقسّم النتائج الزائدة إلى صفحة ويحدد هل توجد صفحات أخرى. */
export function resolvePage<T>(items: T[], page: number, pageSize: number): PageResult<T> {
  const hasMore = items.length > pageSize;
  return { items: items.slice(0, pageSize), hasMore };
}

export const PAGE_SIZE = 20;

/** مدة صلاحية عدّادات الإجمالي قبل إعادة حسابها. */
export const COUNT_TTL_MS = 60 * 1000;

/** حجم دفعة الجلب — يطابق الحد الأقصى الافتراضي لصفوف PostgREST في الطلب الواحد. */
const BATCH_SIZE = 1000;

/** يجلب كل الصفوف على دفعات متتالية حتى تنفد النتائج. الاستعلام يجب أن يكون مرتّباً ترتيباً ثابتاً. */
export async function fetchAllRows(
  build: (from: number, to: number) => PromiseLike<{ data: Row[] | null; error: unknown }>,
): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += BATCH_SIZE) {
    const { data, error } = await build(from, from + BATCH_SIZE - 1);
    if (error) throw translateError(error);
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < BATCH_SIZE) return rows;
  }
}
