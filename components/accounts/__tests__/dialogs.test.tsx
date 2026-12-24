import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mount, type FakeNode } from '@/components/products/__tests__/dom';
import { createEmployeeAccount, updateAccountDetails, updateAccountPermissions } from '@/lib/data/accounts';
import { toastSuccess } from '@/lib/toast';
import type { ActorWithProfile } from '@/lib/types';
import AddAccountDialog from '../AddAccountDialog';
import EditAccountDialog from '../EditAccountDialog';
import PermissionsDialog from '../PermissionsDialog';

vi.mock('@/lib/data/accounts');
vi.mock('@/lib/toast');

const account: ActorWithProfile = { id: 'a1', role: 'employee', fullName: 'سارة', email: 's@site.com', canEdit: false, canDelete: false, isActive: true };
const onClose = vi.fn();
const onSaved = vi.fn();
let shown: Awaited<ReturnType<typeof mount>>;

beforeEach(() => vi.resetAllMocks());
afterEach(async () => {
  await shown.unmount();
  vi.unstubAllGlobals();
});

/** React يضع type الحقل مكان دالة type في الصفحة الوهمية. */
const write = (label: string, value: string) => shown.page.fields(label)[0].fire('onChange', { target: { value } });
const press = (name: string) => shown.page.button(name).fire('onClick');
const titles = () => shown.page.all((n) => n.nodeName === 'H3').map((n) => n.textContent);

it('تعطيل الحساب من «تعديل» لا يُحفظ قبل التأكيد', async () => {
  shown = await mount(<EditAccountDialog account={account} onClose={onClose} onSaved={onSaved} />);
  await press('حالة الحساب');
  await press('حفظ التعديلات');
  expect(updateAccountDetails).not.toHaveBeenCalled();
  expect(titles()).toEqual(['تعديل بيانات المستخدم', 'تعطيل الحساب']);

  await press('تعطيل');
  expect(updateAccountDetails).toHaveBeenCalledExactlyOnceWith('a1', { fullName: 'سارة', isActive: false });
  expect(onSaved).toHaveBeenCalledOnce();
});

it('تعديل الاسم وحده يُحفظ مباشرة', async () => {
  shown = await mount(<EditAccountDialog account={account} onClose={onClose} onSaved={onSaved} />);
  await write('الاسم الكامل', ' سارة علي ');
  await press('حفظ التعديلات');
  expect(updateAccountDetails).toHaveBeenCalledExactlyOnceWith('a1', { fullName: 'سارة علي', isActive: true });
});

const permission = (index: number, on: boolean) =>
  shown.page.all((n: FakeNode) => n.nodeName === 'INPUT')[index].fire('onChange', { target: { checked: on } });

it('من يملك الحذف أصلاً: تغيير التعديل لا يسأل عن الحذف', async () => {
  shown = await mount(<PermissionsDialog account={{ ...account, canDelete: true }} onClose={onClose} onSaved={onSaved} />);
  await permission(0, true);
  await press('حفظ الصلاحيات');
  expect(updateAccountPermissions).toHaveBeenCalledExactlyOnceWith('a1', true, true);
  expect(vi.mocked(toastSuccess).mock.calls).toEqual([['تم منح صلاحية التعديل']]);
});

it('منح الحذف يُؤكَّد، وإطفاؤه ثم منحه من جديد يُؤكَّد أيضاً', async () => {
  shown = await mount(<PermissionsDialog account={account} onClose={onClose} onSaved={onSaved} />);
  await permission(1, true);
  await press('تأكيد منح الحذف');
  await permission(1, false);
  await permission(1, true);
  await press('تأكيد منح الحذف');
  expect(updateAccountPermissions).not.toHaveBeenCalled();
  await press('حفظ الصلاحيات');
  expect(updateAccountPermissions).toHaveBeenCalledExactlyOnceWith('a1', false, true);
});

it('إضافة حساب: بريد بلا نطاق واسم من حرف لا يُرسلان', async () => {
  shown = await mount(<AddAccountDialog open role="employee" onClose={onClose} onCreated={onSaved} />);
  await write('الاسم الكامل', 'س');
  await write('البريد الإلكتروني', 'ali@site');
  await press('إنشاء الحساب');
  expect(createEmployeeAccount).not.toHaveBeenCalled();
  expect(shown.page.textContent).toContain('الاسم قصير جداً');
  expect(shown.page.textContent).toContain('صيغة البريد الإلكتروني غير صحيحة');

  await write('الاسم الكامل', 'سامر');
  await write('البريد الإلكتروني', 'ali@site.com');
  await press('إنشاء الحساب');
  expect(createEmployeeAccount).toHaveBeenCalledExactlyOnceWith({ email: 'ali@site.com', fullName: 'سامر', password: expect.any(String) });
  expect(onSaved).toHaveBeenCalledOnce();
});
