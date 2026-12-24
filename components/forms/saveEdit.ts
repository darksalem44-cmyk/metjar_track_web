import type { CustomFields } from '@/lib/types';
import { CHANGED_MEANWHILE } from '@/lib/data/base';
import { deleteImageObjects, removedImages } from '@/lib/supabase';
import { entityImages } from './entityDraft';

type EditInput = Parameters<typeof entityImages>[0] & { latitude?: number; longitude?: number; customFields: CustomFields };

/** القيمة نفسها كما هي في كل نسخة من السجل. */
export interface Versions<T> {
  mine: T;
  /** حين فُتح النموذج. */
  base: T;
  /** المحفوظ الآن. */
  theirs: T;
  /** ما أرسله هذا النموذج ولم يصل ردّه: قد يكون هو المحفوظ الآن. */
  sent: T[];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** جزء من كل نسخة. */
export const part = <T, V>({ mine, base, theirs, sent }: Versions<T>, read: (version: T) => V): Versions<V> => ({
  mine: read(mine),
  base: read(base),
  theirs: read(theirs),
  sent: sent.map(read),
});

/** هل تُكتب قيمة المستخدم؟ إن غيّرها، أو كان المحفوظ الآن ما أرسله هو ثم رجع عنه. */
export const isMine = <T>({ mine, base, theirs, sent }: Versions<T>) =>
  !same(mine, base) || sent.some((version) => same(version, theirs));

/** حقلاً حقلاً: ما غيّره المستخدم كما كتبه، والباقي كما في theirs. */
export function keepTheirs<T extends object>(versions: Versions<T>): T {
  const keys = new Set([...Object.keys(versions.theirs), ...Object.keys(versions.mine)]) as Set<keyof T>;
  const kept = [...keys].map((key) => {
    const field = part(versions, (version) => version[key]);
    return [key, isMine(field) ? field.mine : field.theirs] as const;
  });
  return Object.fromEntries(kept.filter(([, value]) => value !== undefined)) as T;
}

/** الصور مجموعة: ما أضافه كل طرف يُضاف، وما حذفه أيٌّ منهما يُحذف. */
function mergeImages({ mine, base, theirs, sent }: Versions<string[]>): string[] {
  // صورة وصلت مع حفظ ضاع ردّه ليست صورة زميل
  const arrived = sent.flat().filter((path) => theirs.includes(path));
  const known = sent.find((paths) => same(paths, theirs)) ?? [...new Set([...base, ...arrived])];
  if (same(mine, known)) return theirs;
  const isNew = (path: string) => !known.includes(path);
  return [
    ...mine.filter((path) => isNew(path) || theirs.includes(path)),
    ...theirs.filter((path) => isNew(path) && !mine.includes(path)),
  ];
}

/** القاعدة نفسها في الموبايل (row_merge.dart). */
export function mergeEdit<I extends EditInput>(versions: Versions<I>): I {
  // نصف موقع من كل طرف مكان لم يختره أحد
  const point = part(versions, ({ latitude, longitude }) => ({ latitude, longitude }));
  return {
    ...keepTheirs(versions),
    ...(isMine(point) ? point.mine : point.theirs),
    coverImageUrls: mergeImages(part(versions, (version) => version.coverImageUrls)),
    customFields: keepTheirs(part(versions, (version) => version.customFields)),
  };
}

/** لكل نموذج مفتوح (بالسجل الذي فُتح به): ما أرسله ولم يصل ردّه. */
const unanswered = new WeakMap<object, unknown[]>();
/** زميل يحفظ بين القراءة والكتابة: يُعاد الدمج مع ما حفظه، هذا العدد من المرات. */
const ATTEMPTS = 3;

/**
 * يحفظ تعديل سجل. الحقل الذي لم يلمسه المستخدم يأخذ قيمته المحفوظة الآن لا قيمته حين
 * فُتح النموذج، فلا يُلغي الحفظ ما عدّله زميل في هذه الأثناء.
 */
export async function saveEdit<R extends { id: string }, I extends EditInput>(
  mine: I,
  original: R,
  {
    inputOf,
    merge,
    fetchById,
    update,
    goneText,
  }: {
    /** السجل بصيغة ما يرسله النموذج. */
    inputOf: (row: R) => I;
    /** حقول لها دمج خاص بهذا السجل. */
    merge?: (versions: Versions<I>) => Partial<I>;
    fetchById: (id: string) => Promise<R | null>;
    update: (id: string, input: I, current: R) => Promise<unknown>;
    /** رسالة سجل حُذف بعد فتح النموذج. */
    goneText: string;
  },
): Promise<void> {
  const base = inputOf(original);
  const sent = (unanswered.get(original) ?? []) as I[];
  if (same(mine, base) && sent.length === 0) return;

  const write = async () => {
    const current = await fetchById(original.id);
    if (!current) throw goneText;
    const theirs = inputOf(current);
    const versions = { mine, base, theirs, sent };
    const input: I = { ...mergeEdit(versions), ...merge?.(versions) };
    // قد يصل الحفظ ويضيع ردّه، فقيمة أعادها المستخدم بعده إلى ما كانت عليه تغيير يُكتب
    unanswered.set(original, [...sent, mine]);
    await update(original.id, input, current);
    return { input, theirs };
  };

  for (let attempt = 1; ; attempt++) {
    try {
      const { input, theirs } = await write();
      unanswered.delete(original);
      const replaced = removedImages([...entityImages(base), ...entityImages(theirs)], entityImages(input));
      // فشل حذف الصور القديمة لا يُفشل التعديل المحفوظ
      await deleteImageObjects([...new Set(replaced)]).catch(() => {});
      return;
    } catch (e) {
      if (e !== CHANGED_MEANWHILE) throw e;
      // رُفض قبل أن يُكتب شيء، فليس حفظاً ضاع ردّه
      unanswered.set(original, sent);
      if (attempt === ATTEMPTS) throw e;
    }
  }
}
