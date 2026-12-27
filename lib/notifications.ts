import { supabase } from '@/lib/supabase';
import { translateError } from '@/lib/constants';
import { csvRow } from '@/lib/export';
import { formatPrice, localDate } from '@/lib/format';
import { parseOptions } from '@/lib/trendsy/options';
import type { ActivityAction, ActivityEntityType } from '@/lib/types';
import { countText } from '@/lib/utils';
import type { Row } from './data/base';
import type { EventDetails } from '@/lib/types';
import {
  actionLabel,
  entityLabel,
  eventBriefDetail,
  eventName,
  eventPhrase,
  isCategoryMapping,
  eventsText,
  readEventDetails,
} from './data/activities';

// ─────────────── أنواع التنبيهات ───────────────

export type AlertSeverity = 'critical' | 'warning' | 'info';

export interface AdminAlert {
  id: string;
  severity: AlertSeverity;
  action: ActivityAction;
  entityType: ActivityEntityType;
  entityId?: string;
  entityName: string;
  /** «ربط التصنيفات» لا تعديل المتجر، وكذلك كل ما دُمج في هذا التنبيه */
  isCategoryMapping?: boolean;
  /** حُذف الكيان في هذا الحدث أو بعده — لا يمكن فتح صفحته */
  deleted: boolean;
  /** معرّف المتجر الأب من اللقطة (لفتح تفاصيل فرع) */
  storeId?: string;
  actorId?: string;
  actorName: string;
  actorRole?: string;
  eventAt: string;
  /** القاعدة التي وقع تحتها الحدث — أساس تخصيص التنبيهات وكتمها */
  rule: AlertRuleKey;
  /** جملة الحدث، مثل «حذف المتجر «متجر الساعة»» */
  title: string;
  /** ما تغيّر فعلياً، أو مقارنة السعر القديم/الجديد */
  detail: string;
  /** عدد الأحداث المدمجة في هذا التنبيه (للتعديلات المتقاربة على نفس الكيان) */
  count?: number;
  /** بقية التغييرات داخل التنبيه المدمج (بحد أقصى 3) */
  extraDetails?: string[];
  /** كل من عدّل الكيان داخل التنبيه المدمج */
  actorNames?: string[];
}

export const roleLabels: Record<string, string> = {
  manager: 'مدير',
  merchant: 'تاجر',
  employee: 'موظف',
};

// ─────────────── قواعد التنبيه وتخصيصها ───────────────

/** كل حدث حساس يقع تحت قاعدة واحدة، والقاعدة هي ما يتحكم به المدير. */
export type AlertRuleKey =
  | 'store_deleted'
  | 'branch_deleted'
  | 'product_deleted'
  | 'product_price_changed'
  | 'entity_updated'
  | 'entity_created';

export const alertRuleLabels: Record<AlertRuleKey, string> = {
  store_deleted: 'حذف متجر',
  branch_deleted: 'حذف فرع',
  product_deleted: 'حذف منتج',
  product_price_changed: 'تغيّر سعر منتج',
  entity_updated: 'تعديل بيانات متجر أو فرع أو منتج',
  entity_created: 'إضافة متجر أو فرع أو منتج',
};

export const alertRuleDescriptions: Record<AlertRuleKey, string> = {
  store_deleted: 'حذف متجر (تبقى بياناته محفوظة)',
  branch_deleted: 'حذف فرع من متجر',
  product_deleted: 'حذف منتج (لا يمكن استعادته)',
  product_price_changed: 'تغيّر سعر منتج عمّا كان عليه',
  entity_updated: 'أي تعديل آخر على متجر أو فرع أو منتج',
  entity_created: 'إضافة متجر أو فرع أو منتج جديد',
};

export function alertRuleKey(
  action: ActivityAction,
  entityType: ActivityEntityType,
  priceChanged: boolean,
): AlertRuleKey {
  if (action === 'created') return 'entity_created';
  if (action === 'deleted') {
    if (entityType === 'store') return 'store_deleted';
    if (entityType === 'branch') return 'branch_deleted';
    return 'product_deleted';
  }
  if (entityType === 'product' && priceChanged) return 'product_price_changed';
  return 'entity_updated';
}

export interface AlertRuleSettings {
  /** إظهار الحدث في قائمة التنبيهات أصلاً */
  enabled: boolean;
  /** إحصاؤه على جرس التنبيهات (الأحداث الإخبارية لا تُحصى) */
  badge: boolean;
}

export interface MutedEntity {
  id: string;
  label: string;
  entityType: ActivityEntityType;
  /** null = كتم دائم */
  until: string | null;
}

export interface MutedActor {
  id: string;
  name: string;
  until: string | null;
}

/**
 * إعدادات الإشعار اللحظي عند وصول تنبيه جديد.
 * هذه لا تمسّ عدّاد الجرس ولا إحصاءات القائمة — الجرس يعمل دائماً كما هو.
 */
export interface LiveAlertSettings {
  /** إشعار نظام يظهر حتى والمتصفح مصغّر أو الصفحة في الخلفية */
  system: boolean;
  /** تنبيه مرئي داخل التطبيق (Toast) */
  toast: boolean;
  /** صوت تنبيه قصير (واهتزاز على الجوال إن سمح الجهاز) */
  sound: boolean;
}

