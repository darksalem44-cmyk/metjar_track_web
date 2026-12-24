import { supabase } from '@/lib/supabase';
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

/** نمط ilike لنص يحتوي ما كُتب. الرموز الخاصة % و_ و\ تُبحث كما هي لا كأي حرف. */
export function containsPattern(text: string): string {
  return `%${text.trim().replace(/[\\%_]/g, '\\$&')}%`;
}

// ─────────────── الكتابة ───────────────

/** عمود نصي اختياري: مشذّب، والفارغ null. */
export function textColumn(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

/** عمودا الموقع. خط بلا الآخر ليس موقعاً، ولا يعرضه النموذج. */
export function positionColumns({ latitude, longitude }: { latitude?: number; longitude?: number }): Row {
  const complete = latitude !== undefined && longitude !== undefined;
  return complete ? { latitude, longitude } : { latitude: null, longitude: null };
}

/**
 * ما يختلف من أعمدة next عن المحفوظ، أو null إن لم يختلف شيء. يُبنى الاثنان بالدالة نفسها، فلا
 * يُعدّ اختلاف الصيغة وحدها (مسافات الهاتف، ثواني الوقت) تعديلاً على حقل لم يلمسه المستخدم.
 */
export function changedColumns(next: Row, saved: Row): Row | null {
  const changed = Object.entries(next).filter(
    ([name, value]) => JSON.stringify(value) !== JSON.stringify(saved[name] ?? null),
  );
  return changed.length > 0 ? Object.fromEntries(changed) : null;
}

/** حفظ سبقه تعديل آخر بعد قراءة الصف. النموذج يقرأ ويدمج من جديد مع كل حفظ، فتكفي إعادة المحاولة. */
export const CHANGED_MEANWHILE = 'تغيّرت البيانات المحفوظة قبل لحظات. احفظ مرة أخرى';

/** يكتب الأعمدة المتغيّرة إن بقي الصف كما قُرئ. صف عُدّل بعد القراءة (updated_at غير readAt) لا يُلمس ويُرمى CHANGED_MEANWHILE. */
export async function updateUnchanged(
  table: 'stores' | 'branches' | 'products',
  id: string,
  readAt: string,
  changed: Row,
  columns: string,
): Promise<Row> {
  const { data, error } = await supabase
    .from(table)
    .update({ ...changed, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('updated_at', readAt)
    .select(columns)
    .maybeSingle();
  if (error) throw translateError(error);
  if (data) return data;

  // لم يُكتب شيء: الصف تغيّر، أو لا يملك المستخدم تعديله، أو حُذف
  const latest = await supabase.from(table).select('updated_at').eq('id', id).maybeSingle();
  if (latest.error) throw translateError(latest.error);
  throw latest.data && latest.data.updated_at !== readAt ? CHANGED_MEANWHILE : translateError({ code: 'PGRST116' });
}

/** ما أُرسل بكل معرّف لم يصل تأكيد إدراجه، أو null إن اختلفت محاولاته. */
const unconfirmed = new Map<string, string | null>();

/**
 * يُدرج صفاً معرّفه من العميل، وتُعاد المحاولة به بأمان: إن وصلت محاولة سابقة وضاع ردّها
 * فالمعرّف موجود، ويُقرأ الصف بدل إنشاء ثانٍ.
 * outdated: الصف المحفوظ قد يكون أقدم مما أُرسل الآن (تغيّر النموذج بين المحاولتين).
 */
export async function insertOnce(
  table: 'stores' | 'branches' | 'products',
  row: Row & { id: string },
  columns: string,
): Promise<{ saved: Row; outdated: boolean }> {
  const sent = JSON.stringify(row);
  const previous = unconfirmed.get(row.id);
  unconfirmed.set(row.id, previous === undefined || previous === sent ? sent : null);

  const { data, error } = await supabase.from(table).insert(row).select(columns).single();
  if (!error) {
    unconfirmed.delete(row.id);
    return { saved: data, outdated: false };
  }
  if (error.code === '23505') {
    const earlier = await supabase.from(table).select(columns).eq('id', row.id).maybeSingle();
    if (earlier.error) throw translateError(earlier.error);
    if (earlier.data) return { saved: earlier.data, outdated: previous !== sent };
  }
  throw translateError(error);
}
