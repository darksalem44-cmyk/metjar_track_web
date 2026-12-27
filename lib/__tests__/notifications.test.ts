import { describe, expect, it, vi } from 'vitest';
import {
  alertRuleKey,
  alertSeverity,
  alertsToCsv,
  applyAlertSettings,
  archiveFileName,
  buildAlerts,
  buildWeeklyArchive,
  defaultAlertSettings,
  describeAlerts,
  diffNewAlerts,
  groupNearbyAlerts,
  isMuteActive,
  normalizeAlertSettings,
  previousPricesByEvent,
  startOfWeek,
  topSeverity,
  weekLabelFor,
  type AlertEventRow,
  type AlertRuleKey,
  type AlertSettings,
} from '@/lib/notifications';
import { legacyColumns, newOption, serialiseOptions } from '@/lib/trendsy/options';
import { emptyLabels } from '@/lib/trendsy/reference';
import type { EventDetails, ProductOption } from '@/lib/types';
import { alert, NOW } from './helpers/alerts';

vi.mock('@/lib/supabase', () => import('./helpers/supabase'));

const LONG_AGO = '2020-01-01T00:00:00Z';
const defaults = defaultAlertSettings();
const ahmadMuted: AlertSettings = { ...defaults, mutedActors: [{ id: 'u1', name: 'أحمد', until: null }] };

function withRule(key: AlertRuleKey, rule: { enabled: boolean; badge: boolean }): AlertSettings {
  return { ...defaults, rules: { ...defaults.rules, [key]: rule } };
}

/** إعدادات كما تعود من التخزين: شكلها غير مضمون. */
function normalizeStored(raw: unknown): AlertSettings {
  return normalizeAlertSettings(raw as Partial<AlertSettings>);
}

describe('الخطورة والقاعدة', () => {
  it.each([
    ['حذف', 'deleted', false, 'critical'],
    ['سعر', 'updated', true, 'critical'],
    ['تعديل', 'updated', false, 'warning'],
    ['إضافة', 'created', false, 'info'],
  ] as const)('severity %s', (_name, action, priceChanged, expected) => {
    expect(alertSeverity(action, priceChanged)).toBe(expected);
  });

  it.each([
    ['إضافة', 'created', 'store', false, 'entity_created'],
    ['حذف متجر', 'deleted', 'store', false, 'store_deleted'],
    ['حذف فرع', 'deleted', 'branch', false, 'branch_deleted'],
    ['حذف منتج', 'deleted', 'product', false, 'product_deleted'],
    ['تغير سعر', 'updated', 'product', true, 'product_price_changed'],
    ['تعديل عام', 'updated', 'store', false, 'entity_updated'],
  ] as const)('rule %s', (_name, action, entityType, priceChanged, expected) => {
    expect(alertRuleKey(action, entityType, priceChanged)).toBe(expected);
  });
});

describe('إعدادات التنبيه', () => {
  it('الافتراضي: الإضافة لا تُحصى والحذف يُحصى، والإشعار اللحظي كله مفعّل', () => {
    expect(defaults.rules.entity_created.badge).toBe(false);
    expect(defaults.rules.store_deleted.badge).toBe(true);
    expect(defaults.live).toEqual({ system: true, toast: true, sound: true });
  });

  it('normalize يعطّل القاعدة المخزّنة ويملأ الباقي', () => {
    const settings = normalizeStored({ rules: { entity_created: { enabled: false } } });
    expect(settings.rules).toEqual({ ...defaults.rules, entity_created: { enabled: false, badge: false } });
    expect(settings.version).toBe(2);
  });

  it('normalize لا يقلب badge الناقص إلى true', () => {
    const settings = normalizeStored({ rules: { entity_created: { enabled: true } } });
    expect(settings.rules.entity_created.badge).toBe(false);
  });

  it('normalize يحترم badge المخزّن true', () => {
    const settings = normalizeStored({ rules: { entity_created: { enabled: true, badge: true } } });
    expect(settings.rules.entity_created.badge).toBe(true);
  });

  it('normalize يصلح المصفوفة', () => {
    expect(normalizeStored({ mutedEntities: 'not-array' }).mutedEntities).toEqual([]);
  });

  it('normalize null', () => {
    expect(normalizeAlertSettings(null)).toEqual(defaults);
  });

  it('normalize live: المخزّن يُحترم والناقص افتراضي', () => {
    expect(normalizeStored({ live: { system: false } }).live).toEqual({ system: false, toast: true, sound: true });
  });

  it('normalize live القيم الغريبة تُردّ إلى الافتراضي', () => {
    expect(normalizeStored({ live: { toast: 'yes' } }).live.toast).toBe(true);
  });

  it('normalize إعداد قديم بلا version ولا live يهاجر إلى الإصدار 2', () => {
    expect(normalizeStored({ rules: {} })).toEqual(defaults);
  });

  it.each([
    ['دائم', null, true],
    ['مستقبل', '2027-01-01T00:00:00Z', true],
    ['منقضٍ', LONG_AGO, false],
  ])('isMuteActive %s', (_name, until, expected) => {
    expect(isMuteActive(until, NOW)).toBe(expected);
  });
});

