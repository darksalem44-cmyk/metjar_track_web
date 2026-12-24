import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mount } from '@/components/products/__tests__/dom';
import { countAccounts, fetchAccounts, fetchAllAccounts } from '@/lib/data/accounts';
import type { ActorWithProfile } from '@/lib/types';
import AccountListPage from '../AccountListPage';

vi.mock('@/lib/data/accounts');
vi.mock('@/components/RouterContext', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const sara: ActorWithProfile = { id: 'a1', role: 'employee', fullName: 'سارة', canEdit: false, canDelete: false, isActive: true };
const everyone = { items: [sara], hasMore: false };

let shown: Awaited<ReturnType<typeof mount>>;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.mocked(countAccounts).mockResolvedValue(0);
  vi.mocked(fetchAllAccounts).mockResolvedValue([sara]);
  vi.mocked(fetchAccounts).mockResolvedValueOnce(everyone).mockResolvedValue({ items: [], hasMore: false });
  shown = await mount(<AccountListPage role="employee" />);
});
afterEach(async () => {
  await shown.unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** الطلب التالي يبقى معلّقاً إلى أن يستدعي الاختبار ما يعود من هنا (لا كاش في الصفحة الوهمية). */
function holdNextList() {
  let resolve!: (list: typeof everyone) => void;
  vi.mocked(fetchAccounts).mockReturnValue(new Promise((r) => (resolve = r)));
  return () => act(async () => resolve(everyone));
}

it('مسح الفلتر: تحميل ريثما تصل القائمة، لا «لا يوجد موظفون بعد»', async () => {
  await shown.page.button('المعطّلون').fire('onClick');
  expect(shown.page.textContent).toContain('لا نتائج مطابقة');

  const answer = holdNextList();
  await shown.page.button('مسح البحث والفلتر').fire('onClick');
  expect(shown.page.textContent).not.toContain('لا يوجد موظفون بعد');
  expect(shown.page.textContent).toContain('جارٍ تحميل الموظفين...');

  await answer();
  expect(shown.page.textContent).toContain('سارة');
});

it('مسح البحث: «لا نتائج مطابقة» إلى أن يُرسل الطلب الجديد، ثم التحميل', async () => {
  const [field] = shown.page.all((n) => n.nodeName === 'INPUT');
  await field.fire('onChange', { target: { value: 'زيد' } });
  await act(async () => vi.advanceTimersByTime(400));
  expect(shown.page.textContent).toContain('لا نتائج مطابقة');

  const answer = holdNextList();
  await shown.page.button('مسح البحث والفلتر').fire('onClick');
  expect(shown.page.textContent).toContain('لا نتائج مطابقة');
  expect(shown.page.textContent).not.toContain('لا يوجد موظفون بعد');

  await act(async () => vi.advanceTimersByTime(400));
  expect(shown.page.textContent).toContain('جارٍ تحميل الموظفين...');
  await answer();
  expect(shown.page.textContent).toContain('سارة');
});
