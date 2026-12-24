import { afterEach, expect, it, vi } from 'vitest';
import { mount } from '@/components/products/__tests__/dom';
import { fetchAllAccounts } from '@/lib/data/accounts';
import AdminAccountsPage from '../AdminAccountsPage';

vi.mock('@/lib/data/accounts');

let shown: Awaited<ReturnType<typeof mount>>;
afterEach(async () => {
  await shown.unmount();
  vi.unstubAllGlobals();
});

it('«مسح البحث والفلتر» يعيد كل الحسابات', async () => {
  vi.mocked(fetchAllAccounts).mockResolvedValue([
    { id: 'a1', role: 'employee', fullName: 'سارة', canEdit: false, canDelete: false, isActive: true },
  ]);
  shown = await mount(<AdminAccountsPage />);
  await shown.page.button('التجار').fire('onClick');
  await shown.page.button('المعطّلون').fire('onClick');
  expect(shown.page.textContent).toContain('لا نتائج مطابقة');

  await shown.page.button('مسح البحث والفلتر').fire('onClick');
  expect(shown.page.textContent).toContain('سارة');
});