describe('applyAlertSettings', () => {
  it('يعرض الاثنين، والإضافة لا تُحصى على الجرس', () => {
    const feed = applyAlertSettings(
      [alert(), alert({ id: 'a2', rule: 'store_deleted', action: 'deleted', severity: 'critical' })],
      defaults,
      '2026-09-01T00:00:00Z',
      NOW,
    );
    expect(feed.alerts.map((a) => a.id)).toEqual(['a1', 'a2']);
    expect(feed.unread).toBe(1);
  });

  it('المقروء يبقى معروضاً ولا يُحصى', () => {
    const feed = applyAlertSettings([alert({ rule: 'store_deleted' })], defaults, '2026-09-23T00:00:00Z', NOW);
    expect(feed.alerts).toHaveLength(1);
    expect(feed.unread).toBe(0);
  });

  it('قاعدة معطلة تخفي', () => {
    const settings = withRule('store_deleted', { enabled: false, badge: true });
    expect(applyAlertSettings([alert({ rule: 'store_deleted' })], settings, null, NOW)).toEqual({
      alerts: [],
      unread: 0,
      hiddenByRules: 1,
      muted: 0,
    });
  });

  it('كتم فاعل', () => {
    expect(applyAlertSettings([alert()], ahmadMuted, null, NOW)).toEqual({
      alerts: [],
      unread: 0,
      hiddenByRules: 0,
      muted: 1,
    });
  });

  it('كتم منقضٍ لا يخفي', () => {
    const settings: AlertSettings = {
      ...defaults,
      mutedEntities: [{ id: 's1', label: 'متجر', entityType: 'store', until: LONG_AGO }],
    };
    expect(applyAlertSettings([alert()], settings, null, NOW).alerts).toHaveLength(1);
  });
});

describe('groupNearbyAlerts', () => {
  const cookieEdit = {
    action: 'updated',
    rule: 'entity_updated',
    severity: 'warning',
    entityType: 'product',
    entityId: 'p1',
    entityName: 'كوكيز',
  } as const;
  const groups = groupNearbyAlerts(
    [
      alert({ ...cookieEdit, id: 'g1', eventAt: '2026-09-22T10:00:00', detail: 'الوصف تعدل' }),
      alert({ ...cookieEdit, id: 'g2', eventAt: '2026-09-22T09:50:00', severity: 'critical', detail: 'السعر من 10 إلى 20' }),
      alert({
        id: 'g3',
        action: 'deleted',
        rule: 'product_deleted',
        severity: 'critical',
        entityType: 'product',
        entityId: 'p2',
        eventAt: '2026-09-22T09:45:00',
      }),
      alert({ ...cookieEdit, id: 'g4', eventAt: '2026-09-22T08:00:00', detail: 'تصنيف' }),
    ],
    { windowMinutes: 60 },
  );

  it('دمج ضمن الساعة، والحذف مستقل، والمتباعد مجموعة جديدة', () => {
    expect(groups.map((group) => [group.id, group.count ?? 1])).toEqual([['g1', 2], ['g3', 1], ['g4', 1]]);
  });

  it('المجموعة: العنوان، وترقية الخطورة، وتفصيل السعر يتقدّم', () => {
    expect(groups[0]).toMatchObject({
      title: 'تعديلان على المنتج «كوكيز»',
      severity: 'critical',
      detail: 'السعر من 10 إلى 20',
      extraDetails: ['الوصف تعدل'],
    });
  });
});

