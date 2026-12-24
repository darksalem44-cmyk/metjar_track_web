import { beforeEach, describe, expect, it, vi } from 'vitest';
import { countAllStores, createStore, fetchStoreById, updateStore } from '@/lib/data/stores';
import type { Store } from '@/lib/types';
import { ONE_STORE_ONLY, saveNewStore } from '../saveStore';
import { storeDraft } from '../storeDraft';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/data/stores', () => ({
  countAllStores: vi.fn(), createStore: vi.fn(), fetchStoreById: vi.fn(), updateStore: vi.fn(),
}));

const store = { id: 'new' } as Store;
const draft = { ...storeDraft(), name: ' محل ' };
const save = (role: 'merchant' | 'employee', retry = false) =>
  saveNewStore(draft, { id: 'new', profile: { id: 'u', role }, position: { latitude: 33, longitude: 36 }, retry });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(createStore).mockResolvedValue(store);
});

it('المتجر الجديد بمعرّف النموذج وموقع الموظف', async () => {
  expect(await save('employee')).toBe(store);
  expect(createStore).toHaveBeenCalledWith(expect.objectContaining({ name: 'محل', userLatitude: 33, userLongitude: 36 }), 'u', 'new');
  expect(countAllStores).not.toHaveBeenCalled();
});

describe('متجر واحد للتاجر', () => {
  it('من يملك متجراً لا يُنشأ له ثانٍ، ولا حين يفشل العدّ', async () => {
    vi.mocked(countAllStores).mockResolvedValueOnce(1).mockRejectedValueOnce('تعذّر الاتصال بالخادم').mockResolvedValueOnce(0);
    await expect(save('merchant')).rejects.toBe(ONE_STORE_ONLY);
    await expect(save('merchant')).rejects.toBe('تعذّر الاتصال بالخادم');
    expect(createStore).not.toHaveBeenCalled();
    expect(await save('merchant')).toBe(store);
  });

  it('الإعادة بعد ردّ ضائع تجد متجر النموذج نفسه بدل رفضه', async () => {
    const saved = { ...store, name: 'محل' };
    vi.mocked(countAllStores).mockResolvedValue(1);
    vi.mocked(fetchStoreById).mockResolvedValueOnce(saved).mockResolvedValueOnce(null);
    vi.mocked(updateStore).mockResolvedValue(saved);
    expect(await save('merchant', true)).toBe(saved);
    expect(updateStore).toHaveBeenCalledWith('new', expect.objectContaining({ name: 'محل' }), saved);
    expect(createStore).not.toHaveBeenCalled();
    // المحاولة السابقة لم تصل: القاعدة نفسها تبقى
    await expect(save('merchant', true)).rejects.toBe(ONE_STORE_ONLY);
  });
});
