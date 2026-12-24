import { saveEdit } from '@/components/forms/saveEdit';
import type { LatLngValue } from '@/components/ui/LocationMap';
import { cacheBump } from '@/lib/cache';
import { countAllStores, createStore, fetchStoreById, updateStore } from '@/lib/data/stores';
import type { Profile, Store } from '@/lib/types';
import { storeDraft, storeInput, type StoreDraft } from './storeDraft';

export const ONE_STORE_ONLY = 'تملك متجراً واحداً فقط. يمكنك إضافة الفروع والمنتجات من صفحة متجرك.';

/** ينشئ متجر النموذج مرة واحدة مهما أُعيد الحفظ، ولا ينشئ متجراً ثانياً لتاجر. */
export async function saveNewStore(
  draft: StoreDraft,
  {
    id,
    profile,
    position,
    retry,
  }: {
    /** واحد لكل محاولات النموذج. */
    id: string;
    profile: Pick<Profile, 'id' | 'role'>;
    /** موقع الموظف لحظة الإضافة. */
    position?: LatLngValue;
    /** سبقتها محاولة لم يُعرف هل وصلت. */
    retry: boolean;
  },
): Promise<Store> {
  const input = storeInput(draft);
  // متجر وصلت محاولته وضاع ردّها يُبحث عنه أولاً: قيد «متجر واحد للتاجر» كان سيرفضه لصاحبه
  const earlier = retry ? await fetchStoreById(id) : null;
  if (earlier) {
    cacheBump('stores');
    return updateStore(id, input, earlier);
  }
  // عدد غير معروف (فشل العدّ) يرمي رسالته ولا يسمح بمتجر ثانٍ
  if (profile.role === 'merchant' && (await countAllStores({ createdBy: profile.id })) > 0) throw ONE_STORE_ONLY;
  return createStore({ ...input, userLatitude: position?.latitude, userLongitude: position?.longitude }, profile.id, id);
}

export function saveStoreEdit(draft: StoreDraft, original: Store): Promise<void> {
  return saveEdit(storeInput(draft, original), original, {
    inputOf: (store) => storeInput(storeDraft(store), store),
    fetchById: fetchStoreById,
    update: updateStore,
    goneText: 'المتجر محذوف أو لم يعد متاحاً لك',
  });
}