describe('groupNearbyAlerts: نافذة الساعة تُحسب من وقت الكيان نفسه', () => {
  const edit = (id: string, entityId: string, time: string) =>
    alert({ id, action: 'updated', entityId, eventAt: `2026-09-22T${time}:00` });

  it('حذف وإضافة قبل المجموعة لا يغيّران نافذتها', () => {
    const groups = groupNearbyAlerts([
      alert({ id: 'd1', action: 'deleted', entityId: 'x', eventAt: '2026-09-22T12:00:00' }),
      alert({ id: 'c1', action: 'created', entityId: 'y', eventAt: '2026-09-22T11:55:00' }),
      edit('e1', 's1', '11:30'),
      edit('e2', 's1', '11:00'),
      edit('e3', 's1', '10:30'),
      edit('e4', 's1', '09:00'),
    ]);
    expect(groups.map((group) => [group.id, group.count ?? 1])).toEqual([['d1', 1], ['c1', 1], ['e1', 3], ['e4', 1]]);
  });

  it('مجموعتا كيانين متداخلتان لا تأخذ إحداهما وقت الأخرى', () => {
    const groups = groupNearbyAlerts([
      edit('a1', 's1', '12:00'),
      alert({ id: 'd1', action: 'deleted', entityId: 'x', eventAt: '2026-09-22T11:59:00' }),
      edit('b1', 's2', '09:00'),
      edit('a2', 's1', '08:30'),
      edit('b2', 's2', '07:45'),
    ]);
    expect(groups.map((group) => [group.id, group.count ?? 1])).toEqual([
      ['a1', 1], ['d1', 1], ['b1', 1], ['a2', 1], ['b2', 1],
    ]);
  });
});

describe('describeAlerts', () => {
  it('حدث واحد: جملته عنواناً، والجسم التفصيل والفاعل', () => {
    const copy = describeAlerts([
      alert({
        id: 'n1',
        severity: 'critical',
        action: 'deleted',
        rule: 'store_deleted',
        title: 'حذف للمتجر «متجر الساعة»',
        detail: 'حذف نهائي',
      }),
    ]);
    expect(copy).toEqual({
      title: 'حذف للمتجر «متجر الساعة»',
      body: 'حذف نهائي — أحمد',
      severity: 'critical',
      tag: 'mt-alert-n1',
    });
  });

  it('عدة أحداث: ملخّص بعدّاد وعدد الحرج، والأهم في الجسم', () => {
    const copy = describeAlerts([
      alert({ id: 'n2', severity: 'info', title: 'أنشأ متجراً' }),
      alert({ id: 'n3', severity: 'warning', title: 'عدّل فرعاً' }),
      alert({ id: 'n4', severity: 'critical', title: 'حذف منتجاً' }),
    ]);
    expect(copy).toEqual({
      title: 'تنبيهات جديدة — 1 حرج',
      body: '3 تنبيهات • حذف منتجاً',
      severity: 'critical',
      tag: 'mt-alerts-batch',
    });
  });

  it('بلا حرج: العنوان بلا عدّاد حرج', () => {
    const copy = describeAlerts([
      alert({ id: 'm1', severity: 'info', title: 'أنشأ متجراً' }),
      alert({ id: 'm2', severity: 'warning', title: 'عدّل فرعاً' }),
    ]);
    expect(copy).toMatchObject({ title: 'تنبيهات جديدة', body: 'تنبيهان • عدّل فرعاً' });
  });

  it('فارغ', () => {
    expect(describeAlerts([]).body).toBe('لا توجد تنبيهات جديدة');
  });

  it('يقصّ الجسم عند الحد', () => {
    expect(describeAlerts([alert({ detail: 'ح'.repeat(400) })], 50).body).toBe('ح'.repeat(50));
  });
});