export interface AlertSettings {
  version: 2;
  live: LiveAlertSettings;
  rules: Record<AlertRuleKey, AlertRuleSettings>;
  mutedEntities: MutedEntity[];
  mutedActors: MutedActor[];
}

/** الافتراضي: كل القواعد مفعّلة، والإضافة الإخبارية لا تُحصى على الجرس. */
export function defaultAlertSettings(): AlertSettings {
  return {
    version: 2,
    live: { system: true, toast: true, sound: true },
    rules: {
      store_deleted: { enabled: true, badge: true },
      branch_deleted: { enabled: true, badge: true },
      product_deleted: { enabled: true, badge: true },
      product_price_changed: { enabled: true, badge: true },
      entity_updated: { enabled: true, badge: true },
      entity_created: { enabled: true, badge: false },
    },
    mutedEntities: [],
    mutedActors: [],
  };
}

/** يقرأ(boolean) قيمة من إعداد مخزّن، ويرتدّ إلى الافتراضي إن غابت أو لم تكن منطقية. */
function readBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/** يملأ أي إعداد مخزّن ناقص (من نسخة سابقة) بالقيم الافتراضية. */
export function normalizeAlertSettings(raw: Partial<AlertSettings> | null | undefined): AlertSettings {
  const defaults = defaultAlertSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  const rules = { ...defaults.rules };
  for (const key of Object.keys(defaults.rules) as AlertRuleKey[]) {
    const value = raw.rules?.[key];
    if (value && typeof value === 'object') {
      // الغياب يُملأ من الافتراضي لا من «true» — وإلا انقلب «بلا عدّاد» إلى «يُحصى»
      rules[key] = {
        enabled: readBool(value.enabled, defaults.rules[key].enabled),
        badge: readBool(value.badge, defaults.rules[key].badge),
      };
    }
  }
  const live = (raw as { live?: Partial<LiveAlertSettings> }).live;
  return {
    version: 2,
    live: {
      system: readBool(live?.system, defaults.live.system),
      toast: readBool(live?.toast, defaults.live.toast),
      sound: readBool(live?.sound, defaults.live.sound),
    },
    rules,
    mutedEntities: Array.isArray(raw.mutedEntities) ? raw.mutedEntities.slice(0, 200) : [],
    mutedActors: Array.isArray(raw.mutedActors) ? raw.mutedActors.slice(0, 200) : [],
  };
}

export function isMuteActive(until: string | null, now: Date = new Date()): boolean {
  return !until || Date.parse(until) > now.getTime();
}

export interface AlertFeedResult {
  /** التنبيهات المرئية بعد القواعد والكتم */
  alerts: AdminAlert[];
  /** ما يظهر على الجرس (القواعد المعدودة وغير المقروءة) */
  unread: number;
  /** عدد ما أخفته القواعد المعطّلة */
  hiddenByRules: number;
  /** عدد ما أخفاه الكتم المؤقت أو الدائم */
  muted: number;
}

/**
 * يطبّق إعدادات المدير على قائمة التنبيهات.
 * الكتم عرضٌ فقط — لا يحذف أي حدث من قاعدة البيانات، فيبقى السجل كاملاً للمراجعة.
 */
export function applyAlertSettings(
  alerts: AdminAlert[],
  settings: AlertSettings,
  seenAt: string | null,
  now: Date = new Date(),
): AlertFeedResult {
  const seen = seenAt ? Date.parse(seenAt) : 0;
  const mutedEntityIds = new Set(
    settings.mutedEntities.filter((m) => isMuteActive(m.until, now)).map((m) => m.id),
  );
  const mutedActorIds = new Set(
    settings.mutedActors.filter((m) => isMuteActive(m.until, now)).map((m) => m.id),
  );

  const result: AlertFeedResult = { alerts: [], unread: 0, hiddenByRules: 0, muted: 0 };
  for (const alert of alerts) {
    const rule = settings.rules[alert.rule] ?? { enabled: true, badge: true };
    if (!rule.enabled) {
      result.hiddenByRules += 1;
      continue;
    }
    const isMuted =
      (!!alert.entityId && mutedEntityIds.has(alert.entityId)) ||
      (!!alert.actorId && mutedActorIds.has(alert.actorId));
    if (isMuted) {
      result.muted += 1;
      continue;
    }
    result.alerts.push(alert);
    if (rule.badge && Date.parse(alert.eventAt) > seen) result.unread += 1;
  }
  return result;
}

/** مدة كتم جاهزة: ساعة/يوم/أسبوع أو دائم (null). */
export const muteDurations: { key: string; label: string; hours: number | null }[] = [
  { key: 'hour', label: 'ساعة', hours: 1 },
  { key: 'day', label: 'يوم', hours: 24 },
  { key: 'week', label: 'أسبوع', hours: 24 * 7 },
  { key: 'forever', label: 'دائماً', hours: null },
];

export function muteUntil(hours: number | null, now: Date = new Date()): string | null {
  return hours === null ? null : new Date(now.getTime() + hours * 60 * 60 * 1000).toISOString();
}

export const severityLabels: Record<AlertSeverity, string> = {
  critical: 'حرج',
  warning: 'تحذير',
  info: 'للعلم',
};

export const severityTones: Record<AlertSeverity, 'error' | 'warning' | 'neutral'> = {
  critical: 'error',
  warning: 'warning',
  info: 'neutral',
};

