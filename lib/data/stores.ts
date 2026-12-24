import { supabase } from '@/lib/supabase';
import type { Store, Profile, CustomFields, WeekDay } from '@/lib/types';
import { translateError } from '@/lib/constants';
import { buildCustomFields, customFieldEntries } from '@/lib/custom-fields';
import { normalizePhone } from '@/lib/format';
import {
  changedColumns,
  containsPattern,
  COUNT_TTL_MS,
  fetchAllRows,
  insertOnce,
  positionColumns,
  resolvePage,
  textColumn,
  type PageParams,
  type PageResult,
  type Row,
} from './base';
import { cacheBump, cachedCount, cacheKey } from '@/lib/cache';
import { canDelete, canEdit } from '@/lib/permissions';

export interface StoreListParams extends PageParams {
  search?: string;
  createdBy?: string;
}

/** الأعمدة التي يقرؤها mapStore — بدل سحب كل أعمدة الجدول في كل صفحة. */
const STORE_COLUMNS =
  'id, name, category, phone, latitude, longitude, address, open_at, close_at, notes, is_branch, commercial_register, ' +
  'cover_image_urls, signage_image_url, created_by, created_at, updated_at, is_main_branch, shamcash_wallet_id, ' +
  'shamcash_qr_image_url, paymera_wallet_id, paymera_qr_image_url, user_latitude, user_longitude, actual_distance, custom_fields, ' +
  'name_en, description, contact_name, logo_image_url, trendsy_category_ids, trendsy_market_id, closed_days';

/** trendsy_missing عمود محسوب: للقراءة فقط، ولا يُطلب مع نتيجة الإدخال أو التعديل. */
const STORE_SELECT = `${STORE_COLUMNS}, trendsy_missing`;

function mapStore(row: Row): Store {
  return {
    id: row.id,
    name: row.name,
    category: row.category ?? undefined,
    phone: row.phone ?? undefined,
    latitude: row.latitude ?? undefined,
    longitude: row.longitude ?? undefined,
    address: row.address ?? undefined,
    openAt: row.open_at ?? '',
    closeAt: row.close_at ?? undefined,
    notes: row.notes ?? undefined,
    isBranch: !!row.is_branch,
    commercialRegister: row.commercial_register ?? undefined,
    coverImageUrls: row.cover_image_urls ?? [],
    signageImageUrl: row.signage_image_url ?? undefined,
    createdBy: row.created_by ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isMainBranch: !!row.is_main_branch,
    shamcashWalletId: row.shamcash_wallet_id ?? undefined,
    shamcashQrImageUrl: row.shamcash_qr_image_url ?? undefined,
    paymeraWalletId: row.paymera_wallet_id ?? undefined,
    paymeraQrImageUrl: row.paymera_qr_image_url ?? undefined,
    userLatitude: row.user_latitude ?? undefined,
    userLongitude: row.user_longitude ?? undefined,
    actualDistance: row.actual_distance ?? undefined,
    customFields: row.custom_fields ?? {},
    nameEn: row.name_en ?? undefined,
    description: row.description ?? undefined,
    contactName: row.contact_name ?? undefined,
    logoImageUrl: row.logo_image_url ?? undefined,
    trendsyCategoryIds: row.trendsy_category_ids ?? [],
    trendsyMarketId: row.trendsy_market_id ?? undefined,
    closedDays: row.closed_days ?? [],
    trendsyMissing: row.trendsy_missing ?? undefined,
  };
}

export async function fetchStores(params: StoreListParams): Promise<PageResult<Store>> {
  const { page, pageSize, search, createdBy } = params;
  let query = supabase
    .from('stores')
    .select(STORE_SELECT)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .order('id');

  if (search?.trim()) {
    query = query.ilike('name', containsPattern(search));
  }
  if (createdBy?.trim()) {
    query = query.eq('created_by', createdBy);
  }

  const rangeStart = page * pageSize;
  const { data, error } = await query.range(rangeStart, rangeStart + pageSize);
  if (error) throw translateError(error);
  return resolvePage((data ?? []).map(mapStore), page, pageSize);
}

/** اسم كل متجر حي ومعرّفه، بلا حد للعدد: لقوائم اختيار المتجر. */
export async function fetchStoreNames(filter: { createdBy?: string } = {}): Promise<{ id: string; name: string }[]> {
  const rows = await fetchAllRows((from, to) => {
    let query = supabase.from('stores').select('id, name').is('deleted_at', null);
    if (filter.createdBy) query = query.eq('created_by', filter.createdBy);
    return query.order('name').order('id').range(from, to);
  });
  return rows.map((r) => ({ id: r.id, name: r.name ?? '' }));
}

/** عدد المتاجر الكلي (بعد فلاتر اختيارية). كاش قصير 60 ثانية لأن العدّاد لا يحتاج لحظية تامة، ويرمي عند الفشل. */
export async function countAllStores(filter: { search?: string; createdBy?: string } = {}): Promise<number> {
  const search = filter.search?.trim() ?? '';
  const createdBy = filter.createdBy?.trim() ?? '';
  return cachedCount(cacheKey('stores', `count:u:${createdBy}:q:${search}`), COUNT_TTL_MS, async () => {
    let query = supabase.from('stores').select('id', { count: 'exact', head: true }).is('deleted_at', null);
    if (search) query = query.ilike('name', containsPattern(search));
    if (createdBy) query = query.eq('created_by', createdBy);
    const { count, error } = await query;
    if (error) throw translateError(error);
    return count ?? 0;
  });
}

