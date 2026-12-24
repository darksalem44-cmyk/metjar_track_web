'use client';

import { useCallback, useState } from 'react';
import { useLoad } from '@/components/accounts/useLoad';
import { useProfile } from '@/components/ProfileContext';
import { useUnsavedChanges } from '@/components/forms/unsavedChanges';
import { useUploads } from '@/components/ui/images';
import { fetchBranchesByStore } from '@/lib/data/branches';
import { createProduct, isProductCreated } from '@/lib/data/products';
import { fetchStoreById } from '@/lib/data/stores';
import { toastError, toastSuccess } from '@/lib/toast';
import {
  copyOptionDraft,
  draftToInput,
  newProductDraft,
  productToDraft,
  validateDraft,
  type OptionDraft,
  type ProductDraft,
  type ProductDraftErrors,
} from '@/lib/trendsy/draft';
import type { Branch, Product, Store } from '@/lib/types';
import { useTrendsyReference } from '@/lib/useTrendsyReference';
import { saveProductEdit } from './saveProduct';

/** قيمة ProductDraft.branchId قبل أن يختار المستخدم مكان المنتج ('' = اختار المتجر الرئيسي). */
export const PLACE_UNSET = '?';

export const STORE_GONE = 'المتجر محذوف أو لم يعد متاحاً';

export interface ProductFormErrors extends ProductDraftErrors {
  place: string | null;
}

/** ما يلزم النموذج من المتجر: فروعه وتصنيفاته الرئيسية في ترندسي. */
interface StoreContext {
  store: Pick<Store, 'trendsyCategoryIds'> | null;
  branches: Pick<Branch, 'id' | 'name' | 'isActive'>[];
}

/**
 * لماذا لا يمكن الحفظ بلا اختيار مكان، أو null. متجر له فروع يحتاج اختياراً صريحاً،
 * ومتجر لم تصل فروعه بعد لا يُفترض أنه بلا فروع: يُحفظ المنتج عندها في المكان الخطأ.
 */
export function placeError(
  branchId: string,
  { data, error }: { data: Pick<StoreContext, 'branches'> | null; error: string | null },
): string | null {
  if (branchId !== PLACE_UNSET) return null;
  if (data) return data.branches.length > 0 ? 'يرجى اختيار مكان المنتج' : null;
  return error ? 'خطأ في تحميل الفروع' : 'جارٍ تحميل الفروع...';
}

/**
 * مسودة منتج ومعرّف صفه. المنتج الجديد يحمل معرّفه من أول محاولة حفظ إلى آخرها، ولو انتقلت
 * مسودته من الإضافة السريعة إلى النموذج الكامل: إعادة المحاولة بعد ردّ ضائع لا تنشئ منتجاً ثانياً.
 */
type IdentifiedDraft = ProductDraft & { id: string };

/** ما كتبه المستخدم، بلا المعرّفات المولّدة لكل مسودة. */
const content = (draft: ProductDraft) =>
  JSON.stringify(draft, (name, value) => (name === 'id' || name === 'key' ? undefined : value));

interface ProductDraftOptions {
  storeId: string;
  /** فرع المنتج الجديد حين تبدأ الإضافة من شاشته. */
  branchId?: string;
  /** المنتج المحفوظ عند التعديل. */
  product?: Product;
  /** ما كُتب في الإضافة السريعة. */
  initial?: ProductDraft;
  /** false: النموذج مغلق ولا حاجة لبيانات المتجر بعد. */
  active?: boolean;
}

