import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheGet, cacheKey, cacheSet } from '@/lib/cache';
import { updateProfileName } from '@/lib/data/profiles';
import { stubLocalStorage } from './helpers/storage';
import { answer, argsOf, queries, resetSupabase } from './helpers/supabase';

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
    await expect(updateProfileName('u1', 'اسم اختبار')).rejects.toBe('تعذر تحديث الاسم — تأكد من تسجيل الدخول');
    expect(cachedPages()).toEqual(['قديم', 'قديم']);
  });

  it('خطأ الخادم يُرفض برسالة عربية', async () => {
    answer('profiles', { error: { code: 'PGRST301', message: 'JWT invalid' } });
    await expect(updateProfileName('u1', 'اسم اختبار')).rejects.toBe('انتهت الجلسة، سجّل الدخول من جديد');
  });
});