/** ترتيب الأهمية: الحرج يتقدّم على التحذير فما هو للعلم. */
const severityRank: Record<AlertSeverity, number> = { critical: 2, warning: 1, info: 0 };

// ─────────────── وصف التنبيه للإشعار اللحظي ───────────────

export interface AlertNotificationCopy {
  title: string;
  body: string;
  /** وسم يجمع عدة إشعارات متتالية في بطاقة واحدة بدل تكديس الإشعارات */
  tag: string;
  severity: AlertSeverity;
}

/**
 * يبني نص إشعار النظام من التنبيهات الواردة حديثاً.
 * حدث واحد ⇒ تفاصيله كاملة، وعدة أحداث ⇒ ملخّص مع ذكر الأهم.
 */
export function describeAlerts(alerts: AdminAlert[], maxBody = 180): AlertNotificationCopy {
  if (alerts.length === 0) {
    return { title: 'متجر تراك', body: 'لا توجد تنبيهات جديدة', tag: 'mt-alerts', severity: 'info' };
  }

  // الأهم أولاً: الحرج ثم التحذير ثم ما هو للعلم
  const ordered = [...alerts].sort((a, b) => severityRank[b.severity] - severityRank[a.severity]);
  const top = ordered[0];
  const first = top.title || top.entityName;

  if (alerts.length === 1) {
    const detail = [top.detail, top.actorName].filter(Boolean).join(' — ');
    return {
      title: first,
      body: detail.slice(0, maxBody),
      tag: `mt-alert-${top.id}`,
      severity: top.severity,
    };
  }

  const critical = alerts.filter((a) => a.severity === 'critical').length;
  const title = critical > 0 ? `تنبيهات جديدة — ${critical} حرج` : 'تنبيهات جديدة';
  const count = countText(alerts.length, 'تنبيه واحد', 'تنبيهان', 'تنبيهات', 'تنبيهاً', 'تنبيه');
  const body = [count, first].filter(Boolean).join(' • ');
  return {
    title,
    body: body.slice(0, maxBody),
    tag: 'mt-alerts-batch',
    severity: top.severity,
  };
}

/**
 * يستخرج التنبيهات التي لم تكن معروفة سابقاً بالترتيب.
 * يُستخدم لمتابعة «ما وصل حديثاً» فقط — أول تحميل يجب ألا يُعلن عن كل الأقدم.
 */
export function diffNewAlerts(current: AdminAlert[], known: ReadonlySet<string> | null): AdminAlert[] {
  if (known === null) return [];
  return current.filter((alert) => !known.has(alert.id));
}

/** أكثر تنبيه خطورة ضمن قائمة — لتلوين الإشعار وصوت التنبيه. */
export function topSeverity(alerts: AdminAlert[]): AlertSeverity {
  let top: AlertSeverity = 'info';
  for (const alert of alerts) {
    if (severityRank[alert.severity] > severityRank[top]) top = alert.severity;
  }
  return top;
}

// ─────────────── قواعد التصنيف (دوال خالصة قابلة للفحص) ───────────────

/**
 * درجة خطورة الحدث: الحذف وتغيّر السعر حرج، أي تعديل تحذير، والإضافة للعلم.
 */
export function alertSeverity(action: ActivityAction, priceChanged: boolean): AlertSeverity {
  if (action === 'deleted') return 'critical';
  if (priceChanged) return 'critical';
  if (action === 'updated') return 'warning';
  return 'info';
}

/** أسعار منتج لحظة حدث واحد. */
export interface PriceSnapshot {
  /** عمود السعر كما هو في اللقطة (0 = بلا سعر). */
  price: number;
  currency: string;
  /** بصمة السعات الإضافية القديمة (price_options): أي تغيير في سعة أو وحدة أو سعر يغيّرها. */
  capacities: string;
  /** سعر كل صنف في options بمفتاحه (0 = بلا سعر). فارغة لما حُفظ قبل الأصناف. */
  optionPrices: Map<string, number>;
  /** كل الأسعار المختلفة فوق الصفر، كُتبت بالشكل القديم أو كأصناف. */
  prices: Set<number>;
}

function priceOf(details: unknown): PriceSnapshot | null {
  const row = readEventDetails(details);
  const price = Number(row['price']);
  if (!Number.isFinite(price)) return null;

  const capacities = (Array.isArray(row['price_options']) ? row['price_options'] : []).map((o) => ({
    unitValue: Number(o?.unit_value),
    unit: String(o?.unit ?? ''),
    price: Number(o?.price),
  }));
  const optionPrices = new Map(parseOptions(row['options']).map((o) => [o.key, o.price ?? 0]));
  const prices = optionPrices.size > 0 ? [...optionPrices.values()] : [price, ...capacities.map((c) => c.price)];

  return {
    price,
    currency: typeof row['currency'] === 'string' ? row['currency'] : 'SYP',
    capacities: capacities.map((c) => `${c.unitValue}|${c.unit}|${c.price}`).sort().join(';'),
    optionPrices,
    prices: new Set(prices.filter((p) => p > 0)),
  };
}

function priceChangeText(previous: PriceSnapshot, from: number, current: PriceSnapshot, to: number): string {
  const text = (price: number, currency: string) => (price > 0 ? formatPrice(price, currency) : 'بلا سعر');
  return `تغيّر السعر من ${text(from, previous.currency)} إلى ${text(to, current.currency)}`;
}

