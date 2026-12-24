import { act, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mount } from '@/components/products/__tests__/dom';
import { getProfile, subscribeProfile, type ProfileRow } from '@/lib/data/profiles';
import type { Profile } from '@/lib/types';
import Home from '@/app/page';

const auth = vi.hoisted(() => ({ getSession: vi.fn(), onAuthStateChange: vi.fn(), signInWithPassword: vi.fn() }));
const signOut = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { auth }, signOut }));
vi.mock('@/lib/data/profiles', () => ({ getProfile: vi.fn(), subscribeProfile: vi.fn() }));
vi.mock('@/components/AppShell', () => ({
  default: ({ profile }: { profile: Profile }) => <main>{`${profile.fullName} ${profile.role} ${profile.canEdit}`}</main>,
}));

const employee: Profile = { id: 'u', fullName: 'سامر', role: 'employee', canEdit: true, canDelete: false, isActive: true };
let shown: Awaited<ReturnType<typeof mount>>;
let emit: (event: string) => void;
let rowChanged: (row: ProfileRow) => void;

/** الصفحة تقرأ window.location لحظة فتحها، فتُفتح بعد إعداد window الوهمي. */
function Opener() {
  const [open, setOpen] = useState(false);
  return open ? <Home /> : <button onClick={() => setOpen(true)}>افتح</button>;
}
async function openPage() {
  shown = await mount(<Opener />);
  Object.assign(window, { location: { href: 'https://app.test/stores' } });
  await shown.page.button('افتح').fire('onClick');
}

beforeEach(() => {
  auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'u' } } }, error: null });
  auth.onAuthStateChange.mockImplementation((listener) => {
    emit = listener;
    return { data: { subscription: { unsubscribe() {} } } };
  });
  // الخروج ينهي الجلسة ويُعلَن قبل أن ينتهي، كما في مكتبة Supabase
  signOut.mockImplementation(async () => {
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    emit('SIGNED_OUT');
  });
  vi.mocked(getProfile).mockResolvedValue(employee);
  vi.mocked(subscribeProfile).mockImplementation((_id, listener) => {
    rowChanged = listener;
    return () => {};
  });
});
afterEach(async () => {
  await shown.unmount();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

/** React يضع type الحقل مكان دالة type في الصفحة الوهمية. */
const write = (label: string, value: string) => shown.page.fields(label)[0].fire('onChange', { target: { value } });
const change = (row: Partial<ProfileRow>) =>
  act(async () => rowChanged({ id: 'u', can_edit: true, can_delete: false, is_active: true, ...row }));

it('التعطيل أثناء الاستخدام يعرض شاشة تشرحه، وتبقى بعد انتهاء الجلسة حتى يغلقها صاحبها', async () => {
  await openPage();
  expect(shown.page.textContent).toBe('سامر employee true');

  await change({ is_active: false });
  expect(signOut).toHaveBeenCalledOnce();
  expect(shown.page.textContent).toContain('الحساب معطّل');
  await act(async () => emit('SIGNED_OUT'));
  expect(shown.page.textContent).toContain('الحساب معطّل');

  await shown.page.button('العودة إلى تسجيل الدخول').fire('onClick');
  expect(window.location.href).toBe('/');
});

it('فتح الموقع بحساب معطّل يعرض الشاشة نفسها، لا نموذج دخول فارغاً', async () => {
  vi.mocked(getProfile).mockResolvedValue({ ...employee, isActive: false });
  await openPage();
  expect(signOut).toHaveBeenCalledOnce();
  expect(shown.page.textContent).toContain('تواصل مع المدير لإعادة تفعيل الحساب');
  expect(subscribeProfile).not.toHaveBeenCalled();
});

it('الدخول بحساب معطّل ينتهي إلى الشاشة نفسها', async () => {
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  await openPage();
  expect(shown.page.textContent).toContain('تسجيل الدخول إلى لوحة التحكم');

  await write('البريد الإلكتروني', 'a@site.com');
  await write('كلمة المرور', '12345678');
  vi.mocked(getProfile).mockResolvedValue({ ...employee, isActive: false });
  auth.signInWithPassword.mockImplementation(async () => {
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'u' } } }, error: null });
    emit('SIGNED_IN');
    return { error: null };
  });
  await shown.page.button('تسجيل الدخول').fire('onClick');
  expect(shown.page.textContent).toContain('الحساب معطّل');
});

it('الخروج العادي يعود إلى تسجيل الدخول', async () => {
  await openPage();
  await act(async () => emit('SIGNED_OUT'));
  expect(shown.page.textContent).toContain('تسجيل الدخول إلى لوحة التحكم');
});

it('تعديل المدير للاسم والدور والصلاحيات يصل إلى التطبيق المفتوح', async () => {
  await openPage();
  await change({ full_name: 'سامر علي', role: 'manager', can_edit: false });
  expect(shown.page.textContent).toBe('سامر علي manager false');
});