describe('topSeverity', () => {
  it('حرج', () => {
    expect(topSeverity([alert({ severity: 'info' }), alert({ severity: 'critical' }), alert({ severity: 'warning' })])).toBe(
      'critical',
    );
  });

  it('للعلم', () => {
    expect(topSeverity([alert({ severity: 'info' })])).toBe('info');
  });

  it('فارغ', () => {
    expect(topSeverity([])).toBe('info');
  });
});

describe('diffNewAlerts', () => {
  const known = new Set(['a1', 'a2']);

  it('أول تحميل لا يعلن', () => {
    expect(diffNewAlerts([alert({ id: 'a1' }), alert({ id: 'a2' })], null)).toEqual([]);
  });

  it('يختار الجديد فقط بالترتيب', () => {
    const fresh = diffNewAlerts([alert({ id: 'a1' }), alert({ id: 'a9' }), alert({ id: 'a8' })], known);
    expect(fresh.map((a) => a.id)).toEqual(['a9', 'a8']);
  });

  it('مع قاعدة معطلة لا ينبّه', () => {
    const fresh = diffNewAlerts([alert({ id: 'a9', rule: 'store_deleted' })], known);
    const settings = withRule('store_deleted', { enabled: false, badge: true });
    expect(applyAlertSettings(fresh, settings, null, NOW).alerts).toEqual([]);
  });

  it('مع كتم لا ينبّه', () => {
    const fresh = diffNewAlerts([alert({ id: 'a9' })], known);
    expect(applyAlertSettings(fresh, ahmadMuted, null, NOW).alerts).toEqual([]);
  });

  it('الجديد مرئي وغير مقروء', () => {
    const fresh = diffNewAlerts(
      [
        alert({ id: 'a9', rule: 'store_deleted', action: 'deleted', severity: 'critical' }),
        alert({ id: 'a8', rule: 'product_price_changed' }),
      ],
      known,
    );
    const feed = applyAlertSettings(fresh, defaults, '2026-09-01T00:00:00Z', NOW);
    expect(feed.alerts).toHaveLength(2);
    expect(feed.unread).toBe(2);
  });
});

describe('الأرشيف الأسبوعي', () => {
  it('أسبوعان بإحصاءاتهما', () => {
    const archive = buildWeeklyArchive(
      [
        alert({ eventAt: '2026-09-22T09:00:00' }),
        alert({ id: 'w2', severity: 'critical', action: 'deleted', rule: 'store_deleted', eventAt: '2026-09-21T10:00:00' }),
        alert({ id: 'w3', eventAt: '2026-09-15T10:00:00' }),
      ],
      { weeks: 2, now: NOW },
    );
    expect(archive.map(({ key, total, critical }) => ({ key, total, critical }))).toEqual([
      { key: '2026-09-20', total: 2, critical: 1 },
      { key: '2026-09-13', total: 1, critical: 0 },
    ]);
  });

  it('startOfWeek: الأحد في أول لحظة منه', () => {
    expect(startOfWeek(NOW)).toEqual(new Date(2026, 8, 20));
  });

  it('weekLabelFor', () => {
    expect(weekLabelFor(NOW)).toBe('20/09 – 26/09');
  });
});

describe('التصدير', () => {
  it('alertsToCsv: رأس ثم سطر لكل تنبيه', () => {
    const lines = alertsToCsv([alert()]).split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^"الأسبوع","التاريخ","الوقت"/);
    expect(lines[1]).toBe('"20/09 – 26/09","2026/9/22","09:00","للعلم","إضافة","المتجر","متجر","أحمد","موظف",""');
  });

  it('alertsToCsv حجب الحقن', () => {
    expect(alertsToCsv([alert({ entityName: '=SUM(A1)' })])).toContain(`"'=SUM(A1)"`);
  });

  it('archiveFileName', () => {
    expect(archiveFileName('csv', NOW)).toBe('metjar-track-alerts-2026-09-23.csv');
  });
});

