import { supabase } from '@/lib/supabase';
import type { AttributeValue, Product, ProductOption, CurrencyCode, PriceOption } from '@/lib/types';
import { translateError } from '@/lib/constants';
import { cacheBump, cachedCount, cacheKey } from '@/lib/cache';
import { effectiveOptions, legacyColumns, parseOptions, sameOptions, serialiseOptions } from '@/lib/trendsy/options';
import { parseValues, serialiseValues } from '@/lib/trendsy/values';
import { indexReference, type TrendsyLabels } from '@/lib/trendsy/reference';
import type { ReadinessFilter } from '@/lib/trendsy/missing';
import {
  changedColumns,
  containsPattern,
  COUNT_TTL_MS,
  insertOnce,
  resolvePage,
  updateUnchanged,
  type PageParams,
  type PageResult,
  type Row,
} from './base';
import { getTrendsyReferenceState, loadTrendsyReference } from './trendsyReference';

/** الأعمدة التي يقرؤها mapProduct — تمنع سحب JSON كامل لكل منتج في كل صفحة. */
const PRODUCT_COLUMNS =
  'id, store_id, branch_id, name, price, currency, unit_value, unit, variants, price_options, images_url, description, category, is_best_seller, created_by, created_at, updated_at, name_en, description_en, trendsy_category_id, extra_category_ids, attributes, options';

/** trendsy_missing عمود محسوب: للقراءة فقط، ولا يُطلب مع نتيجة الإدخال أو التعديل. */
const PRODUCT_SELECT = `${PRODUCT_COLUMNS}, trendsy_missing` as const;

export function mapProduct(row: Row): Product {
  return {
    id: row.id,
    storeId: row.store_id,
    branchId: row.branch_id ?? undefined,
    name: row.name,
    price: row.price ?? 0,
    currency: (row.currency ?? 'SYP') as CurrencyCode,
    unitValue: row.unit_value != null && row.unit ? Number(row.unit_value) : undefined,
    unit: row.unit_value != null && row.unit ? row.unit : undefined,
    variants: row.variants ?? [],
    priceOptions: mapPriceOptions(row.price_options),
    imageUrls: row.images_url ?? [],
    description: row.description ?? undefined,
    category: row.category ?? undefined,
    isBestSeller: !!row.is_best_seller,
    createdBy: row.created_by ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    storeName: row.stores?.name ?? undefined,
    nameEn: row.name_en ?? undefined,
    descriptionEn: row.description_en ?? undefined,
    trendsyCategoryId: row.trendsy_category_id ?? undefined,
    extraCategoryIds: row.extra_category_ids ?? [],
    attributes: parseValues(row.attributes),
    options: parseOptions(row.options),
    trendsyMissing: row.trendsy_missing ?? undefined,
  };
}

function mapPriceOptions(raw: unknown): PriceOption[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((o) => ({ unitValue: Number(o?.unit_value), unit: String(o?.unit ?? ''), price: Number(o?.price) }))
    .filter((o) => o.unitValue > 0 && o.unit && Number.isFinite(o.price));
}

/** فلاتر مشتركة بين القائمة وعدّها. */
export interface ProductFilter {
  search?: string;
  /** متاجر محددة (متاجر التاجر)؛ قائمة فارغة = لا منتجات، وغيابها = كل المتاجر. */
  storeIds?: string[];
  storeId?: string;
  branchId?: string;
  /** حالة المنتج في ترندسي، أو رمز ما ينقصه. */
  readiness?: ReadinessFilter;
}

export type ProductListParams = ProductFilter & PageParams;

/** ما يحتاجه applyFilter من باني الاستعلام؛ نوعه الكامل في supabase-js أعمق من أن يُمرَّر كقيد عام. */
interface FilterBuilder {
  ilike(column: string, pattern: string): FilterBuilder;
  eq(column: string, value: string): FilterBuilder;
  neq(column: string, value: string): FilterBuilder;
  in(column: string, values: string[]): FilterBuilder;
  contains(column: string, value: string[]): FilterBuilder;
  not(column: string, operator: string, value: string): FilterBuilder;
}

/** يضيف الفلاتر إلى استعلام القائمة أو العدّ ويعيده بنوعه. */
function applyFilter<Q>(query: Q, filter: ProductFilter): Q {
  const { search, storeIds, storeId, branchId, readiness } = filter;
  let q = query as FilterBuilder;
  if (search?.trim()) q = q.ilike('name', containsPattern(search));
  if (storeId?.trim()) q = q.eq('store_id', storeId);
  if (branchId?.trim()) q = q.eq('branch_id', branchId);
  if (storeIds) q = q.in('store_id', storeIds);
  if (readiness === 'ready') q = q.eq('trendsy_missing', '{}');
  else if (readiness === 'incomplete') q = q.neq('trendsy_missing', '{}');
  else if (readiness === 'unexportable') q = q.not('trendsy_missing', 'cd', '{currency}');
  else if (readiness) q = q.contains('trendsy_missing', [readiness]);
  return q as Q;
}

