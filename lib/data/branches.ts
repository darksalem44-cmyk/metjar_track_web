import { supabase } from '@/lib/supabase';
import type { Branch, CustomFields } from '@/lib/types';
import { translateError } from '@/lib/constants';
import { buildCustomFields, customFieldEntries } from '@/lib/custom-fields';
import { normalizePhone } from '@/lib/format';
import { cacheBump } from '@/lib/cache';
import { changedColumns, insertOnce, positionColumns, textColumn, type Row } from './base';

/** الأعمدة التي يقرؤها mapBranch — بدل سحب كل أعمدة الجدول. */
const BRANCH_SELECT =
  'id, store_id, name, branch_code, category, phone, latitude, longitude, address, notes, cover_image_urls, ' +
  'signage_image_url, open_at, close_at, is_active, shamcash_wallet_id, shamcash_qr_image_url, paymera_wallet_id, ' +
  'paymera_qr_image_url, custom_fields, actual_distance, created_by, created_at, updated_at';

function mapBranch(row: Row): Branch {
  return {
    id: row.id,
    storeId: row.store_id,
    name: row.name,
    branchCode: row.branch_code ?? undefined,
    category: row.category ?? undefined,
    phone: row.phone ?? undefined,
    latitude: row.latitude ?? undefined,
    longitude: row.longitude ?? undefined,
    address: row.address ?? undefined,
    notes: row.notes ?? undefined,
    coverImageUrls: row.cover_image_urls ?? [],
    signageImageUrl: row.signage_image_url ?? undefined,
    openAt: row.open_at ?? '',
    closeAt: row.close_at ?? undefined,
    isActive: row.is_active !== false,
    shamcashWalletId: row.shamcash_wallet_id ?? undefined,
    shamcashQrImageUrl: row.shamcash_qr_image_url ?? undefined,
    paymeraWalletId: row.paymera_wallet_id ?? undefined,
    paymeraQrImageUrl: row.paymera_qr_image_url ?? undefined,
    customFields: row.custom_fields ?? {},
    actualDistance: row.actual_distance ?? undefined,
    createdBy: row.created_by ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function fetchBranchesByStore(storeId: string): Promise<Branch[]> {
  const { data, error } = await supabase
    .from('branches')
    .select(BRANCH_SELECT)
    .eq('store_id', storeId)
    .is('deleted_at', null)
    .order('name');
  if (error) throw translateError(error);
  return (data ?? []).map(mapBranch);
}

/** null = الفرع غير موجود أو محذوف. فشل الطلب يُرمى حتى لا يُعرض على أنه حذف. */
export async function fetchBranchById(id: string): Promise<Branch | null> {
  const { data, error } = await supabase.from('branches').select(BRANCH_SELECT).eq('id', id).is('deleted_at', null).maybeSingle();
  if (error) throw translateError(error);
  return data ? mapBranch(data) : null;
}

export interface BranchInput {
  storeId: string;
  name: string;
  branchCode?: string;
  category?: string;
  phone?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  notes?: string;
  coverImageUrls: string[];
  signageImageUrl?: string;
  openAt: string;
  closeAt?: string;
  isActive: boolean;
  shamcashWalletId?: string;
  shamcashQrImageUrl?: string;
  paymeraWalletId?: string;
  paymeraQrImageUrl?: string;
  customFields: CustomFields;
  /** موقع الموظف لحظة الإضافة: يُحفظ عند الإنشاء فقط ولا يغيّره أي تعديل. */
  userLatitude?: number;
  userLongitude?: number;
}

/** أعمدة الفرع للإدخال والتعديل معاً. */
function toRow(input: BranchInput): Row {
  return {
    name: input.name.trim(),
    branch_code: textColumn(input.branchCode),
    category: textColumn(input.category),
    phone: normalizePhone(input.phone ?? '') || null,
    address: textColumn(input.address),
    notes: textColumn(input.notes),
    ...positionColumns(input),
    cover_image_urls: input.coverImageUrls,
    signage_image_url: input.signageImageUrl || null,
    // القاعدة تعيد «08:00:00» والنموذج يكتب «08:00»
    open_at: input.openAt.slice(0, 5) || null,
    close_at: input.closeAt?.slice(0, 5) || null,
    shamcash_wallet_id: textColumn(input.shamcashWalletId),
    shamcash_qr_image_url: input.shamcashQrImageUrl || null,
    paymera_wallet_id: textColumn(input.paymeraWalletId),
    paymera_qr_image_url: input.paymeraQrImageUrl || null,
    custom_fields: buildCustomFields(customFieldEntries(input.customFields), input.customFields),
    is_active: input.isActive,
  };
}

/** id يولّده النموذج مرة ويرسله مع كل محاولة، فلا تنشئ الإعادة بعد ردّ ضائع فرعاً ثانياً. */
export async function createBranch(
  input: BranchInput,
  createdBy: string,
  id: string = crypto.randomUUID(),
): Promise<Branch> {
  const row = {
    ...toRow(input),
    id,
    store_id: input.storeId,
    user_latitude: input.userLatitude ?? null,
    user_longitude: input.userLongitude ?? null,
    created_by: createdBy,
  };
  const { saved, outdated } = await insertOnce('branches', row, BRANCH_SELECT);
  cacheBump('stores');
  cacheBump('branches');
  // ما كُتب بعد المحاولة التي وصلت تعديلٌ على ما حُفظ فيها
  return outdated ? updateBranch(id, input, mapBranch(saved)) : mapBranch(saved);
}

/** current: الفرع كما هو محفوظ الآن. تُرسل عندها الأعمدة التي تختلف عنه فقط، وبلا اختلاف لا يُرسل شيء. */
export async function updateBranch(id: string, input: BranchInput, current?: Branch): Promise<Branch> {
  const columns = current ? changedColumns(toRow(input), toRow(current)) : toRow(input);
  if (current && !columns) return current;
  const row = { ...columns, updated_at: new Date().toISOString() };
  const { data, error } = await supabase.from('branches').update(row).eq('id', id).select(BRANCH_SELECT).single();
  if (error) throw translateError(error);
  cacheBump('stores');
  cacheBump('branches');
  return mapBranch(data);
}

/** استدعاء RPC للحذف (تعطيل ناعم) مع تأكيد اسم الفرع. */
export async function deleteBranch(branchId: string, confirmationName: string): Promise<void> {
  const { error } = await supabase.rpc('delete_branch_with_confirmation', {
    p_branch_id: branchId,
    p_confirmation_name: confirmationName,
  });
  if (error) throw translateError(error);
  cacheBump('stores');
  cacheBump('branches');
}

export function generateBranchCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buffer = new Uint32Array(5);
  crypto.getRandomValues(buffer);
  const suffix = Array.from(buffer, (v) => alphabet[v % alphabet.length]).join('');
  return `BR-${suffix}`;
}