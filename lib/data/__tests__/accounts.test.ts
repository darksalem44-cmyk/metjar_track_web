import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  accountSearchPredicate,
  countAccounts,
  createEmployeeAccount,
  createMerchantAccount,
  fetchAccounts,
  updateAccountActive,
  updateAccountPermissions,
} from '../accounts';
import { cacheKey } from '@/lib/cache';
import { translateError } from '@/lib/constants';
import { stubLocalStorage } from '../../__tests__/helpers/storage';
import { answer, argsOf, queries, resetSupabase, supabase } from '../../__tests__/helpers/supabase';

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

describe('إنشاء الحساب', () => {
  const account = { email: ' Ali@Site.com ', password: ' 1234567 ', fullName: ' علي ' };
  /** رد بحالة خطأ كما تعيده مكتبة Supabase: رسالة عامة، والجسم في context. */
  const refused = (status: number, body: unknown) => ({
    data: null,
    error: new FunctionsHttpError(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })),
  });
  const reply = (value: unknown) => supabase.functions.invoke.mockResolvedValueOnce(value);

  it('يرسل البريد والاسم بلا فراغات، وكلمة المرور كما كُتبت', async () => {
    reply({ data: { success: true }, error: null });
    await createEmployeeAccount(account);
    expect(supabase.functions.invoke).toHaveBeenCalledExactlyOnceWith('create-employee', {
      body: { email: 'ali@site.com', password: ' 1234567 ', full_name: 'علي' },
    });
    reply({ data: { success: true, merchant: { id: 'm1', role: 'merchant' } }, error: null });
    expect((await createMerchantAccount(account)).merchant.id).toBe('m1');
  });

  it.each([
    ['رمز في code', { success: false, code: 'EMAIL_ALREADY_EXISTS' }, 'هذا البريد الإلكتروني مسجّل مسبقاً'],
    ['رمز في error', { error: 'EMAIL_ALREADY_EXISTS' }, 'هذا البريد الإلكتروني مسجّل مسبقاً'],
    ['رسالة عربية', { success: false, code: 'NEW_CODE', message: 'سبب من الخادم' }, 'سبب من الخادم'],
  ])('سبب الرفض من جسم الرد، بأي حالة وصل: %s', async (_name, body, text) => {
    reply(refused(409, body));
    await expect(createEmployeeAccount(account)).rejects.toBe(text);
    reply(refused(409, body));
    await expect(createMerchantAccount(account)).rejects.toBe(text);
    // حالة ناجحة وجسم يرفض: ليس نجاحاً
    reply({ data: body, error: null });
    await expect(createEmployeeAccount(account)).rejects.toBe(text);
  });

  it('رد بلا سبب مفهوم، ودالة غير موجودة', async () => {
    reply(refused(500, '<html>'));
    await expect(createMerchantAccount(account)).rejects.toBe('تعذّر إنشاء التاجر');
    reply(refused(404, { code: 'NOT_FOUND' }));
    await expect(createEmployeeAccount(account)).rejects.toBe('لم يتم العثور على خدمة إنشاء الموظف. حاول مرة أخرى لاحقاً');
    reply({ data: { success: true }, error: null });
    await expect(createMerchantAccount(account)).rejects.toBe('استجابة غير صالحة من الخادم');
  });

  it('بلا شبكة: رسالة الاتصال', async () => {
    reply({ data: null, error: new FunctionsFetchError(new TypeError('Load failed')) });
    await expect(createEmployeeAccount(account)).rejects.toBe(translateError('Failed to fetch'));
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
    await expect(updateAccountActive('u1', true)).rejects.toBe('تعذّر تحديث حالة الحساب — تأكد من الصلاحيات');
    await expect(updateAccountPermissions('u1', true, false)).rejects.toBe('لا تملك صلاحية تعديل هذا الحساب');
  });
});
