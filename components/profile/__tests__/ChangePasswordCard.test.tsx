import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mount } from '@/components/products/__tests__/dom';
import { changePasswordForm, WRONG_CURRENT_PASSWORD } from '@/lib/data/profiles';
import ChangePasswordCard from '../ChangePasswordCard';

vi.mock('@/lib/data/profiles', () => ({ changePasswordForm: vi.fn(), WRONG_CURRENT_PASSWORD: 'كلمة المرور الحالية غير صحيحة' }));

let shown: Awaited<ReturnType<typeof mount>>;
beforeEach(async () => {
  vi.mocked(changePasswordForm).mockReset();
  shown = await mount(<ChangePasswordCard />);
});
afterEach(async () => {
  await shown.unmount();
  vi.unstubAllGlobals();
});

/** الخطأ المعروض تحت الحقل. */
const errorOf = (label: string) => {
  const id = shown.page.fields(label)[0].attributes.get('aria-describedby');
  return id && shown.page.all((n) => n.attributes.get('id') === id)[0].textContent;
};
/** React يضع type الحقل مكان دالة type في الصفحة الوهمية. */
const write = (label: string, value: string) => shown.page.fields(label)[0].fire('onChange', { target: { value } });
const save = () => shown.page.button('تغيير كلمة المرور').fire('onClick');

it('الحقول الفارغة لا تُرسل، وكل خطأ تحت حقله', async () => {
  await save();
  expect(changePasswordForm).not.toHaveBeenCalled();
  expect(errorOf('كلمة المرور الحالية')).toBe('أدخل كلمة المرور الحالية');
  expect(errorOf('كلمة المرور الجديدة')).toBe('أدخل كلمة المرور الجديدة');
  expect(errorOf('تأكيد كلمة المرور')).toBe('أكّد كلمة المرور');
});

it('كلمة المرور الحالية الخاطئة تظهر تحت حقلها وحده', async () => {
  vi.mocked(changePasswordForm).mockRejectedValue(WRONG_CURRENT_PASSWORD);
  await write('كلمة المرور الحالية', 'خطأ');
  await write('كلمة المرور الجديدة', '12345678');
  await write('تأكيد كلمة المرور', '12345678');
  await save();
  expect(changePasswordForm).toHaveBeenCalledExactlyOnceWith('خطأ', '12345678');
  expect(errorOf('كلمة المرور الحالية')).toBe(WRONG_CURRENT_PASSWORD);
  expect(errorOf('تأكيد كلمة المرور')).toBeUndefined();
});