/** وصف تغيّر السعر بين لقطتين متتاليتين، أو null إن لم يتغيّر. */
function priceChange(previous: PriceSnapshot, current: PriceSnapshot): string | null {
  if (previous.optionPrices.size === 0 && current.optionPrices.size === 0) {
    if (current.price !== previous.price) return priceChangeText(previous, previous.price, current, current.price);
    return current.capacities === previous.capacities ? null : 'تغيّرت أسعار الأصناف';
  }

  // الحفظ الأول بالنموذج الجديد ينقل السعر والسعات إلى أصناف بالأسعار نفسها، وعمود السعر
  // يصبح 0 متى بقي صنف بلا سعر؛ لذلك تُقارن أسعار الأصناف لا شكل تخزينها ولا ذلك العمود.
  const sameOptions = [...current.optionPrices].every(
    ([key, price]) => (previous.optionPrices.get(key) ?? price) === price,
  );
  const samePrices =
    current.prices.size === previous.prices.size && [...current.prices].every((p) => previous.prices.has(p));
  if (sameOptions && samePrices) return null;

  // سعر المنتج كما يظهر في القوائم: أقل سعر بين أصنافه
  const lowest = (snapshot: PriceSnapshot) => (snapshot.prices.size > 0 ? Math.min(...snapshot.prices) : 0);
  const [from, to] = [lowest(previous), lowest(current)];
  return from === to ? 'تغيّرت أسعار الأصناف' : priceChangeText(previous, from, current, to);
}

interface EventLike {
  id: string;
  entity_id?: string | null;
  event_at: string;
}

export type PriceHistoryRow = { entity_id?: string | null; event_at: string; details?: EventDetails };

/**
 * يحدّد لكل حدث «السعر السابق» لنفس المنتج من اللقطة السابقة مباشرة.
 * اللقطة الكاملة في details لا تقول أي حقل تغيّر، لذا المقارنة بين لقطتين متتاليتين
 * هي الطريقة الدقيقة المتاحة بلا أي تغيير على قاعدة البيانات.
 */
export function previousPricesByEvent(
  current: EventLike[],
  history: PriceHistoryRow[],
): Record<string, PriceSnapshot | undefined> {
  const byEntity = new Map<string, { eventAt: string; snapshot: PriceSnapshot }[]>();
  for (const row of history) {
    if (!row.entity_id) continue;
    const snapshot = priceOf(row.details);
    if (!snapshot) continue;
    const list = byEntity.get(row.entity_id) ?? [];
    list.push({ eventAt: row.event_at, snapshot });
    byEntity.set(row.entity_id, list);
  }

  const result: Record<string, PriceSnapshot | undefined> = {};
  for (const row of current) {
    if (!row.entity_id) continue;
    let previous: { eventAt: string; snapshot: PriceSnapshot } | undefined;
    for (const item of byEntity.get(row.entity_id) ?? []) {
      if (item.eventAt < row.event_at && (!previous || item.eventAt > previous.eventAt)) previous = item;
    }
    if (previous) result[row.id] = previous.snapshot;
  }
  return result;
}

export interface AlertEventRow {
  id: string;
  actor_id?: string | null;
  actor_role?: string | null;
  event_action: ActivityAction;
  entity_type: ActivityEntityType;
  entity_id?: string | null;
  entity_name?: string | null;
  event_at: string;
  details?: EventDetails;
}

export interface AlertActor {
  fullName: string;
  role?: string;
}

/** يحوّل صفوف activity_events إلى تنبيهات مصنّفة بالخطورة مع اسم الفاعل. */
export function buildAlerts(
  rows: AlertEventRow[],
  opts: {
    actors?: Map<string, AlertActor>;
    previousPrices?: Record<string, PriceSnapshot | undefined>;
  } = {},
): AdminAlert[] {
  const actors = opts.actors ?? new Map<string, AlertActor>();
  const previousPrices = opts.previousPrices ?? {};
  // آخر حدث على الكيان يقول أهو محذوف: ما سبق الحذف يُقرأ معه، وما استُعيد بعده ليس محذوفاً
  const newest = new Map<string, AlertEventRow>();
  for (const row of rows) {
    const known = row.entity_id ? newest.get(row.entity_id) : row;
    if (row.entity_id && (!known || Date.parse(row.event_at) > Date.parse(known.event_at))) newest.set(row.entity_id, row);
  }

  return rows.map((row) => {
    const event = {
      action: row.event_action,
      entityType: row.entity_type,
      entityName: row.entity_name ?? undefined,
      details: row.details,
    };
    const details = readEventDetails(row.details);
    const previous = previousPrices[row.id];
    const currentPrice =
      row.event_action === 'updated' && row.entity_type === 'product' ? priceOf(row.details) : null;
    const priceDetail = previous && currentPrice ? priceChange(previous, currentPrice) : null;
    const priceChanged = priceDetail !== null;
    const actor = row.actor_id ? actors.get(row.actor_id) : undefined;

    return {
      ...(isCategoryMapping(details) && { isCategoryMapping: true }),
      id: row.id,
      severity: alertSeverity(row.event_action, priceChanged),
      rule: alertRuleKey(row.event_action, row.entity_type, priceChanged),
      action: row.event_action,
      entityType: row.entity_type,
      entityId: row.entity_id ?? undefined,
      entityName: eventName(event),
      deleted: row.event_action === 'deleted' || (!!row.entity_id && newest.get(row.entity_id)?.event_action === 'deleted'),
      storeId: typeof details['store_id'] === 'string' ? details['store_id'] : undefined,
      actorId: row.actor_id ?? undefined,
      actorName: actor?.fullName ?? 'مستخدم غير معروف',
      actorRole: row.actor_role ?? actor?.role,
      eventAt: row.event_at,
      title: eventPhrase(event),
      detail: priceDetail ?? eventBriefDetail(row.details, row.entity_type),
    };
  });
}

