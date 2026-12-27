import { supabase } from '@/lib/supabase';
import type {
  ActivityAction,
  ActivityEntityType,
  ActorSummary,
  ActivityEvent,
  CurrencyCode,
  DailyPoint,
  EventDetails,
  UserRole,
  WeekDay,
} from '@/lib/types';
import { currencyLabels, translateError, unitLabels, walletNames, weekDayLabels } from '@/lib/constants';
import { formatPrice, formatUnit } from '@/lib/format';
import { formatProductPrice, parseOptions } from '@/lib/trendsy/options';
import { productsText } from '@/lib/trendsy/storeStats';
import { countText } from '@/lib/utils';
import { fetchAllRows, type Row } from './base';

/** الدور المخزَّن فعلياً في activity_events.actor_role هو واحد من هذه القيم الثلاث فقط. */
export function normalizeRole(value: string | null | undefined): UserRole {
  return value === 'merchant' || value === 'manager' ? value : 'employee';
}

/** «حدث واحد»، «3 أحداث»، «11 حدثاً»، «100 حدث». */
export const eventsText = (n: number) => countText(n, 'حدث واحد', 'حدثان', 'أحداث', 'حدثاً', 'حدث');

export function zeroSummary(actorId: string): ActorSummary {
  return {
    actor_id: actorId,
    total: 0,
    created: 0,
    updated: 0,
    deleted: 0,
    stores: 0,
    branches: 0,
    products: 0,
  };
}

function mapSummary(row: Row): ActorSummary {
  // حقول دالة get_activity_actor_summary كما يقرؤها تطبيق الموبايل
  return {
    actor_id: row.actor_id,
    total: row.total_activities ?? row.total ?? 0,
    created: row.created_count ?? row.created ?? 0,
    updated: row.updated_count ?? row.updated ?? 0,
    deleted: row.deleted_count ?? row.deleted ?? 0,
    stores: row.store_activities ?? row.stores ?? 0,
    branches: row.branch_activities ?? row.branches ?? 0,
    products: row.product_activities ?? row.products ?? 0,
  };
}

/** الأعمدة التي يقرؤها mapEvent — events بدون حددّها يسحب كل الأعمدة. */
const EVENT_SELECT =
  'id, actor_id, actor_role, event_action, entity_type, entity_id, entity_name, event_at, details';

function mapEvent(row: Row): ActivityEvent {
  return {
    id: row.id,
    actorId: row.actor_id ?? undefined,
    actorRole: row.actor_role ?? undefined,
    action: (row.event_action ?? 'created') as ActivityAction,
    entityType: (row.entity_type ?? 'store') as ActivityEntityType,
    entityId: row.entity_id ?? undefined,
    entityName: row.entity_name ?? undefined,
    eventAt: row.event_at,
    details: row.details ?? {},
  };
}

function toIso(date: Date): string {
  return date.toISOString();
}

/**
 * استدعاء دالة get_activity_actor_summary لدور واحد محدد.
 * ملاحظة مهمة: p_actor_role يقبل قيمة دور حقيقية فقط (employee/merchant/manager)
 * ولا يقبل قيمة تجميعية مثل 'all' — تمرير 'all' يجعل الفلتر لا يطابق أي صف وترجع الدالة فارغة.
 */
async function getActorSummaries(opts: {
  actorIds: string[];
  actorRole: UserRole;
  from: Date;
  to: Date;
}): Promise<Record<string, ActorSummary>> {
  if (opts.actorIds.length === 0) return {};
  const { data, error } = await supabase.rpc('get_activity_actor_summary', {
    p_actor_ids: opts.actorIds,
    p_actor_role: opts.actorRole,
    p_from_ts: toIso(opts.from),
    p_to_ts: toIso(opts.to),
  });
  if (error) throw translateError(error);
  const result: Record<string, ActorSummary> = {};
  for (const row of (data as Row[]) ?? []) {
    const s = mapSummary(row);
    result[s.actor_id] = s;
  }
  return result;
}

