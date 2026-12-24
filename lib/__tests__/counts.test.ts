import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cacheBump } from '@/lib/cache';
import { countAccounts } from '@/lib/data/accounts';
import { countAllProducts, countProductsByStore } from '@/lib/data/products';
import { countAllStores } from '@/lib/data/stores';
import { stubLocalStorage } from './helpers/storage';
import { answer, argsOf, queries, resetSupabase } from './helpers/supabase';

vi.mock('@/lib/supabase', () => import('./helpers/supabase'));

beforeEach(() => {
  resetSupabase();
  stubLocalStorage();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const failure = { error: { code: '57014', message: 'canceling statement due to statement timeout' } };
const FAILURE_MESSAGE = 'استغرقت العملية وقتاً طويلاً، أعد المحاولة';

const counters = [
  { name: 'countAllStores', table: 'stores', count: () => countAllStores() },
  { name: 'countAllProducts', table: 'products', count: () => countAllProducts() },
  { name: 'countProductsByStore', table: 'products', count: () => countProductsByStore('s1') },
  { name: 'countAccounts', table: 'profiles', count: () => countAccounts({ roles: ['merchant'], filter: 'all' }) },
];

describe.each(counters)('$name', ({ table, count }) => {
  it('يرجع رقم الخادم بلا جلب الصفوف', async () => {
    answer(table, { count: 42 });
    expect(await count()).toBe(42);
    expect(argsOf(queries[0], 'select')?.[1]).toEqual({ count: 'exact', head: true });
  });

  it('الفشل يُرمى برسالة عربية ولا يظهر صفراً، والمحاولة التالية تعدّ من جديد', async () => {
    answer(table, failure, { count: 7 });
    await expect(count()).rejects.toBe(FAILURE_MESSAGE);
    expect(await count()).toBe(7);
  });
});

describe.each([
  { name: 'countAllStores', domain: 'stores', count: countAllStores },
  { name: 'countAllProducts', domain: 'products', count: countAllProducts },
])('كاش $name', ({ domain, count }) => {
  it('العدّ المتكرر بطلب واحد', async () => {
    answer(domain, { count: 42 });
    expect([await count(), await count()]).toEqual([42, 42]);
    expect(queries).toHaveLength(1);
  });

  it('لكل بحث عدّاده', async () => {
    answer(domain, { count: 42 }, { count: 3 });
    expect(await count()).toBe(42);
    expect(await count({ search: 'نور' })).toBe(3);
    expect(argsOf(queries[1], 'ilike')).toEqual(['name', '%نور%']);
  });

  it('الإضافة أو الحذف يُبطل العدد المخزّن', async () => {
    answer(domain, { count: 42 }, { count: 43 });
    await count();
    cacheBump(domain);
    expect(await count()).toBe(43);
  });
});