/**
 * ربط داخلي مع جدول المتاجر: يفلتر المنتجات التابعة لمتاجر محذوفة ناعماً
 * (deleted_at != null) فيبقى القوائم والعدّ متطابقين مع تطبيق الموبايل —
 * الذي يقرأ منتجات كل متجر عبر سجل المتجر الحي فقط.
 */
const LIVE_STORE_EMBED = 'stores!inner(id, name)';

export async function fetchAllProducts(params: ProductListParams): Promise<PageResult<Product>> {
  const { page, pageSize, ...filter } = params;
  if (filter.storeIds?.length === 0) return { items: [], hasMore: false };
  // ملاحظة: جدول products لا يحتوي deleted_at (الحذف نهائي مباشرة)،
  // لكن حذف المتجر ناعم، لذا نستثني منتجات المتاجر المحذوفة عبر الربط أعلاه.
  const query = applyFilter(
    supabase.from('products').select(`${PRODUCT_SELECT}, ${LIVE_STORE_EMBED}`).is('stores.deleted_at', null),
    filter,
  );
  const rangeStart = page * pageSize;
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id')
    .range(rangeStart, rangeStart + pageSize);
  if (error) throw translateError(error);
  return resolvePage((data ?? []).map(mapProduct), page, pageSize);
}

