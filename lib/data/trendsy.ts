import { supabase } from '@/lib/supabase';
import { cacheBump } from '@/lib/cache';
import { translateError } from '@/lib/constants';
import { effectiveOptions } from '@/lib/trendsy/options';
import type { ExportProduct } from '@/lib/trendsy/csv';
import { fetchAllRows, type Row } from './base';
import { mapProduct } from './products';

export * from './trendsyReference';

// ─────────────── الجاهزية ───────────────

export interface StoreReadiness {
  storeId: string;
  total: number;
  ready: number;
  /** عدد المنتجات التي ينقصها كل رمز (انظر productMissingLabels). */
  missing: Record<string, number>;
}

/** جاهزية منتجات كل المتاجر الحية (أو متجر واحد). متجر بلا منتجات لا يظهر. */
export async function fetchReadiness(storeId?: string): Promise<StoreReadiness[]> {
  const rows = await fetchAllRows((from, to) =>
    supabase.rpc('trendsy_readiness', { p_store_id: storeId ?? null }).order('store_id').range(from, to),
  );
  return rows.map((r) => ({ storeId: r.store_id, total: r.total, ready: r.ready, missing: r.missing ?? {} }));
}

// ─────────────── ربط التصنيفات ───────────────

export interface CategoryMapRow {
  /** قسم المنتجات عند التاجر؛ '' = بلا قسم. */
  category: string;
  total: number;
  assigned: number;
  /** تصنيفات ترندسي المستخدمة حالياً لمنتجات هذا القسم. */
  targets: string[];
}

export async function fetchCategoryMap(storeId: string): Promise<CategoryMapRow[]> {
  const rows = await fetchAllRows((from, to) =>
    supabase
      .rpc('trendsy_category_map', { p_store_id: storeId })
      .order('total', { ascending: false })
      .order('category')
      .range(from, to),
  );
  return rows.map((r) => ({ category: r.category, total: r.total, assigned: r.assigned, targets: r.targets ?? [] }));
}

/** يربط منتجات قسم كامل بتصنيف نهائي ويعيد عدد ما تغيّر. */
export async function assignTrendsyCategory(input: {
  storeId: string;
  category: string;
  trendsyCategoryId: string;
  /** true: يستبدل تصنيف المنتجات المربوطة أيضاً. */
  overwrite: boolean;
}): Promise<number> {
  const { data, error } = await supabase.rpc('assign_trendsy_category', {
    p_store_id: input.storeId,
    p_category: input.category,
    p_trendsy_category_id: input.trendsyCategoryId,
    p_overwrite: input.overwrite,
  });
  if (error) throw translateError(error);
  cacheBump('products');
  return Number(data ?? 0);
}

// ─────────────── التصدير ───────────────

const EXPORT_SELECT =
  'id, name, name_en, description, description_en, price, currency, unit_value, unit, variants, price_options, ' +
  'trendsy_category_id, extra_category_ids, attributes, options, trendsy_missing';

/** كل منتجات المتجر بالأعمدة التي يحتاجها ملف الاستيراد، بترتيب إضافتها. */
export async function fetchExportProducts(storeId: string): Promise<ExportProduct[]> {
  const rows = await fetchAllRows((from, to) =>
    supabase
      .from('products')
      .select(EXPORT_SELECT)
      .eq('store_id', storeId)
      .order('created_at')
      .order('id')
      .range(from, to)
      .overrideTypes<Row[], { merge: false }>(),
  );
  return rows.map(mapProduct).map((p) => ({
    id: p.id,
    name: p.name,
    nameEn: p.nameEn,
    description: p.description,
    descriptionEn: p.descriptionEn,
    currency: p.currency,
    trendsyCategoryId: p.trendsyCategoryId,
    extraCategoryIds: p.extraCategoryIds,
    attributes: p.attributes,
    options: effectiveOptions(p),
    missing: p.trendsyMissing ?? [],
  }));
}