// ─────────────── جلب التنبيهات ───────────────

export interface FetchAlertsOptions {
  /** عدد الأيام التي تُقرأ للخلف */
  days?: number;
  limit?: number;
  /** false لمن يعدّ الأحداث ولا يعرض تغيّر السعر، فلا يُنزَّل سجل المنتجات. */
  prices?: boolean;
}

/** أوسع نافذة بحث عن اللقطة السابقة لمنتج، لتبقى مقارنة السعر دقيقة. */
const PRICE_HISTORY_DAYS = 180;
const HISTORY_ROWS = 1000;
/** المعرّفات تُكتب في رابط الطلب، فتُقسَّم دفعات تبقيه ضمن حدود الخادم. */
const IDS_PER_REQUEST = 80;

function chunkIds(ids: Iterable<string>): string[][] {
  const all = [...new Set(ids)];
  return Array.from({ length: Math.ceil(all.length / IDS_PER_REQUEST) }, (_, i) =>
    all.slice(i * IDS_PER_REQUEST, (i + 1) * IDS_PER_REQUEST),
  );
}

/** أسماء الفاعلين. التنبيهات تُعرض حتى لو تعذّر جلب بعضها. */
async function fetchActors(ids: Iterable<string>): Promise<Map<string, AlertActor>> {
  const pages = await Promise.all(
    chunkIds(ids).map((chunk) => supabase.from('profiles').select('id, full_name, role').in('id', chunk)),
  );
  const people = pages.flatMap(({ data }) => (data ?? []) as Row[]);
  return new Map(people.map((p) => [p.id, { fullName: p.full_name ?? '', role: p.role ?? undefined }]));
}

/** ما قبل الحدث لا يتغيّر بعد وقوعه، فلا يُعاد تنزيل السجل مع كل استطلاع (كل دقيقة تقريباً). */
const knownPrices = new Map<string, PriceSnapshot | undefined>();

/** سعر كل منتج معدَّل قبل تعديله، من لقطاته منذ since. ما تعذّر جلبه يبقى تعديلاً عادياً حتى القراءة التالية. */
async function fetchPreviousPrices(
  rows: AlertEventRow[],
  since: Date,
): Promise<Record<string, PriceSnapshot | undefined>> {
  const edits = rows.filter((r) => r.entity_type === 'product' && r.event_action === 'updated' && r.entity_id);
  const unknown = edits.filter((r) => !knownPrices.has(r.id));
  await Promise.all(
    chunkIds(unknown.map((r) => r.entity_id!)).map(async (chunk) => {
      const { data } = await supabase
        .from('activity_events')
        .select('entity_id, event_at, details')
        .eq('entity_type', 'product')
        .in('entity_id', chunk)
        .gte('event_at', since.toISOString())
        // الأحدث أولاً: عند بلوغ السقف تسقط اللقطات الأبعد عن الأحداث
        .order('event_at', { ascending: false })
        .limit(HISTORY_ROWS);
      if (!data) return;
      const previous = previousPricesByEvent(unknown, data as PriceHistoryRow[]);
      for (const r of unknown) if (chunk.includes(r.entity_id!)) knownPrices.set(r.id, previous[r.id]);
    }),
  );
  return Object.fromEntries(edits.map((r) => [r.id, knownPrices.get(r.id)]));
}

export interface AlertsFetchResult {
  alerts: AdminAlert[];
  /** true عندما تجاوز عدد الأحداث النافذة المطلوبة — أي أن الأقدم غير معروضة */
  truncated: boolean;
}

export async function fetchAdminAlertsResult(opts: FetchAlertsOptions = {}): Promise<AlertsFetchResult> {
  const days = opts.days ?? 30;
  const limit = opts.limit ?? 80;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const { data, error } = await supabase
    .from('activity_events')
    .select('id, actor_id, actor_role, event_action, entity_type, entity_id, entity_name, event_at, details')
    .gte('event_at', since.toISOString())
    .order('event_at', { ascending: false })
    .limit(limit + 1);
  if (error) throw translateError(error);

  const fetched = (data ?? []) as AlertEventRow[];
  const truncated = fetched.length > limit;
  const rows = truncated ? fetched.slice(0, limit) : fetched;

  const actorIds = rows.flatMap((r) => r.actor_id ?? []);
  const historySince = new Date(since.getTime() - PRICE_HISTORY_DAYS * 24 * 60 * 60 * 1000);
  const [actors, previousPrices] = await Promise.all([
    fetchActors(actorIds),
    opts.prices === false ? {} : fetchPreviousPrices(rows, historySince),
  ]);

  return { alerts: buildAlerts(rows, { actors, previousPrices }), truncated };
}

// ─────────────── تصدير وطباعة التقرير ───────────────

