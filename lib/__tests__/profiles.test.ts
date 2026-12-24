import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheGet, cacheKey, cacheSet } from '@/lib/cache';
import { changePasswordForm, updateProfileName } from '@/lib/data/profiles';
import { stubLocalStorage } from './helpers/storage';
import { answer, argsOf, queries, resetSupabase, supabase } from './helpers/supabase';

vi.mock('@/lib/supabase', () => import('./helpers/supabase'));

/** نسخ مخزّنة يظهر فيها اسم المستخدم. */
const domains = ['accounts', 'activities'];
const cachedPages = () => domains.map((domain) => cacheGet(cacheKey(domain, 'page')));

beforeEach(() => {
  resetSupabase();
  stubLocalStorage();
  for (const domain of domains) cacheSet(cacheKey(domain, 'page'), 'قديم');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('updateProfileName', () => {
  it('يحدّث الاسم ويُبطل كاش الحسابات والنشاطات', async () => {
    answer('profiles', { data: [{ id: 'u1' }] });
    await updateProfileName('u1', 'اسم اختبار');
    expect(argsOf(queries[0], 'update')).toEqual([{ full_name: 'اسم اختبار' }]);
    expect(argsOf(queries[0], 'eq')).toEqual(['id', 'u1']);
    expect(cachedPages()).toEqual([null, null]);
  });

  it('بلا جلسة أو صف (صفر صفوف) يُرفض برسالة عربية والكاش يبقى', async () => {
    answer('profiles', { data: [] });
    await expect(updateProfileName('u1', 'اسم اختبار')).rejects.toBe('تعذّر تحديث الاسم — تأكد من تسجيل الدخول');
    expect(cachedPages()).toEqual(['قديم', 'قديم']);
  });

  it('خطأ الخادم يُرفض برسالة عربية', async () => {
    answer('profiles', { error: { code: 'PGRST301', message: 'JWT invalid' } });
    await expect(updateProfileName('u1', 'اسم اختبار')).rejects.toBe('انتهت الجلسة، سجّل الدخول من جديد');
  });
});

describe('changePasswordForm', () => {
  const auth = { getUser: vi.fn(), signInWithPassword: vi.fn(), updateUser: vi.fn() };
  beforeEach(() => {
    Object.assign(supabase.auth, auth);
    auth.getUser.mockResolvedValue({ data: { user: { email: 'a@b.co' } } });
    auth.updateUser.mockReset().mockResolvedValue({ error: null });
  });

  it('كلمة المرور الحالية الخاطئة تُسمّى باسمها، لا «بيانات الدخول»', async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { message: 'Invalid login credentials' } });
    await expect(changePasswordForm('خطأ', '12345678')).rejects.toBe('كلمة المرور الحالية غير صحيحة');
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it('فشل الاتصال ليس كلمة خاطئة', async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { message: 'Failed to fetch' } });
    await expect(changePasswordForm('12345678', '87654321')).rejects.not.toBe('كلمة المرور الحالية غير صحيحة');
    auth.signInWithPassword.mockResolvedValue({ error: null });
    await changePasswordForm('12345678', '87654321');
    expect(auth.updateUser).toHaveBeenCalledExactlyOnceWith({ password: '87654321' });
  });
});
