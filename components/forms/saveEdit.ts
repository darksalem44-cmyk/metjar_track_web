import type { CustomFields } from '@/lib/types';
import { deleteImageObjects, removedImages } from '@/lib/supabase';
import { entityImages } from './entityDraft';

type Entity = Parameters<typeof entityImages>[0];
type EditInput = Entity & { latitude?: number; longitude?: number; customFields: CustomFields };

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** ما غيّره المستخدم منذ base كما كتبه، والباقي كما في theirs. */
function keepTheirs<T extends object>(mine: T, base: T, theirs: T): T {
  const [m, b, t] = [mine, base, theirs] as Record<string, unknown>[];
  const keys = new Set([...Object.keys(t), ...Object.keys(m)]);
  const kept = [...keys].map((key) => [key, same(m[key], b[key]) ? t[key] : m[key]] as const);
  return Object.fromEntries(kept.filter(([, value]) => value !== undefined)) as T;
}

/** الصور مجموعة: ما أضافه كل طرف يُضاف، وما حذفه أيٌّ منهما يُحذف. */
function mergeImages(mine: string[], base: string[], theirs: string[]): string[] {
  if (same(mine, base)) return theirs;
  const isNew = (path: string) => !base.includes(path);
  return [
    ...mine.filter((path) => isNew(path) || theirs.includes(path)),
    ...theirs.filter((path) => isNew(path) && !mine.includes(path)),
  ];
}

/** القاعدة نفسها في الموبايل (row_merge.dart). */
export function mergeEdit<I extends EditInput>(mine: I, base: I, theirs: I): I {
  const point = ({ latitude, longitude }: I) => ({ latitude, longitude });
  return {
    ...keepTheirs(mine, base, theirs),
    // نصف موقع من كل طرف مكان لم يختره أحد
    ...point(same(point(mine), point(base)) ? theirs : mine),
    coverImageUrls: mergeImages(mine.coverImageUrls, base.coverImageUrls, theirs.coverImageUrls),
    customFields: keepTheirs(mine.customFields, base.customFields, theirs.customFields),
  };
}

/**
 * يحفظ تعديل متجر أو فرع. الحقل الذي لم يلمسه المستخدم يأخذ قيمته المحفوظة الآن لا قيمته حين
 * فُتح النموذج، فلا يُلغي الحفظ ما عدّله زميل في هذه الأثناء.
 */
export async function saveEdit<R extends Entity & { id: string }, I extends EditInput>(
  mine: I,
  original: R,
  {
    inputOf,
    fetchById,
    update,
    goneText,
  }: {
    /** السجل بصيغة ما يرسله النموذج. */
    inputOf: (row: R) => I;
    fetchById: (id: string) => Promise<R | null>;
    update: (id: string, input: I, current: R) => Promise<unknown>;
    /** رسالة سجل حُذف بعد فتح النموذج. */
    goneText: string;
  },
): Promise<void> {
  const base = inputOf(original);
  if (same(mine, base)) return;
  const current = await fetchById(original.id);
  if (!current) throw goneText;
  const input = mergeEdit(mine, base, inputOf(current));
  await update(original.id, input, current);
  const replaced = removedImages([...entityImages(original), ...entityImages(current)], entityImages(input));
  // فشل حذف الصور القديمة لا يُفشل التعديل المحفوظ
  await deleteImageObjects([...new Set(replaced)]).catch(() => {});
}
