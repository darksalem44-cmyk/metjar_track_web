import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore, fetchStores, updateStore, type StoreInput } from '@/lib/data/stores';
import type { Store } from '@/lib/types';
import { answer, argsOf, queries, resetSupabase } from '../../__tests__/helpers/supabase';

vi.mock('@/lib/supabase', () => import('../../__tests__/helpers/supabase'));

const input: StoreInput = {
  name: 'متجر النور', phone: '0944 123 456', openAt: '08:00', coverImageUrls: ['a.jpg'], customFields: { طوابق: '2' },
  nameEn: null, trendsyCategoryIds: ['r1'], trendsyMarketId: null, closedDays: ['fri'],
};
const saved: Store = {
  id: 's1', name: 'متجر النور', phone: '0944123456', openAt: '08:00:00', isBranch: false, coverImageUrls: ['a.jpg'], createdBy: 'u',
  createdAt: '2026-12-01', updatedAt: '2026-12-01', customFields: { طوابق: 2 as unknown as string }, trendsyCategoryIds: ['r1'], closedDays: ['fri'],
};

beforeEach(resetSupabase);

it('البحث يأخذ ما كُتب كما هو: % و_ ليسا رمزين خاصين', async () => {
  answer('stores', { data: [] });
  await fetchStores({ page: 0, pageSize: 20, search: ' 50%_a ' });
  expect(argsOf(queries[0], 'ilike')).toEqual(['name', String.raw`%50\%\_a%`]);
});

describe('تعديل المتجر', () => {
  it('مع الصف المحفوظ تُرسل الأعمدة المختلفة عنه فقط', async () => {
    answer('stores', { data: { id: 's1', name: 'متجر' } });
    await updateStore('s1', { ...input, name: 'متجر', closedDays: [] }, saved);
    const [row] = argsOf(queries[0], 'update') as [object];
    expect(row).toEqual({ name: 'متجر', closed_days: [], updated_at: expect.any(String) });
  });

  it('اختلاف الصيغة وحدها (الثواني، مسافات الهاتف، رقم مخزّن رقماً) ليس تعديلاً: لا طلب', async () => {
    expect(await updateStore('s1', input, saved)).toBe(saved);
    expect(queries).toHaveLength(0);
  });
});

describe('إنشاء المتجر', () => {
  it('معرّف وصل من محاولة ضاع ردّها: يُقرأ الصف بدل إنشاء ثانٍ', async () => {
    answer('stores', { error: { message: 'Failed to fetch' } }, { error: { code: '23505', message: 'duplicate key' } }, { data: { id: 'new' } });
    await expect(createStore(input, 'u', 'new')).rejects.toBe('تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى');
    expect(await createStore(input, 'u', 'new')).toMatchObject({ id: 'new' });
    expect(queries.map((q) => (argsOf(q, 'insert')?.[0] as { id: string } | undefined)?.id)).toEqual(['new', 'new', undefined]);
    expect(argsOf(queries[2], 'eq')).toEqual(['id', 'new']);
  });
});