/** حالة نموذج المنتج وحفظه، للنموذج الكامل والإضافة السريعة معاً. */
export function useProductDraft({ storeId, branchId, product, initial, active = true }: ProductDraftOptions) {
  const profile = useProfile();
  const { index } = useTrendsyReference();
  /** saved: ما لا يضيع بالمغادرة، المنتج المحفوظ أو نموذج فارغ. */
  const start = (): { saved: IdentifiedDraft; draft: IdentifiedDraft } => {
    if (product) {
      const saved = { ...productToDraft(product), id: product.id };
      return { saved, draft: saved };
    }
    const blank = { id: crypto.randomUUID(), ...newProductDraft({ branchId: branchId ?? PLACE_UNSET }) };
    // مسودة أعادها سجل المتصفح بعد حفظ منتجها: ما يُكتب الآن منتج آخر
    const used = !!initial && 'id' in initial && isProductCreated(String(initial.id));
    return { saved: blank, draft: used ? blank : { ...blank, ...initial } };
  };
  const [opened, setOpened] = useState(start);
  const [typed, setDraft] = useState(opened.draft);
  const markSaved = useUnsavedChanges(active && typed !== opened.saved && content(typed) !== content(opened.saved));
  const [saving, setSaving] = useState(false);
  /** محاولات حفظ أوقفتها أخطاء. بعد الأولى تُفحص الحقول مع كل تغيير فيختفي الخطأ فور إصلاحه. */
  const [rejectedSaves, setRejectedSaves] = useState(0);
  // صور الإضافة السريعة رُفعت لهذه المسودة ولم تُحفظ بعد
  const { uploading, onUploadingChange, deleteUnused } = useUploads(product ? [] : opened.draft.imageUrls);

  const context = useLoad<StoreContext>(
    `${storeId}|${active}`,
    async (apply) => {
      if (!active) return;
      const [store, branches] = await Promise.all([fetchStoreById(storeId), fetchBranchesByStore(storeId)]);
      apply({ store, branches });
    },
    'خطأ في تحميل الفروع',
  );

  // فرع معطّل أو محذوف ترفضه القاعدة لمنتج جديد، فتبدأ الإضافة من شاشته بلا مكان مختار
  const branches = context.data?.branches;
  const refused = !product && !!branches && !!typed.branchId && !branches.some((b) => b.id === typed.branchId && b.isActive);
  const draft = refused ? { ...typed, branchId: PLACE_UNSET } : typed;

  const category = index?.category(draft.trendsyCategoryId);
  const categories = { category, previousCategoryId: product?.trendsyCategoryId };

  const findErrors = (): ProductFormErrors | null => {
    const place = placeError(draft.branchId, context);
    const fields = validateDraft(draft, categories);
    return place || fields ? { attributes: {}, options: {}, ...fields, place } : null;
  };

  const change = (patch: Partial<ProductDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const setOptions = useCallback(
    (update: (options: OptionDraft[]) => OptionDraft[]) => setDraft((d) => ({ ...d, options: update(d.options) })),
    [],
  );
  // ثابتتان: بطاقة الصنف لا تُرسم إلا حين يتغيّر صنفها (OptionCard)
  const changeOption = useCallback(
    (key: string, patch: Partial<OptionDraft>) =>
      setOptions((options) => options.map((o) => (o.key === key ? { ...o, ...patch } : o))),
    [setOptions],
  );
  const removeOption = useCallback(
    (key: string) => setOptions((options) => options.filter((o) => o.key !== key)),
    [setOptions],
  );

  /** يعيد معرّف المنتج المحفوظ، أو null إن بقي النموذج مفتوحاً (أخطاء في الحقول أو فشل الحفظ). */
  const save = async (): Promise<string | null> => {
    if (findErrors()) {
      setRejectedSaves((n) => n + 1);
      toastError('يرجى مراجعة الحقول المحددة');
      return null;
    }
    setSaving(true);
    try {
      const input = draftToInput(
        { ...draft, branchId: draft.branchId === PLACE_UNSET ? '' : draft.branchId },
        { storeId, ...categories },
      );
      if (product) await saveProductEdit(input, product, index);
      else {
        // منتج متجر حُذف والنموذج مفتوح لا يظهر في أي قائمة
        if (!(await fetchStoreById(storeId))) throw STORE_GONE;
        await createProduct(input, profile.id, draft.id);
      }
      deleteUnused(draft.imageUrls);
      markSaved();
      toastSuccess(product ? 'تم حفظ المنتج بنجاح' : 'تم إنشاء المنتج بنجاح');
      return draft.id;
    } catch (e) {
      toastError(typeof e === 'string' ? e : 'خطأ في حفظ المنتج. حاول مرة أخرى');
      return null;
    } finally {
      setSaving(false);
    }
  };

  return {
    draft,
    /** مكان يبقى بين الخيارات ولو لم يعد من فروع المتجر العاملة: مكان المنتج المحفوظ، أو ما لم تصل الفروع لفحصه. */
    startPlace: product || !branches ? opened.draft.branchId : PLACE_UNSET,
    /** المتجر محذوف: لا يُعرض النموذج. */
    storeGone: context.data?.store === null,
    category,
    context,
    errors: rejectedSaves > 0 ? findErrors() : null,
    rejectedSaves,
    saving,
    uploading,
    onUploadingChange,
    imageFolder: `products/${profile.id}/`,
    change,
    changeOption,
    addOption: () => setOptions((options) => [...options, copyOptionDraft(options[options.length - 1])]),
    removeOption,
    save,
    /** المسودة انتقلت إلى نموذج آخر. */
    handOver: markSaved,
    reset: () => {
      const next = start();
      setOpened(next);
      setDraft(next.draft);
      setRejectedSaves(0);
    },
  };
}

export type ProductFormState = ReturnType<typeof useProductDraft>;