/** null = المتجر غير موجود أو محذوف. فشل الطلب يُرمى حتى لا يُعرض على أنه حذف. */
export async function fetchStoreById(id: string): Promise<Store | null> {
  const { data, error } = await supabase.from('stores').select(STORE_SELECT).eq('id', id).is('deleted_at', null).maybeSingle();
  if (error) throw translateError(error);
  return data ? mapStore(data) : null;
}

export interface StoreInput {
  name: string;
  category?: string;
  phone?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  openAt: string;
  closeAt?: string;
  notes?: string;
  commercialRegister?: string;
  coverImageUrls: string[];
  signageImageUrl?: string;
  shamcashWalletId?: string;
  shamcashQrImageUrl?: string;
  paymeraWalletId?: string;
  paymeraQrImageUrl?: string;
  customFields: CustomFields;
  /** موقع الموظف لحظة الإضافة: يُحفظ عند الإنشاء فقط ولا يغيّره أي تعديل. */
  userLatitude?: number;
  userLongitude?: number;
  // حقول ترندسي: غير موجودة (undefined) = تبقى كما هي في القاعدة، وnull = تُفرَّغ
  nameEn?: string | null;
  description?: string | null;
  contactName?: string | null;
  logoImageUrl?: string | null;
  trendsyCategoryIds?: string[];
  /** null = خارج الأسواق. */
  trendsyMarketId?: string | null;
  closedDays?: WeekDay[];
}

/** أعمدة المتجر للإدخال والتعديل معاً. */
function toRow(input: StoreInput): Row {
  return {
    name: input.name.trim(),
    category: textColumn(input.category),
    phone: normalizePhone(input.phone ?? '') || null,
    address: textColumn(input.address),
    ...positionColumns(input),
    // القاعدة تعيد «08:00:00» والنموذج يكتب «08:00»
    open_at: input.openAt.slice(0, 5) || null,
    close_at: input.closeAt?.slice(0, 5) || null,
    notes: textColumn(input.notes),
    commercial_register: textColumn(input.commercialRegister),
    cover_image_urls: input.coverImageUrls,
    signage_image_url: input.signageImageUrl || null,
    shamcash_wallet_id: textColumn(input.shamcashWalletId),
    shamcash_qr_image_url: input.shamcashQrImageUrl || null,
    paymera_wallet_id: textColumn(input.paymeraWalletId),
    paymera_qr_image_url: input.paymeraQrImageUrl || null,
    custom_fields: buildCustomFields(customFieldEntries(input.customFields), input.customFields),
    ...(input.nameEn !== undefined && { name_en: textColumn(input.nameEn) }),
    ...(input.description !== undefined && { description: textColumn(input.description) }),
    ...(input.contactName !== undefined && { contact_name: textColumn(input.contactName) }),
    ...(input.logoImageUrl !== undefined && { logo_image_url: input.logoImageUrl || null }),
    ...(input.trendsyCategoryIds && { trendsy_category_ids: input.trendsyCategoryIds }),
    ...(input.trendsyMarketId !== undefined && { trendsy_market_id: input.trendsyMarketId || null }),
    ...(input.closedDays && { closed_days: input.closedDays }),
  };
}

/** id يولّده النموذج مرة ويرسله مع كل محاولة، فلا تنشئ الإعادة بعد ردّ ضائع متجراً ثانياً. */
export async function createStore(
  input: StoreInput,
  createdBy: string,
  id: string = crypto.randomUUID(),
): Promise<Store> {
  const row = {
    ...toRow(input),
    id,
    is_branch: false,
    user_latitude: input.userLatitude ?? null,
    user_longitude: input.userLongitude ?? null,
    created_by: createdBy,
  };
  const { saved, outdated } = await insertOnce('stores', row, STORE_COLUMNS);
  cacheBump('stores');
  // ما كُتب بعد المحاولة التي وصلت تعديلٌ على ما حُفظ فيها
  return outdated ? updateStore(id, input, mapStore(saved)) : mapStore(saved);
}

/** current: المتجر كما هو محفوظ الآن. تُرسل عندها الأعمدة التي تختلف عنه فقط، وبلا اختلاف لا يُرسل شيء. */
export async function updateStore(id: string, input: StoreInput, current?: Store): Promise<Store> {
  const columns = current ? changedColumns(toRow(input), toRow(current)) : toRow(input);
  if (current && !columns) return current;
  const row = { ...columns, updated_at: new Date().toISOString() };
  const { data, error } = await supabase.from('stores').update(row).eq('id', id).select(STORE_COLUMNS).single();
  if (error) throw translateError(error);
  cacheBump('stores');
  cacheBump('products'); // تصنيفات المتجر جزء من جاهزية منتجاته
  return mapStore(data);
}

export async function deleteStore(storeId: string, confirmationName: string): Promise<void> {
  const { error } = await supabase.rpc('delete_store_with_confirmation', {
    p_store_id: storeId,
    p_confirmation_name: confirmationName,
  });
  if (error) throw translateError(error);
  cacheBump('stores');
  cacheBump('products');
}

export async function getCreatorNames(ids: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return {};
  const perCall = unique.slice(0, 200);
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name')
    .in('id', perCall);
  if (error) return {};
  const result: Record<string, string> = {};
  for (const row of data ?? []) result[row.id] = row.full_name ?? '';
  return result;
}

export function canEditStore(profile: Profile): boolean {
  return canEdit(profile);
}

export function canDeleteStore(profile: Profile): boolean {
  return canDelete(profile);
}