/** سقف أمان لعدد الصفوف في الحساب المحلي الاحتياطي (وضع «الكل» قد يغطي سنوات). */
const MAX_SCAN_ROWS = 20000;
const SCAN_PAGE = 1000;
const SCAN_MAX_PAGES = 20;
/** حجم دفعة المعرّفات في عامل التصفية — يبعث رابط الطلب ضمن حدود الخادم. */
const ACTOR_CHUNK = 80;

/**
 * شبكة أمان: تجميع الملخصات محلياً من جدول activity_events.
 * تُستخدم فقط إذا رجعت الدالة فارغة بينما توجد أحداث فعلاً في الفترة، فتمنع
 * ظهور أرقام صفرية كاذبة في أي سيناريو (دور غير مدعوم، صفوف قديمة بلا actor_role...).
 */
async function summarizeFromEvents(
  actorIds: string[],
  opts: { from: Date; to: Date },
): Promise<Record<string, ActorSummary>> {
  const result: Record<string, ActorSummary> = {};
  if (actorIds.length === 0) return result;

  let scanned = 0;
  for (let i = 0; i < actorIds.length; i += ACTOR_CHUNK) {
    const chunk = actorIds.slice(i, i + ACTOR_CHUNK);
    const query = supabase
      .from('activity_events')
      .select('actor_id, event_action, entity_type')
      .in('actor_id', chunk)
      .gte('event_at', toIso(opts.from))
      .lt('event_at', toIso(opts.to))
      .order('id');

    for (let page = 0; page < SCAN_MAX_PAGES && scanned < MAX_SCAN_ROWS; page++) {
      const offset = page * SCAN_PAGE;
      const { data, error } = await query.range(offset, offset + SCAN_PAGE - 1);
      if (error) throw translateError(error);
      const rows = (data ?? []) as Row[];
      for (const row of rows) {
        const id = row.actor_id;
        if (!id) continue;
        const s = (result[id] ??= zeroSummary(id));
        s.total += 1;
        if (row.event_action === 'created') s.created += 1;
        else if (row.event_action === 'updated') s.updated += 1;
        else if (row.event_action === 'deleted') s.deleted += 1;
        if (row.entity_type === 'store') s.stores += 1;
        else if (row.entity_type === 'branch') s.branches += 1;
        else if (row.entity_type === 'product') s.products += 1;
      }
      scanned += rows.length;
      if (rows.length < SCAN_PAGE) break;
    }
  }
  return result;
}

/**
 * ملخصات مجموعة حسابات بأنواع أدوارها (موظفين وتجار ومديرين في استدعاء واحد).
 * الدالة الأصلية تفلتر بـ p_actor_role، لذلك نجمّع المعرّفات حسب الدور ونستدعيها
 * مرة لكل دور ثم ندمج النتائج — مطابق لسلوك تطبيق الموبايل في كل تبويب.
 */
export async function getActorSummariesForActors(
  actors: { id: string; role: string | null | undefined }[],
  opts: { from: Date; to: Date },
): Promise<Record<string, ActorSummary>> {
  if (actors.length === 0) return {};

  const byRole = new Map<UserRole, string[]>();
  for (const a of actors) {
    const role = normalizeRole(a.role);
    const list = byRole.get(role) ?? [];
    list.push(a.id);
    byRole.set(role, list);
  }

  // فشل دور واحد خطأ يُعرض: دمج الباقي وحده يُظهر أصفاراً كاذبة لأصحابه
  const perRole = await Promise.all(
    [...byRole.entries()].map(([role, ids]) =>
      getActorSummaries({ actorIds: ids, actorRole: role, from: opts.from, to: opts.to }),
    ),
  );
  const merged: Record<string, ActorSummary> = Object.assign({}, ...perRole);
  if (Object.keys(merged).length > 0) return merged;

  // الدالة رجعت فارغة: نحاول الحساب المحلي قبل إظهار الأصفار.
  try {
    return await summarizeFromEvents(actors.map((a) => a.id), opts);
  } catch {
    return merged;
  }
}

/** يوم من نشاط الحساب: أحداثه حسب الإجراء وحسب ما وقعت عليه. */
export interface ActorDay extends DailyPoint {
  stores: number;
  branches: number;
  products: number;
}