function timeLabel(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** صف تفصيلي واحد لكل حدث (لا يُدمج المتقارب هنا — التصدير سجل تدقيقي كامل). */
export function alertsToCsv(alerts: AdminAlert[]): string {
  const header = [
    'الأسبوع',
    'التاريخ',
    'الوقت',
    'درجة الأهمية',
    'الإجراء',
    'النوع',
    'الاسم',
    'المستخدم',
    'الدور',
    'التفصيل',
  ];

  const rows = alerts.map((alert) => {
    const date = new Date(alert.eventAt);
    const detail = [alert.detail, ...(alert.extraDetails ?? [])].filter(Boolean).join(' • ');
    return csvRow([
      weekLabelFor(date),
      `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`,
      timeLabel(date),
      severityLabels[alert.severity],
      actionLabel(alert.action),
      entityLabel(alert.entityType),
      alert.entityName,
      alert.actorNames?.length ? alert.actorNames.join('، ') : alert.actorName,
      alert.actorRole ? (roleLabels[alert.actorRole] ?? alert.actorRole) : '',
      detail,
    ]);
  });

  return [csvRow(header), ...rows].join('\r\n');
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** اسم ملف آمن بالتاريخ (بون Latin لتفادي مشاكل الترميز في التنزيل). */
export function archiveFileName(extension: string, now: Date = new Date()): string {
  return `metjar-track-alerts-${localDate(now)}.${extension}`;
}

const severityColors: Record<AlertSeverity, string> = {
  critical: '#c0392b',
  warning: '#b7791f',
  info: '#555',
};

/**
 * يبني مستند تقرير أسبوعي جاهزاً للطباعة أو للحفظ PDF.
 * مبنيّ كـ HTML مستقل بأنماط داخلية حتى تخرج الطبعة نظيفة بلا واجهة التطبيق.
 */
export function buildArchiveReportHtml(
  weeks: WeeklyArchive[],
  opts: { generatedAt?: Date; title?: string } = {},
): string {
  const generatedAt = opts.generatedAt ?? new Date();
  const title = opts.title ?? 'تقرير التنبيهات الأسبوعي';
  const visible = weeks.filter((week) => week.total > 0);

  const totals = weeks.reduce(
    (acc, week) => ({
      total: acc.total + week.total,
      critical: acc.critical + week.critical,
      warning: acc.warning + week.warning,
      info: acc.info + week.info,
    }),
    { total: 0, critical: 0, warning: 0, info: 0 },
  );

  const weekSections = visible
    .map((week) => {
      const rows = week.alerts
        .map((alert) => {
          const date = new Date(alert.eventAt);
          const detail = [alert.detail, ...(alert.extraDetails ?? [])].filter(Boolean).join(' • ');
          return `
            <tr>
              <td class="nowrap">${escapeHtml(`${date.getMonth() + 1}/${date.getDate()}`)} ${escapeHtml(timeLabel(date))}</td>
              <td class="sev" style="color:${severityColors[alert.severity]}">${escapeHtml(severityLabels[alert.severity])}</td>
              <td>${escapeHtml(alert.title)}</td>
              <td>${escapeHtml(detail)}</td>
              <td class="nowrap">${escapeHtml(alert.actorNames?.length ? alert.actorNames.join('، ') : alert.actorName)}</td>
            </tr>`;
        })
        .join('');

      return `
        <section>
          <h2>الأسبوع ${escapeHtml(week.label)}</h2>
          <p class="stats">
            ${eventsText(week.total)} • حرج ${week.critical} • تحذير ${week.warning} • للعلم ${week.info}
            ${week.entityCount ? ` • العناصر المتأثرة: ${week.entityCount}` : ''}
            ${week.topActors.length ? ` • الأكثر نشاطاً: ${escapeHtml(week.topActors.map((a) => `${a.name} (${a.count})`).join(', '))}` : ''}
          </p>
          <table>
            <thead>
              <tr><th>الوقت</th><th>درجة الأهمية</th><th>الحدث</th><th>التفصيل</th><th>المستخدم</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </section>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #1c1c1c; margin: 0; font-size: 12px; }
  header { border-bottom: 2px solid #984399; padding-bottom: 8px; margin-bottom: 14px; }
  header h1 { margin: 0; font-size: 18px; color: #984399; }
  header p { margin: 4px 0 0; color: #666; font-size: 11px; }
  .summary { display: flex; gap: 14px; flex-wrap: wrap; margin-bottom: 16px; font-size: 11.5px; }
  .summary span { background: #f4eef6; border: 1px solid #e2d3e7; border-radius: 6px; padding: 4px 9px; }
  section { margin-bottom: 18px; page-break-inside: avoid; }
  h2 { font-size: 13.5px; margin: 0 0 4px; color: #4a2a52; }
  .stats { margin: 0 0 6px; color: #666; font-size: 10.5px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #ddd; padding: 4px 6px; text-align: right; vertical-align: top; }
  th { background: #f7f4f8; font-size: 10.5px; }
  td { font-size: 10.5px; }
  .nowrap { white-space: nowrap; }
  .sev { font-weight: 700; white-space: nowrap; }
  footer { margin-top: 16px; border-top: 1px solid #ddd; padding-top: 6px; color: #888; font-size: 10px; }
</style>
</head>
<body>
  <header>
    <h1>${escapeHtml(title)}</h1>
    <p>متجر تراك${weeks.length > 1 ? ` • آخر ${weeks.length} أسابيع` : ''} • أُنشئ في ${escapeHtml(`${generatedAt.getFullYear()}/${generatedAt.getMonth() + 1}/${generatedAt.getDate()} ${timeLabel(generatedAt)}`)}</p>
  </header>
  <div class="summary">
    <span>إجمالي الأحداث: ${totals.total}</span>
    <span>حرج: ${totals.critical}</span>
    <span>تحذير: ${totals.warning}</span>
    <span>للعلم: ${totals.info}</span>
  </div>
  ${weekSections || '<p>لا توجد أحداث في الفترة المحددة.</p>'}
  <footer>هذا التقرير مُشتق من سجل النشاطات (activity_events) ولا يُعدّل فيه.</footer>
</body>
</html>`;
}

// ─────────────── دمج الأحداث المتقاربة ───────────────

/** المدة التي تُدمج خلالها تعديلات نفس الكيان في تنبيه واحد. */
const ALERT_GROUP_WINDOW_MINUTES = 60;

/**
 * يدمج تعديلات نفس الكيان المتقاربة زمنياً في تنبيه واحد مع ملخص،
 * فيتحوّل عشرون تعديلاً على منتج واحد خلال ساعة إلى سطر واحد قابل للقراءة.
 * alerts من الأحدث إلى الأقدم. الحذف والإضافة لا يُدمجان أبداً — كل حذف حدث مستقل يستحق تنبيهاً خاصاً.
 */
export function groupNearbyAlerts(
  alerts: AdminAlert[],
  opts: { windowMinutes?: number } = {},
): AdminAlert[] {
  const windowMs = (opts.windowMinutes ?? ALERT_GROUP_WINDOW_MINUTES) * 60 * 1000;
  const groups: AdminAlert[] = [];
  // آخر مجموعة لكل كيان: موضعها ووقت أقدم حدث فيها. نمدّد المجموعة ما دامت كل خطوة قريبة من
  // سابقتها، فلا تُدمج تعديلات كثيرة متباعدة يجمعها كيان واحد (مثل تعديلات على مدار يوم كامل).
  const latest = new Map<string, { position: number; oldest: number }>();

  for (const alert of alerts) {
    if (alert.action !== 'updated' || !alert.entityId) {
      groups.push(alert);
      continue;
    }

    const key = `${alert.entityType}:${alert.entityId}`;
    const at = Date.parse(alert.eventAt);
    const open = latest.get(key);
    if (!open || open.oldest - at > windowMs) {
      latest.set(key, { position: groups.length, oldest: at });
      groups.push(alert);
      continue;
    }

    open.oldest = at;
    const group = groups[open.position];
    const count = (group.count ?? 1) + 1;
    const actorNames = [...new Set([...(group.actorNames ?? [group.actorName]), alert.actorName])];
    // الأهم في المجموعة يحدّد تصنيفها وتفصيلها الأساسي (تغيّر السعر يتقدّم على تعديل الوصف)
    const promoted = severityRank[alert.severity] > severityRank[group.severity];
    const detail = promoted ? alert.detail : group.detail;
    const name = alert.entityName || group.entityName;
    const extraDetails = [group.detail, ...(group.extraDetails ?? []), alert.detail]
      .filter((text, index, list) => !!text && text !== detail && list.indexOf(text) === index)
      .slice(0, 3);

    const isMapping = !!group.isCategoryMapping && !!alert.isCategoryMapping;
    const updates = countText(count, 'تعديل واحد', 'تعديلان', 'تعديلات', 'تعديلاً', 'تعديل');
    groups[open.position] = {
      ...group,
      severity: promoted ? alert.severity : group.severity,
      detail,
      title: isMapping ? group.title : `${updates} على ${entityLabel(alert.entityType)}${name ? ` «${name}»` : ''}`,
      isCategoryMapping: isMapping,
      count,
      extraDetails,
      actorNames,
    };
  }

  return groups;
}

// ─────────────── الأرشيف الأسبوعي ───────────────

export interface WeeklyArchive {
  key: string;
  label: string;
  start: string;
  end: string;
  total: number;
  critical: number;
  warning: number;
  info: number;
  entityCount: number;
  topActors: { name: string; count: number }[];
  alerts: AdminAlert[];
  /** تنبيهات الأسبوع بعد دمج المتقارب */
  groupedAlerts: AdminAlert[];
}

function startOfDay(date: Date): Date {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

/** بداية الأسبوع (الأحد). */
export function startOfWeek(date: Date): Date {
  const start = startOfDay(date);
  start.setDate(start.getDate() - start.getDay());
  return start;
}

function shortDate(date: Date): string {
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** وسم أسبوع أي تاريخ بالشكل «20/09 – 26/09» (يُستخدم في الأرشيف وفي التصدير). */
export function weekLabelFor(date: Date): string {
  const start = startOfWeek(date);
  const end = new Date(start.getTime() + 6 * 24 * 60 * 60 * 1000);
  return `${shortDate(start)} – ${shortDate(end)}`;
}

/** يبني أرشيفاً لأحدث عدة أسابيع: إحصاءات وأبرز الفاعلين وأحداث كل أسبوع. */
export function buildWeeklyArchive(
  alerts: AdminAlert[],
  opts: { weeks?: number; now?: Date; groupWindowMinutes?: number } = {},
): WeeklyArchive[] {
  const weeks = opts.weeks ?? 8;
  const currentWeekStart = startOfWeek(opts.now ?? new Date());

  const buckets: WeeklyArchive[] = [];
  for (let i = 0; i < weeks; i++) {
    const start = new Date(currentWeekStart.getTime() - i * 7 * 24 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
    buckets.push({
      key: localDate(start),
      label: weekLabelFor(start),
      start: start.toISOString(),
      end: end.toISOString(),
      total: 0,
      critical: 0,
      warning: 0,
      info: 0,
      entityCount: 0,
      topActors: [],
      alerts: [],
      groupedAlerts: [],
    });
  }

  const rangeStart = Date.parse(buckets[buckets.length - 1].start);
  for (const alert of alerts) {
    const at = Date.parse(alert.eventAt);
    if (!Number.isFinite(at) || at < rangeStart) continue;
    const bucket = buckets.find((b) => at >= Date.parse(b.start) && at < Date.parse(b.end));
    if (!bucket) continue;
    bucket.alerts.push(alert);
    bucket.total += 1;
    bucket[alert.severity] += 1;
  }

  for (const bucket of buckets) computeWeekStats(bucket, bucket.alerts);

  return buckets;
}

/** يحسب إحصاءات أسبوع من قائمة أحداثه (يُستخدم في البناء وبعد تطبيق الإعدادات). */
function computeWeekStats(week: WeeklyArchive, alerts: AdminAlert[]): void {
  week.alerts = alerts;
  week.total = alerts.length;
  week.critical = alerts.filter((a) => a.severity === 'critical').length;
  week.warning = alerts.filter((a) => a.severity === 'warning').length;
  week.info = alerts.filter((a) => a.severity === 'info').length;
  week.entityCount = new Set(alerts.map((a) => `${a.entityType}:${a.entityId ?? a.entityName}`)).size;

  const actorCounts = new Map<string, number>();
  for (const alert of alerts) {
    actorCounts.set(alert.actorName, (actorCounts.get(alert.actorName) ?? 0) + 1);
  }
  week.topActors = [...actorCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  week.groupedAlerts = groupNearbyAlerts(alerts);
}

/**
 * يطبّق قواعد المدير وكتمه على أرشيف كامل، فتبقى الإحصاءات مطابقة لما يراه فعلاً.
 * الكتم عرضٌ فقط — البيانات لا تُحذف من السجل.
 */
export function applySettingsToArchive(
  weeks: WeeklyArchive[],
  settings: AlertSettings,
  now: Date = new Date(),
): WeeklyArchive[] {
  return weeks.map((week) => {
    const visible = applyAlertSettings(week.alerts, settings, null, now).alerts;
    const next: WeeklyArchive = { ...week };
    computeWeekStats(next, visible);
    return next;
  });
}

// ─────────────── التقارير الأسبوعية المحفوظة ───────────────

/** تقرير أسبوعي أنشأته الدالة المجدولة وحفظته في weekly_reports. */
export interface WeeklyReport {
  id: string;
  weekStart: string;
  weekEnd: string;
  label: string;
  total: number;
  critical: number;
  warning: number;
  info: number;
  html: string;
  generatedAt: string;
}

/** رموز «الجدول غير موجود» من PostgREST ومن Postgres. */
const MISSING_TABLE_CODES = ['PGRST205', '42P01'];

/**
 * يقرأ التقارير المحفوظة (المديرون فقط بحسب سياسة RLS).
 * إن لم يُهيأ الجدول بعد تُعاد قائمة فارغة، وأي فشل آخر خطأ يُعرض.
 */
export async function fetchWeeklyReports(limit = 12): Promise<WeeklyReport[]> {
  const { data, error } = await supabase
    .from('weekly_reports')
    .select('id, week_start, week_end, label, total, critical, warning, info, html, generated_at')
    .order('week_start', { ascending: false })
    .limit(limit);
  if (error) {
    if (MISSING_TABLE_CODES.includes(error.code)) return [];
    throw translateError(error);
  }

  return ((data ?? []) as Row[]).map((row) => ({
    id: row.id,
    weekStart: row.week_start,
    weekEnd: row.week_end,
    label: row.label ?? '',
    total: Number(row.total ?? 0),
    critical: Number(row.critical ?? 0),
    warning: Number(row.warning ?? 0),
    info: Number(row.info ?? 0),
    html: String(row.html ?? ''),
    generatedAt: row.generated_at,
  }));
}

// ─────────────── التحديث اللحظي ───────────────

let channelSequence = 0;

/**
 * يشترك في إضافة صفوف جديدة إلى activity_events.
 * اسم قناة فريد لكل اشتراك لتفادي خطأ supabase عند إعادة الاشتراك (StrictMode).
 * ملاحظة: يتطلب أن يكون الجدول مضافاً إلى منشور realtime في Supabase،
 * وإلا فلن يصل أي حدث (تُبقى الفترة الاحتياطية للتحقق الدوري في الواجهة).
 */
export function subscribeToAlerts(onInsert: () => void): () => void {
  channelSequence += 1;
  let disposed = false;
  const channel = supabase
    .channel(`alerts-${channelSequence}-${Date.now()}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'activity_events' },
      () => {
        if (!disposed) onInsert();
      },
    )
    .subscribe();

  return () => {
    disposed = true;
    supabase.removeChannel(channel);
  };
}
