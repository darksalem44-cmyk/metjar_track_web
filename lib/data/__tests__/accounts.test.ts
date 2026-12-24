import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accountSearchPredicate, countAccounts, fetchAccounts, updateAccountActive, updateAccountPermissions } from '../accounts';
import { cacheKey } from '@/lib/cache';
import { stubLocalStorage } from '../../__tests__/helpers/storage';
import { answer, argsOf, queries, resetSupabase } from '../../__tests__/helpers/supabase';

vi.mock('@/lib/supabase', () => import('../../__tests__/helpers/supabase'));

const row = (id: string, role: string) => ({ id, role, full_name: id, email: null, can_edit: true, can_delete: false, is_active: true });

beforeEach(resetSupabase);
afterEach(() => vi.unstubAllGlobals());

describe('fetchAccounts', () => {
  it('قائمة الموظفين تشمل المديرين، وصفحة أخرى تُعرف من الصف الزائد', async () => {
    answer('profiles', { data: [row('a', 'manager'), row('b', 'employee'), row('c', 'employee')] });
    const page = await fetchAccounts({ roles: ['employee', 'manager'], filter: 'all', page: 1, pageSize: 2 });
    expect(page.items.map((a) => [a.id, a.role, a.email])).toEqual([['a', 'manager', undefined], ['b', 'employee', undefined]]);
    expect(page.hasMore).toBe(true);
    expect(argsOf(queries[0], 'in')).toEqual(['role', ['employee', 'manager']]);
    expect(argsOf(queries[0], 'range')).toEqual([2, 4]);
    expect(argsOf(queries[0], 'or')).toBeUndefined();
  });

  it('العدد يتبع شروط القائمة نفسها', async () => {
    const criteria = { roles: ['merchant' as const], search: ' النور ', filter: 'withPermissions' as const };
    answer('profiles', { data: [] }, { count: 3 });
    await fetchAccounts({ ...criteria, page: 0, pageSize: 20 });
    expect(await countAccounts(criteria)).toBe(3);
    const filters = (index: number) => queries[index].calls.filter((c) => ['in', 'eq', 'or'].includes(c.method));
    expect(filters(1)).toEqual(filters(0));
    expect(filters(0).map((c) => c.args[0])).toEqual([
      'role',
      accountSearchPredicate('النور'),
      'can_edit.eq.true,can_delete.eq.true',
    ]);
  });
});

describe('accountSearchPredicate', () => {
  it('الفاصلة والقوسان والنقطتان جزء من النص لا من الفلتر', () => {
    expect(accountSearchPredicate(' علي, (فرع) ')).toBe(
      'full_name.ilike."%علي, (فرع)%",email.ilike."%علي, (فرع)%"',
    );
  });

  it('محارف النمط والاقتباس تُبحث كما هي', () => {
    expect(accountSearchPredicate('a_b%"')).toBe(
      String.raw`full_name.ilike."%a\\_b\\%\"%",email.ilike."%a\\_b\\%\"%"`,
    );
  });
});

describe('تحديث الحساب', () => {
  it('ينجح ويُبطل نسخ الحسابات والنشاطات المخزّنة', async () => {
    stubLocalStorage();
    const before = [cacheKey('accounts', 'x'), cacheKey('activities', 'x')];
    answer('profiles', { data: [{ id: 'u1' }] });
    await updateAccountActive('u1', false);
    expect(argsOf(queries[0], 'update')?.[0]).toMatchObject({ is_active: false });
    expect(argsOf(queries[0], 'eq')).toEqual(['id', 'u1']);
    expect([cacheKey('accounts', 'x'), cacheKey('activities', 'x')]).not.toEqual(before);
  });

  it('صفر صفوف (منع RLS) فشل لا نجاح', async () => {
    answer('profiles', { data: [] }, { data: [] });
    await expect(updateAccountActive('u1', true)).rejects.toBe('تعذر تحديث حالة الحساب — تأكد من الصلاحيات');
    await expect(updateAccountPermissions('u1', true, false)).rejects.toBe('لا تملك صلاحية تعديل هذا الحساب');
  });
});