describe('buildAlerts', () => {
  function eventRow(partial: Partial<AlertEventRow> = {}): AlertEventRow {
    return {
      id: 'ev1',
      actor_id: 'u1',
      actor_role: 'employee',
      event_action: 'created',
      entity_type: 'store',
      entity_id: 's1',
      entity_name: 'متجر النور',
      event_at: '2026-09-22T09:00:00',
      details: { name: 'متجر النور', address: 'دمشق' },
      ...partial,
    };
  }

  function cookieRow(id: string, action: 'created' | 'updated', eventAt: string, price: number): AlertEventRow {
    return eventRow({
      id,
      event_action: action,
      entity_type: 'product',
      entity_id: 'p1',
      entity_name: 'كوكيز',
      event_at: eventAt,
      details: { name: 'كوكيز', price, currency: 'SYP' },
    });
  }

  it('إضافة متجر: للعلم بقاعدة الإضافة واسم الفاعل من الخريطة', () => {
    const actors = new Map([['u1', { fullName: 'أحمد', role: 'employee' }]]);
    expect(buildAlerts([eventRow()], { actors })).toEqual([
      {
        id: 'ev1',
        severity: 'info',
        rule: 'entity_created',
        action: 'created',
        entityType: 'store',
        entityId: 's1',
        entityName: 'متجر النور',
        deleted: false,
        storeId: undefined,
        actorId: 'u1',
        actorName: 'أحمد',
        actorRole: 'employee',
        eventAt: '2026-09-22T09:00:00',
        title: 'إضافة المتجر «متجر النور»',
        detail: 'العنوان: دمشق',
      },
    ]);
  });

  it('دور الفاعل من actor_role يتقدّم على دوره في الخريطة', () => {
    const actors = new Map([['u1', { fullName: 'أحمد', role: 'manager' }]]);
    expect(buildAlerts([eventRow()], { actors })[0].actorRole).toBe('employee');
  });

  it('فاعل مجهول', () => {
    expect(buildAlerts([eventRow()])[0].actorName).toBe('مستخدم غير معروف');
  });

  it('حذف متجر: حرج بقاعدته وعلم المحذوف وstoreId من التفاصيل', () => {
    const details = { name: 'متجر قديم', store_id: 'parent-store' };
    expect(buildAlerts([eventRow({ event_action: 'deleted', entity_id: 's9', details })])[0]).toMatchObject({
      severity: 'critical',
      rule: 'store_deleted',
      deleted: true,
      storeId: 'parent-store',
    });
  });

  it('ما سبق الحذف على الكيان نفسه محذوف أيضاً، دون غيره', () => {
    const alerts = buildAlerts([
      eventRow({ id: 'delete', event_action: 'deleted' }),
      eventRow({ id: 'before' }),
      eventRow({ id: 'other', entity_id: 's2' }),
      eventRow({ id: 'no-id', entity_id: null }),
    ]);
    expect(alerts.map((a) => [a.id, a.deleted, a.action])).toEqual([
      ['delete', true, 'deleted'],
      ['before', true, 'created'],
      ['other', false, 'created'],
      ['no-id', false, 'created'],
    ]);
  });

  it('ما استُعيد بعد حذفه يُفتح', () => {
    const at = (hour: number) => `2026-09-22T0${hour}:00:00`;
    const alerts = buildAlerts([
      eventRow({ id: 'edit', event_action: 'updated', event_at: at(3) }),
      eventRow({ id: 'delete', event_action: 'deleted', event_at: at(2) }),
      eventRow({ id: 'create', event_at: at(1) }),
    ]);
    expect(alerts.map((a) => a.deleted)).toEqual([false, true, false]);
  });

  it('عدة أقسام رُبطت معاً: «ربط تصنيفات» لا «تعديلات»، ومع تعديل آخر «تعديلات»', () => {
    const mapping = (id: string, category: string) =>
      eventRow({
        id,
        event_action: 'updated',
        details: {
          name: 'متجر النور',
          bulk_action: 'assign_trendsy_category',
          bulk_category: category,
          bulk_target: 'أزياء',
          bulk_count: 3,
        },
      });
    const mappings = [mapping('m1', 'ألبسة'), mapping('m2', 'أحذية')];
    const [group, ...rest] = groupNearbyAlerts(buildAlerts(mappings));
    expect(rest).toEqual([]);
    expect(group).toMatchObject({
      title: 'ربط تصنيفات المتجر «متجر النور»',
      count: 2,
      detail: 'القسم «ألبسة» إلى «أزياء»، 3 منتجات',
      extraDetails: ['القسم «أحذية» إلى «أزياء»، 3 منتجات'],
    });
    const edit = eventRow({ id: 'e', event_action: 'updated' });
    expect(groupNearbyAlerts(buildAlerts([...mappings, edit]))[0].title).toBe('3 تعديلات على المتجر «متجر النور»');
  });

  it('حذف فرع: قاعدته وstoreId لفتح تفاصيله', () => {
    const details = { name: 'فرع المزة', store_id: 'parent-store' };
    const [built] = buildAlerts([eventRow({ event_action: 'deleted', entity_type: 'branch', entity_id: 'b1', details })]);
    expect(built).toMatchObject({ rule: 'branch_deleted', storeId: 'parent-store' });
  });

  it('تغيّر السعر: من اللقطة السابقة للمنتج نفسه', () => {
    const before = cookieRow('ev-old', 'created', '2026-09-20T10:00:00', 1500);
    const after = cookieRow('ev-new', 'updated', '2026-09-22T11:00:00', 2000);
    const previousPrices = previousPricesByEvent([after], [before, after]);
    expect(previousPrices['ev-new']).toMatchObject({ price: 1500, currency: 'SYP' });
    expect(buildAlerts([after], { previousPrices })[0]).toMatchObject({
      severity: 'critical',
      rule: 'product_price_changed',
      detail: 'تغيّر السعر من 1,500 ل.س إلى 2,000 ل.س',
    });
  });

  it('اللقطة السابقة: الأقرب قبل الحدث مهما كان ترتيب السجل وكسور الثواني', () => {
    const current = cookieRow('ev-new', 'updated', '2026-09-22T11:00:01+00:00', 300);
    const history = [
      current,
      cookieRow('h2', 'updated', '2026-09-22T11:00:00.5+00:00', 200),
      cookieRow('h1', 'updated', '2026-09-22T11:00:00+00:00', 100),
      cookieRow('later', 'updated', '2026-09-22T12:00:00+00:00', 900),
    ];
    for (const rows of [history, [...history].reverse()]) {
      expect(previousPricesByEvent([current], rows)['ev-new']?.price).toBe(200);
    }
  });

  it('نفس السعر: تعديل عادي بتحذير', () => {
    const before = cookieRow('ev-old', 'created', '2026-09-20T10:00:00', 2000);
    const after = cookieRow('ev-new', 'updated', '2026-09-22T11:00:00', 2000);
    const previousPrices = previousPricesByEvent([after], [before, after]);
    expect(buildAlerts([after], { previousPrices })[0]).toMatchObject({ severity: 'warning', rule: 'entity_updated' });
  });

  describe('أسعار الأصناف', () => {
    /** التنبيه الناتج عن حفظ after فوق before. */
    function afterEdit(before: EventDetails, after: EventDetails) {
      const rows = [before, after].map((details, i) => ({
        ...cookieRow(`ev${i}`, 'updated', `2026-09-2${i}T10:00:00`, 0),
        details: { name: 'كوكيز', currency: 'SYP', ...details },
      }));
      return buildAlerts([rows[1]], { previousPrices: previousPricesByEvent([rows[1]], rows) })[0];
    }
    const ORDINARY = { severity: 'warning', rule: 'entity_updated' };
    const priceAlert = (detail: string) => ({ severity: 'critical', rule: 'product_price_changed', detail });

    /** اللقطة كما يكتبها الحفظ من النموذج الجديد. */
    function saved(prices: Record<string, number | null>, over: Partial<ProductOption> = {}): EventDetails {
      const options = Object.entries(prices).map(([key, price]) => ({
        ...newOption(), key: `00000000-0000-4000-8000-00000000000${key}`, name: `صنف ${key}`, price, ...over,
      }));
      return { ...legacyColumns(options, emptyLabels), options: serialiseOptions(options) };
    }
    const withCapacity = (price: number, capacity: number) =>
      ({ price, unit: 'g', unit_value: 250, price_options: [{ unit: 'g', unit_value: 500, price: capacity }] });

    it('أول حفظ بالنموذج الجديد بالأسعار نفسها تعديل عادي', () => {
      expect(afterEdit(withCapacity(100, 180), saved({ 1: 100, 2: 180 }))).toMatchObject(ORDINARY);
      // عمود السعر ينتقل من سعر السعة الأساسية (200) إلى أقل سعر (150) ولم يتغيّر أي سعر
      expect(afterEdit(withCapacity(200, 150), saved({ 1: 200, 2: 150 }))).toMatchObject(ORDINARY);
    });

    it('أول حفظ بالنموذج الجديد مع تغيير سعر', () => {
      expect(afterEdit(withCapacity(100, 180), saved({ 1: 100, 2: 190 }))).toMatchObject(priceAlert('تغيّرت أسعار الأصناف'));
      expect(afterEdit({ price: 0 }, saved({ 1: 100 }))).toMatchObject(priceAlert('تغيّر السعر من بلا سعر إلى 100 ل.س'));
    });

    it('سعر صنف واحد تغيّر وعمود السعر بقي كما هو', () => {
      expect(afterEdit(saved({ 1: 100, 2: 180 }), saved({ 1: 100, 2: 900 }))).toMatchObject(priceAlert('تغيّرت أسعار الأصناف'));
    });

    it('صنفان تبادلا سعريهما: الأسعار نفسها لكن سعر كل صنف تغيّر', () => {
      expect(afterEdit(saved({ 1: 100, 2: 180 }), saved({ 1: 180, 2: 100 }))).toMatchObject(priceAlert('تغيّرت أسعار الأصناف'));
    });

    it('إضافة صنف بلا سعر ليست تغيّر سعر', () => {
      const after = saved({ 1: 100, 2: null });
      expect(after.price).toBe(0);
      expect(afterEdit(saved({ 1: 100 }), after)).toMatchObject(ORDINARY);
    });

    it('السعر القديم والجديد هما أقل سعر بين الأصناف المسعّرة', () => {
      expect(afterEdit(saved({ 1: 100, 2: 180, 3: null }), saved({ 1: 90, 2: 180, 3: null }))).toMatchObject(
        priceAlert('تغيّر السعر من 100 ل.س إلى 90 ل.س'),
      );
      expect(afterEdit(saved({ 1: 100 }), saved({ 1: null }))).toMatchObject(priceAlert('تغيّر السعر من 100 ل.س إلى بلا سعر'));
    });

    it('تعديل غير السعر على الأصناف تعديل عادي', () => {
      expect(afterEdit(saved({ 1: 100, 2: 180 }), saved({ 1: 100, 2: 180 }, { sku: 'A-1' }))).toMatchObject(ORDINARY);
    });

    it('السعات القديمة بلا أصناف كما كانت', () => {
      expect(afterEdit(withCapacity(100, 180), withCapacity(100, 190))).toMatchObject(priceAlert('تغيّرت أسعار الأصناف'));
      expect(afterEdit(withCapacity(100, 180), withCapacity(100, 180))).toMatchObject(ORDINARY);
    });
  });

  it('بلا لقطة سابقة: لا يُعدّ تغيّر سعر', () => {
    const [built] = buildAlerts([cookieRow('ev-new', 'updated', '2026-09-22T11:00:00', 2000)]);
    expect(built).toMatchObject({ severity: 'warning', rule: 'entity_updated' });
  });

  it('تفاصيل كنص JSON قديم: الاسم منها عند فراغ entity_name', () => {
    const details = JSON.stringify({ name: 'متجر من نص' }) as unknown as EventDetails;
    expect(buildAlerts([eventRow({ entity_name: '', details })])[0].entityName).toBe('متجر من نص');
  });

  it('تفاصيل فاسدة: الاسم من السطر والتفصيل فارغ', () => {
    const details = '{broken json' as unknown as EventDetails;
    expect(buildAlerts([eventRow({ details })])[0]).toMatchObject({ entityName: 'متجر النور', detail: '' });
  });
});