export async function getActorDaily(opts: {
  actorId: string;
  from: Date;
  to: Date;
  timezone?: string;
}): Promise<ActorDay[]> {
  // تسعة صفوف في اليوم على الأكثر: «الكل» يتجاوز رداً واحداً مع الوقت
  const rows = await fetchAllRows((from, to) =>
    supabase
      .rpc('get_activity_daily_actor', {
        p_actor_id: opts.actorId,
        p_from_ts: toIso(opts.from),
        p_to_ts: toIso(opts.to),
        p_tz: opts.timezone ?? 'Asia/Damascus',
      })
      .order('activity_day')
      .order('entity_type')
      .order('event_action')
      .range(from, to),
  );

  // الدالة ترجع صفاً لكل (يوم × نوع كيان × إجراء) بحقول
  // activity_day / entity_type / event_action / activity_count
  // — نجمعها حسب اليوم ليعمل مخطط الأعمدة الثلاثي.
  const byDay = new Map<string, ActorDay>();
  for (const row of rows) {
    const day = String(row.activity_day ?? '').slice(0, 10);
    if (!day) continue;
    const p = byDay.get(day) ?? { day, created: 0, updated: 0, deleted: 0, total: 0, stores: 0, branches: 0, products: 0 };
    const count = Number(row.activity_count ?? 0);
    const action = String(row.event_action ?? '');
    if (action === 'created') p.created += count;
    else if (action === 'updated') p.updated += count;
    else if (action === 'deleted') p.deleted += count;
    if (row.entity_type === 'store') p.stores += count;
    else if (row.entity_type === 'branch') p.branches += count;
    else if (row.entity_type === 'product') p.products += count;
    p.total += count;
    byDay.set(day, p);
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}

export interface TimelineFilter {
  action?: ActivityAction;
  entityType?: ActivityEntityType;
}

export async function getTimeline(opts: {
  actorId: string;
  from: Date;
  to: Date;
  filter?: TimelineFilter;
  fromRow?: number;
  limit?: number;
}): Promise<ActivityEvent[]> {
  let builder = supabase
    .from('activity_events')
    .select(EVENT_SELECT)
    .eq('actor_id', opts.actorId)
    .gte('event_at', toIso(opts.from))
    .lt('event_at', toIso(opts.to));

  if (opts.filter?.action) {
    builder = builder.eq('event_action', opts.filter.action);
  }
  if (opts.filter?.entityType) {
    builder = builder.eq('entity_type', opts.filter.entityType);
  }

  // id يثبّت ترتيب الأحداث المتزامنة، فلا يتكرر حدث ولا يسقط بين صفحتين
  builder = builder.order('event_at', { ascending: false }).order('id');

  if (opts.limit != null) {
    builder = builder.range(opts.fromRow ?? 0, (opts.fromRow ?? 0) + opts.limit - 1);
  }

  const { data, error } = await builder;
  if (error) throw translateError(error);
  return (data ?? []).map(mapEvent);
}

// ─────────────── تفاصيل الحدث (activity_events.details) ───────────────

/**
 * عمود details يخزّن لقطة بيانات الكيان لحظة الحدث من مشغّلات قاعدة البيانات.
 * بعض الصفوف القديمة قد تصل كنص JSON — نتعامل معها بأمان مثل تطبيق الموبايل.
 */
export function readEventDetails(value: unknown): EventDetails {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as EventDetails;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

/**
 * مفاتيح تقنية لا تُعرض للمستخدم (معرّفات، تواقيت نظام، مسارات صور، إحداثيات المستخدم).
 * اللقطة هي الصف كاملاً، ومعه actor_name وsoft_delete من المشغّل، وbulk_action من «ربط التصنيفات».
 * الأصناف وخصائص ترندسي تُخزَّن برموزها، وتظهر أسماؤها في «الأصناف» وسعرها في «السعر».
 */
const hiddenDetailKeys = new Set([
  'id',
  'store_id',
  'branch_id',
  'created_by',
  'deleted_at',
  'deleted_by',
  'created_at',
  'updated_at',
  'parent_store_id',
  'custom_fields',
  'cover_image_urls',
  'images_url',
  'signage_image_url',
  'shamcash_qr_image_url',
  'paymera_qr_image_url',
  'user_latitude',
  'user_longitude',
  'actual_distance',
  'is_branch',
  'is_main_branch',
  'actor_name',
  'soft_delete',
  'bulk_action',
  'logo_image_url',
  'trendsy_category_id',
  'trendsy_category_ids',
  'extra_category_ids',
  'trendsy_market_id',
  'attributes',
  'options',
]);

/** تسميات الحقول المعروفة بترتيب عرضها في «تفاصيل النشاط». */
const detailFieldLabels: Record<string, string> = {
  name: 'الاسم',
  name_en: 'الاسم بالإنجليزي',
  price: 'السعر',
  currency: 'العملة',
  unit_value: 'الكمية في الوحدة',
  unit: 'وحدة البيع',
  variants: 'الأصناف',
  price_options: 'أسعار الأصناف الأخرى',
  category: 'الفئة',
  description: 'الوصف',
  description_en: 'الوصف بالإنجليزي',
  contact_name: 'اسم الشخص المسؤول',
  address: 'العنوان',
  phone: 'الهاتف',
  commercial_register: 'السجل التجاري',
  branch_code: 'رمز الفرع',
  open_at: 'يفتح',
  close_at: 'يغلق',
  closed_days: 'أيام العطلة',
  notes: 'ملاحظات',
  shamcash_wallet_id: `محفظة ${walletNames.shamcash}`,
  paymera_wallet_id: `محفظة ${walletNames.paymera}`,
  is_best_seller: 'الأكثر مبيعاً',
  is_active: 'مفعّل',
  latitude: 'خط العرض',
  longitude: 'خط الطول',
  // حدث «ربط التصنيفات» الجماعي على المتجر
  bulk_category: 'قسم المنتج عند التاجر',
  bulk_target: 'تصنيف ترندسي',
  bulk_count: 'عدد المنتجات المربوطة',
};
const knownDetailKeys = Object.keys(detailFieldLabels);

function detailLabel(key: string, entityType: ActivityEntityType): string {
  // العمود نفسه «الفئة» للمتجر والفرع، و«التصنيف» في نموذج المنتج هو تصنيف ترندسي
  if (key === 'category' && entityType === 'product') return detailFieldLabels.bulk_category;
  return detailFieldLabels[key] ?? key;
}

/** تنسيق قيمة الحقل للعرض (bool، مصفوفة، سعر مع عملته، وقت HH:MM). */
function formatDetailValue(key: string, value: unknown, details: EventDetails): string {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  const currency = String(details['currency'] ?? 'SYP');
  if (Array.isArray(value)) {
    if (value.length === 0) return '—';
    // المتغيرات نصوص قصيرة تُعرض كما هي، وباقي المصفوفات (الصور) بعددها فقط
    if (key === 'variants') return value.join('، ');
    if (key === 'closed_days') return value.map((day) => weekDayLabels[day as WeekDay] ?? day).join('، ');
    if (key === 'price_options') {
      return value
        .map((o) => `${formatUnit(Number(o?.unit_value), String(o?.unit ?? ''))}: ${formatPrice(Number(o?.price), currency)}`)
        .join('، ');
    }
    return `${value.length} عنصر`;
  }
  if (typeof value === 'object') return '—';

  if (key === 'price') {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return String(value);
    const options = parseOptions(details['options']);
    if (options.length > 0) {
      return formatProductPrice({ id: '', price: numeric, currency, variants: [], priceOptions: [], options });
    }
    // العمود لا يقبل الفراغ: الصفر يعني منتجاً بلا سعر
    return numeric > 0 ? formatPrice(numeric, currency) : 'بلا سعر';
  }

  const text = String(value).trim();
  if (!text) return '—';
  if (key === 'currency') return currencyLabels[text as CurrencyCode] ?? text;
  if (key === 'unit') return unitLabels[text] ?? text;
  if (key === 'open_at' || key === 'close_at') return text.slice(0, 5);
  if (typeof value === 'number' && !Number.isInteger(value)) {
    return String(Number(value.toFixed(6)));
  }
  return text;
}

/** أول حقل معبّر لكل نوع كيان — نفس ترتيب briefDetail في تطبيق الموبايل. */
const briefKeysByEntity: Record<ActivityEntityType, string[]> = {
  store: ['address', 'phone', 'commercial_register', 'category'],
  branch: ['branch_code', 'address', 'phone', 'category'],
  product: ['price', 'category', 'description'],
};

/** «ربط التصنيفات» على المتجر: لقطته صف المتجر كما هو، وما جرى في bulk_*. */
export const isCategoryMapping = (details: EventDetails) => details['bulk_action'] === 'assign_trendsy_category';

function mappingDetail(details: EventDetails): string {
  const category = String(details['bulk_category'] ?? '').trim();
  const products = productsText(Number(details['bulk_count'] ?? 0));
  return `${category ? `القسم «${category}»` : 'منتجات بلا قسم'} إلى «${details['bulk_target'] ?? ''}»، ${products}`;
}

/** سطر مختصر يوضح ما تغيّر فعلاً في الحدث، مثل «العنوان: دمشق». */
export function eventBriefDetail(rawDetails: unknown, entityType: ActivityEntityType): string {
  const details = readEventDetails(rawDetails);
  if (isCategoryMapping(details)) return mappingDetail(details);
  for (const key of briefKeysByEntity[entityType] ?? []) {
    const value = formatDetailValue(key, details[key], details);
    if (value !== '—') return `${detailLabel(key, entityType)}: ${value}`;
  }

  const fallbackKey = Object.keys(details).find(
    (k) => !hiddenDetailKeys.has(k) && formatDetailValue(k, details[k], details) !== '—',
  );
  if (!fallbackKey) return '';
  return `${detailLabel(fallbackKey, entityType)}: ${formatDetailValue(fallbackKey, details[fallbackKey], details)}`;
}

/** كل الحقول المعروضة في ورقة «تفاصيل النشاط»، مرتّبة وتسمياتها عربية. */
export function eventDetailFields(rawDetails: unknown, entityType: ActivityEntityType): { label: string; value: string }[] {
  const details = readEventDetails(rawDetails);
  const keys = Object.keys(details).filter((k) => !hiddenDetailKeys.has(k));
  const ordered = [
    ...knownDetailKeys.filter((k) => keys.includes(k)),
    ...keys.filter((k) => !knownDetailKeys.includes(k)),
  ];
  return ordered
    .map((key) => ({ label: detailLabel(key, entityType), value: formatDetailValue(key, details[key], details) }))
    .filter((field) => field.value !== '—');
}

/** اسم الكيان من الحدث، ويرجع لـ details.name إذا كان entity_name فارغاً (مثل الموبايل). */
export function eventName(ev: { entityName?: string; details?: EventDetails }): string {
  const direct = (ev.entityName ?? '').trim();
  if (direct) return direct;
  return String(readEventDetails(ev.details)['name'] ?? '').trim();
}

/** «تعديل»، أو «ربط تصنيفات» لما يُسجَّل تعديلاً على المتجر وهو ربط أقسامه. */
export function eventVerb(ev: { action: ActivityAction; details?: EventDetails }): string {
  return isCategoryMapping(readEventDetails(ev.details)) ? 'ربط تصنيفات' : actionLabel(ev.action);
}

/** جملة الحدث الكاملة مثل «تعديل المتجر «متجر الساعة»». */
export function eventPhrase(ev: {
  action: ActivityAction;
  entityType: ActivityEntityType;
  entityName?: string;
  details?: EventDetails;
}): string {
  const name = eventName(ev);
  return `${eventVerb(ev)} ${entityLabel(ev.entityType)}${name ? ` «${name}»` : ''}`;
}

export function entityLabel(entityType: ActivityEntityType): string {
  switch (entityType) {
    case 'store':
      return 'المتجر';
    case 'branch':
      return 'الفرع';
    case 'product':
      return 'المنتج';
  }
}

export function actionLabel(action: ActivityAction): string {
  switch (action) {
    case 'created':
      return 'إضافة';
    case 'updated':
      return 'تعديل';
    case 'deleted':
      return 'حذف';
  }
}
