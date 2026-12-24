import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheGet, cacheKey, cacheSet } from '@/lib/cache';
import { promoteEmployeeToManager, updateAccountDetails } from '@/lib/data/accounts';
import { stubLocalStorage } from './helpers/storage';
import { answer, argsOf, queries, resetSupabase, supabase } from './helpers/supabase';

vi.mock('@/lib/supabase', () => import('./helpers/supabase'));

const cachedTeam = () => cacheGet(cacheKey('accounts', 'team-all'));

beforeEach(() => {
  resetSupabase();
  stubLocalStorage();
  cacheSet(cacheKey('accounts', 'team-all'), [{ id: 'stale' }]);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('updateAccountDetails', () => {
  const input = { fullName: 'اختبار', isActive: true };

  it('يحدّث الاسم والحالة للحساب وحده ويُبطل كاش الحسابات', async () => {
    answer('profiles', { data: [{ id: 'u1' }] });
    await updateAccountDetails('u1', input);
    expect(argsOf(queries[0], 'update')).toEqual([
      { full_name: 'اختبار', is_active: true, updated_at: expect.any(String) },
    ]);
    expect(argsOf(queries[0], 'eq')).toEqual(['id', 'u1']);
    expect(cachedTeam()).toBeNull();
  });

  it('منع RLS الصامت (صفر صفوف) يُرفض برسالة والكاش يبقى', async () => {
    answer('profiles', { data: [] });
    await expect(updateAccountDetails('u1', input)).rejects.toBe(
      'تعذّر تحديث بيانات المستخدم — تأكد من تسجيل الدخول بصلاحيات مدير',
    );
    expect(cachedTeam()).not.toBeNull();
  });

  it('خطأ الخادم يُرفض برسالة عربية', async () => {
    answer('profiles', { error: { code: '42501', message: 'permission denied for table profiles' } });
    await expect(updateAccountDetails('u1', input)).rejects.toBe('ليس لديك صلاحية لتنفيذ هذا الإجراء');
  });
});

describe('promoteEmployeeToManager', () => {
  it('يرسل معرّف الموظف وحده — الدور يحدده الخادم — ويُبطل كاش الحسابات', async () => {
    supabase.rpc.mockResolvedValue({ data: true, error: null });
    await promoteEmployeeToManager('u1');
    expect(supabase.rpc).toHaveBeenCalledExactlyOnceWith('promote_employee_to_manager', { p_employee_id: 'u1' });
    expect(cachedTeam()).toBeNull();
  });

  it('بلا جلسة مدير يُرفض برسالة عربية والكاش يبقى', async () => {
    supabase.rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'Authentication is required' } });
    await expect(promoteEmployeeToManager('u1')).rejects.toBe('يجب تسجيل الدخول أولاً');
    expect(cachedTeam()).not.toBeNull();
  });

  it('الخادم لم يُرقِّ الحساب: يُرفض', async () => {
    supabase.rpc.mockResolvedValue({ data: false, error: null });
    await expect(promoteEmployeeToManager('u1')).rejects.toBe('تعذّرت عملية الترقية — تأكد أن الحساب موظف نشط');
  });
});
