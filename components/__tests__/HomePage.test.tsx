import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mount } from '@/components/products/__tests__/dom';
import { fetchStores } from '@/lib/data/stores';
import type { Profile, Store } from '@/lib/types';
import HomePage from '../HomePage';

const router = { push: vi.fn() };
vi.mock('@/components/RouterContext', () => ({ useRouter: () => router }));
vi.mock('@/lib/supabase', () => import('../../lib/__tests__/helpers/supabase'));
vi.mock('@/lib/data/stores', () => ({ fetchStores: vi.fn() }));
let stores = 1;
let failure: string | null = null;
const reload = vi.fn();
vi.mock('@/components/profile/useStoreTotals', () => ({
  useStoreTotals: () => ({ data: failure ? null : { stores, products: 0, ownStoreId: 's1' }, error: failure, reload }),
}));

const merchant: Profile = { id: 'u', fullName: 'سامر', role: 'merchant', canEdit: true, canDelete: false, isActive: true };
let shown: Awaited<ReturnType<typeof mount>>;
const branchCard = () => shown.page.all((n) => n.nodeName === 'BUTTON' && n.textContent.startsWith('إضافة فرع'));

beforeEach(() => {
  stores = 1;
  failure = null;
});
afterEach(async () => {
  await shown.unmount();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it('«إضافة فرع» لمن يملك التعديل، ومتجره الوحيد يُفتح مباشرة', async () => {
  shown = await mount(<HomePage profile={{ ...merchant, canEdit: false }} />);
  expect(branchCard()).toHaveLength(0);
  await shown.unmount();

  shown = await mount(<HomePage profile={merchant} />);
  await branchCard()[0].fire('onClick');
  expect(router.push).toHaveBeenCalledWith({ name: 'branches', storeId: 's1' });
});

it('فشل العدد: السبب وإعادة المحاولة، فبلا العدد لا يجد التاجر زر إضافة متجره', async () => {
  failure = 'تعذّر تحميل الأعداد';
  shown = await mount(<HomePage profile={merchant} />);
  await shown.page.button('تعذّر تحميل الأعداد، أعد المحاولة').fire('onClick');
  expect(reload).toHaveBeenCalledOnce();
});

it('تاجر بأكثر من متجر يُسأل عن المتجر أولاً', async () => {
  stores = 2;
  vi.mocked(fetchStores).mockResolvedValue({ items: [{ id: 's1', name: 'النور' }, { id: 's2', name: 'الأمل' }] as Store[], hasMore: false });
  shown = await mount(<HomePage profile={merchant} />);
  await branchCard()[0].fire('onClick');
  expect(router.push).not.toHaveBeenCalled();
  expect(fetchStores).toHaveBeenCalledWith(expect.objectContaining({ createdBy: 'u' }));
  await shown.page.button('الأمل').fire('onClick');
  expect(router.push).toHaveBeenCalledWith({ name: 'branches', storeId: 's2' });
});