export async function fetchProductsByStore(storeId: string, limit = 100): Promise<Product[]> {
  // أمان إضافي: لو حُذف المتجر ناعماً لا تُعاد منتجاته حتى من شاشة قديمة
  const { data, error } = await supabase
    .from('products')
    .select(`${PRODUCT_SELECT}, ${LIVE_STORE_EMBED}`)
    .eq('store_id', storeId)
    .is('stores.deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw translateError(error);
  return (data ?? []).map(mapProduct);
}

export async function fetchProductsByBranch(branchId: string, limit = 100): Promise<Product[]> {
  const { data, error } = await supabase
    .from('products')
    .select(PRODUCT_SELECT)
    .eq('branch_id', branchId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw translateError(error);
  return (data ?? []).map(mapProduct);
}

/** null = المنتج غير موجود. فشل الطلب يُرمى حتى لا يُعرض على أنه حذف. */
export async function fetchProductById(id: string): Promise<Product | null> {
  const { data, error } = await supabase.from('products').select(PRODUCT_SELECT).eq('id', id).maybeSingle();
  if (error) throw translateError(error);
  return data ? mapProduct(data) : null;
}

export async function countProductsByStore(storeId: string): Promise<number> {
  const { count, error } = await supabase
    .from('products')
    .select(`${LIVE_STORE_EMBED}`, { count: 'exact', head: true })
    .eq('store_id', storeId)
    .is('stores.deleted_at', null);
  if (error) throw translateError(error);
  return count ?? 0;
}

/** عدد المنتجات الكلي (بعد فلاتر اختيارية مطابقة لفلتر القائمة). كاش قصير 60 ثانية، ويرمي عند الفشل. */
export async function countAllProducts(filter: ProductFilter = {}): Promise<number> {
  if (filter.storeIds?.length === 0) return 0;
  const key = cacheKey('products', `count:${JSON.stringify({ ...filter, storeIds: [...(filter.storeIds ?? [])].sort() })}`);
  return cachedCount(key, COUNT_TTL_MS, async () => {
    // الربط الداخلي يستثني منتجات المتاجر المحذوفة ناعماً من العدّ أيضاً
    const { count, error } = await applyFilter(
      supabase
        .from('products')
        .select(LIVE_STORE_EMBED, { count: 'exact', head: true })
        .is('stores.deleted_at', null),
      filter,
    );
    if (error) throw translateError(error);
    return count ?? 0;
  });
}

export interface ProductInput {
  storeId: string;
  branchId?: string;
  name: string;
  currency: CurrencyCode;
  imageUrls: string[];
  description?: string;
  category?: string;
  isBestSeller: boolean;
  // حقول ترندسي: غير موجودة (undefined) = تبقى كما هي في القاعدة، وnull = تُفرَّغ
  nameEn?: string | null;
  descriptionEn?: string | null;
  trendsyCategoryId?: string | null;
  extraCategoryIds?: string[];
  attributes?: AttributeValue[];
  /** ما يُباع من المنتج. تُشتق منها الأعمدة القديمة (price وunit وvariants وprice_options). */
  options: ProductOption[];
}

/** أسماء الخيارات العربية لازمة لعمود variants القديم فقط، فلا يوقف غيابُ المراجع الحفظ ولا يؤخّره. */
async function legacyLabels(): Promise<TrendsyLabels | null> {
  if (getTrendsyReferenceState().error) return null;
  return loadTrendsyReference().then(indexReference).catch(() => null);
}

/** الأصناف وما يُشتق منها كما تُخزَّن: رقم كُتب «50.» يُحفظ «50»، واسم صنفه في variants كذلك. */
async function optionColumns(options: ProductOption[], productId?: string): Promise<Row> {
  const stored = serialiseOptions(options, productId);
  return { options: stored, ...legacyColumns(parseOptions(stored), await legacyLabels()) };
}

/** أعمدة المنتج للإدخال والتعديل معاً، ما عدا الأصناف. */
function toRow(input: ProductInput): Row {
  return {
    store_id: input.storeId,
    branch_id: input.branchId || null,
    name: input.name,
    currency: input.currency,
    images_url: input.imageUrls,
    description: input.description || null,
    category: input.category || null,
    is_best_seller: input.isBestSeller,
    ...(input.nameEn !== undefined && { name_en: input.nameEn || null }),
    ...(input.descriptionEn !== undefined && { description_en: input.descriptionEn || null }),
    ...(input.trendsyCategoryId !== undefined && { trendsy_category_id: input.trendsyCategoryId || null }),
    ...(input.extraCategoryIds && { extra_category_ids: input.extraCategoryIds }),
    ...(input.attributes && { attributes: serialiseValues(input.attributes) }),
  };
}

/** المنتجات، وصفحتا المتجر والفرع: محفوظتان تحت stores وفيهما بطاقات المنتجات وعددها وجاهزيتها. */
export function bumpProducts(): void {
  cacheBump('products');
  cacheBump('stores');
}

/** معرّفات المنتجات التي أُنشئت في هذه الجلسة أو تُنشأ الآن. */
const createdIds = new Set<string>();

/** مسودة بهذا المعرّف حُفظ منتجها أو يُحفظ الآن: حفظ منتج آخر به يكتب فوقه. */
export function isProductCreated(id: string): boolean {
  return createdIds.has(id);
}

/** id يولّده النموذج مرة لكل مسودة ويرسله مع كل محاولة، فلا تنشئ الإعادة منتجاً ثانياً. */
export async function createProduct(input: ProductInput, createdBy: string, id: string): Promise<Product> {
  createdIds.add(id);
  try {
    const row = { ...toRow(input), ...(await optionColumns(input.options)), id, created_by: createdBy };
    const { saved, outdated } = await insertOnce('products', row, PRODUCT_COLUMNS);
    bumpProducts();
    // ما كُتب بعد المحاولة التي وصلت تعديلٌ على ما حُفظ فيها
    return outdated ? await updateProduct(id, input, mapProduct(saved)) : mapProduct(saved);
  } catch (error) {
    createdIds.delete(id);
    throw error;
  }
}

/** current: المنتج كما هو محفوظ الآن. تُرسل الأعمدة التي تختلف عنه فقط، وبلا اختلاف لا يُرسل شيء. */
export async function updateProduct(id: string, input: ProductInput, current: Product): Promise<Product> {
  const row: Row = changedColumns(toRow(input), toRow(current)) ?? {};
  // أعمدة البيع (العملة والأصناف وما يُشتق منها) معاً أو لا شيء: أي عمود منها بلا options يبدو لقاعدة البيانات
  // كتابةَ نسخة قديمة فتعدّل الأصناف بنفسها
  if ('currency' in row || !sameOptions(input.options, effectiveOptions(current))) {
    Object.assign(row, await optionColumns(input.options, id));
  }
  if (Object.keys(row).length === 0) return current;

  const saved = await updateUnchanged('products', id, current.updatedAt, row, PRODUCT_COLUMNS);
  bumpProducts();
  return mapProduct(saved);
}

/** يرمي السبب إن لم يُحذف شيء، فلا تُحذف صور منتج باقٍ. */
export async function deleteProduct(productId: string): Promise<void> {
  const { data, error } = await supabase.from('products').delete().eq('id', productId).select('id');
  if (error) throw translateError(error);
  bumpProducts();
  // صف يراه المستخدم ولا يملك حذفه تتخطاه قاعدة البيانات بلا خطأ
  if (data.length === 0) throw (await fetchProductById(productId)) ? 'لا تملك صلاحية حذف هذا المنتج' : 'المنتج غير موجود';
}
