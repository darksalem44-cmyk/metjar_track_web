import { afterEach, expect, it, vi } from 'vitest';
import { ProfileProvider } from '@/components/ProfileContext';
import { fetchProductById, mapProduct } from '@/lib/data/products';
import { emptyLabels } from '@/lib/trendsy/reference';
import type { AttributeValue, Profile } from '@/lib/types';
import ProductForm from '../ProductForm';
import { mount } from './dom';

const drawn: string[] = [];
vi.mock('@/components/trendsy/AttributeFields', () => ({
  AttributeFields: ({ level, values }: { level: string; values: AttributeValue[] }) => {
    if (level === 'variant') drawn.push(values[0].text!);
    return null;
  },
}));
vi.mock('@/components/RouterContext', () => ({ useRouter: () => ({}) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/toast', () => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));
vi.mock('@/lib/data/branches', () => ({ fetchBranchesByStore: async () => [] }));
vi.mock('@/lib/data/stores', () => ({ fetchStoreById: async () => ({ trendsyCategoryIds: [] }) }));
vi.mock('@/lib/data/products', async (original) => ({
  ...(await original<typeof import('@/lib/data/products')>()),
  fetchProductById: vi.fn(),
}));
const reference = { index: null, labels: emptyLabels, error: null, retry() {} };
vi.mock('@/lib/useTrendsyReference', () => ({ useTrendsyReference: () => reference }));

const profile: Profile = { id: 'u1', fullName: '', role: 'employee', canEdit: true, canDelete: false, isActive: true };
let shown: Awaited<ReturnType<typeof mount>>;
afterEach(async () => {
  await shown.unmount();
  vi.unstubAllGlobals();
});

it('الكتابة في صنف لا تعيد رسم بطاقات غيره، حتى وفيها أخطاء حفظ مرفوض', async () => {
  const options = ['أحمر', 'أزرق', 'أخضر'].map((name) => ({ key: name, name, price: 5, compare_at: 4, values: [{ code: 'c', text: name }] }));
  vi.mocked(fetchProductById).mockResolvedValue(mapProduct({ id: 'p1', store_id: 's1', name: 'قميص', options }));
  shown = await mount(<ProfileProvider profile={profile}><ProductForm storeId="s1" productId="p1" /></ProfileProvider>);

  const typePrice = async (at: number, price: string) => {
    drawn.length = 0;
    await shown.page.fields('السعر')[at].type(price);
    return drawn;
  };
  expect(await typePrice(1, '7')).toEqual(['أزرق']);

  await shown.page.button('حفظ المنتج').fire('onClick');
  expect(shown.page.textContent.match(/السعر قبل الخصم يجب أن يكون أعلى من السعر/g)).toHaveLength(3);
  expect(await typePrice(1, '3')).toEqual(['أزرق']);

  drawn.length = 0;
  await shown.page.fields('اسم المنتج')[0].type('قميص قطن');
  expect(drawn).toEqual([]);
});
