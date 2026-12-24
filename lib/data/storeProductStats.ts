import { supabase } from '@/lib/supabase';
import { fetchAllRows } from './base';
import { fetchStoreNames } from './stores';
import { fetchReadiness } from './trendsy';

export interface StoreProductStats {
  storeId: string;
  storeName: string;
  total: number;
  /** منتجات ينقص أحد أصنافها سعر صالح (رمز النقص price). */
  unpriced: number;
  priced: number;
  /** منتجات جاهزة لترندسي. */
  ready: number;
}

/**
 * إحصائية المنتجات لكل متجر حي (غير محذوف ناعماً)، محسوبة في قاعدة البيانات.
 * المتاجر التي لا منتجات لها تظهر بأصفار.
 */
export async function fetchStoreProductStats(): Promise<StoreProductStats[]> {
  const [stores, readiness] = await Promise.all([fetchStoreNames(), fetchReadiness()]);
  const byStore = new Map(readiness.map((r) => [r.storeId, r]));
  return stores.map((store) => {
    const { total = 0, ready = 0, missing = {} } = byStore.get(store.id) ?? {};
    const unpriced = missing.price ?? 0;
    return { storeId: store.id, storeName: store.name, total, unpriced, priced: total - unpriced, ready };
  });
}

/** يحوّل تاريخ حقل الإدخال (YYYY-MM-DD) إلى بداية أو نهاية ذلك اليوم بالتوقيت المحلي بصيغة ISO. */
function dayBoundary(day: string, end: boolean): string {
  const [y, m, d] = day.split('-').map(Number);
  return (end ? new Date(y, m - 1, d, 23, 59, 59, 999) : new Date(y, m - 1, d)).toISOString();
}

/** شرط PostgREST لعمود زمني ضمن المدى (الطرفان اختياريان). */
function rangeCondition(column: string, from?: string, to?: string): string {
  const parts = [
    from ? `${column}.gte."${dayBoundary(from, false)}"` : '',
    to ? `${column}.lte."${dayBoundary(to, true)}"` : '',
  ].filter(Boolean);
  return parts.length === 1 ? parts[0] : `and(${parts.join(',')})`;
}

/**
 * معرّفات المتاجر التي أُضيف أو عُدّل فيها منتج واحد على الأقل ضمن المدى الزمني
 * (from/to بصيغة YYYY-MM-DD، ويكفي أحدهما).
 */
export async function fetchStoreIdsWithProductActivity(range: { from?: string; to?: string }): Promise<Set<string>> {
  const { from, to } = range;
  if (!from && !to) return new Set();
  const condition = `${rangeCondition('created_at', from, to)},${rangeCondition('updated_at', from, to)}`;
  const rows = await fetchAllRows((start, end) =>
    supabase
      .from('products')
      .select('store_id, stores!inner(id)')
      .is('stores.deleted_at', null)
      .or(condition)
      .order('id')
      .range(start, end),
  );
  return new Set(rows.map((r) => r.store_id as string));
}
