import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchAdminAlertsResult, fetchWeeklyReports, subscribeToAlerts } from '@/lib/notifications';
import { answer, argsOf, queries, resetSupabase, supabase } from './helpers/supabase';

vi.mock('@/lib/supabase', () => import('./helpers/supabase'));

beforeEach(resetSupabase);

function productEvent(id: string, action: string, eventAt: string, price: number) {
  return {
    id,
    actor_id: 'u1',
    actor_role: 'employee',
    event_action: action,
    entity_type: 'product',
    entity_id: 'p1',
    entity_name: 'كوكيز',
    event_at: eventAt,
    details: { name: 'كوكيز', price, currency: 'SYP' },
  };
}

describe('fetchAdminAlertsResult', () => {
  const edited = productEvent('ev2', 'updated', '2026-09-22T11:00:00', 2000);
  const added = productEvent('ev1', 'created', '2026-09-20T10:00:00', 1500);

  it('يبني التنبيه باسم الفاعل وتغيّر السعر من سجل المنتج', async () => {
    answer('activity_events', { data: [edited] }, { data: [added, edited] });
    answer('profiles', { data: [{ id: 'u1', full_name: 'أحمد', role: 'employee' }] });
    const { alerts } = await fetchAdminAlertsResult({ days: 30, limit: 80 });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      id: 'ev2',
      actorName: 'أحمد',
      rule: 'product_price_changed',
      detail: 'تغيّر السعر من 1,500 ل.س إلى 2,000 ل.س',
    });
  });

  it('من لا يعرض تغيّر السعر لا يُنزَّل له سجل المنتجات', async () => {
    answer('activity_events', { data: [{ ...edited, id: 'ev-trend' }] });
    answer('profiles', { data: [] });
    expect((await fetchAdminAlertsResult({ prices: false })).alerts).toHaveLength(1);
    expect(queries.filter((query) => argsOf(query, 'in')?.[0] === 'entity_id')).toEqual([]);
  });

  it('بلا أحداث: قائمة فارغة باستعلام واحد', async () => {
    answer('activity_events', { data: [] });
    expect(await fetchAdminAlertsResult({ limit: 80 })).toEqual({ alerts: [], truncated: false });
    expect(queries).toHaveLength(1);
  });

  it('يقتطع ما زاد على الحد ويُعلم بذلك', async () => {
    answer('activity_events', { data: [{ ...added, id: 'x1' }, { ...added, id: 'x2' }] });
    answer('profiles', { data: [] });
    const { alerts, truncated } = await fetchAdminAlertsResult({ limit: 1 });
    expect(argsOf(queries[0], 'limit')).toEqual([2]);
    expect(alerts.map((alert) => alert.id)).toEqual(['x1']);
    expect(truncated).toBe(true);
  });

  it('الأسماء تعذّر جلبها: التنبيهات تبقى', async () => {
    answer('activity_events', { data: [added] });
    answer('profiles', { error: { message: 'boom' } });
    expect((await fetchAdminAlertsResult()).alerts.map((alert) => alert.actorName)).toEqual(['مستخدم غير معروف']);
  });

  it('فشل القراءة يرمي رسالة عربية', async () => {
    answer('activity_events', { error: { code: '42501', message: 'permission denied for table activity_events' } });
    await expect(fetchAdminAlertsResult()).rejects.toBe('ليس لديك صلاحية لتنفيذ هذا الإجراء');
  });

  describe('سجل الأسعار', () => {
    /** أحداث لا يعرفها اختبار سابق: السعر السابق لكل حدث يُحفظ في الذاكرة. */
    const editsOf = (name: string) =>
      Array.from({ length: 100 }, (_, i) => ({ ...edited, id: `${name}${i}`, entity_id: `p${i}` }));
    const historyOf = (i: number) => ({ data: [{ ...added, entity_id: `p${i}` }] });
    const historyQueries = () =>
      queries.filter((query) => argsOf(query, 'in')?.[0] === 'entity_id').map((query) => argsOf(query, 'in')?.[1] as string[]);

    it('يُقرأ من الأحدث، وبدفعات لا يتجاوز رابطها حد الخادم', async () => {
      answer('activity_events', { data: editsOf('a') }, historyOf(0), historyOf(99));
      answer('profiles', { data: [] });
      const { alerts } = await fetchAdminAlertsResult({ limit: 100 });
      const history = queries.filter((query) => argsOf(query, 'in')?.[0] === 'entity_id');
      expect(history.map((query) => (argsOf(query, 'in')?.[1] as string[]).length)).toEqual([80, 20]);
      for (const query of history) {
        expect(argsOf(query, 'order')).toEqual(['event_at', { ascending: false }]);
      }
      const changed = alerts.filter((alert) => alert.rule === 'product_price_changed');
      expect(changed.map((alert) => alert.entityId)).toEqual(['p0', 'p99']);
    });

    it('تعذّر دفعة لا يُسقط مقارنة الباقي', async () => {
      answer('activity_events', { data: editsOf('b') }, { error: { message: 'boom' } }, historyOf(99));
      answer('profiles', { data: [] });
      const { alerts } = await fetchAdminAlertsResult({ limit: 100 });
      expect(alerts).toHaveLength(100);
      expect(alerts.filter((alert) => alert.rule === 'product_price_changed')).toHaveLength(1);
    });

    it('الاستطلاع التالي لا يعيد تنزيل السجل: الجديد وما تعذّر وحدهما', async () => {
      const poll = async (events: object[], ...history: object[]) => {
        resetSupabase();
        answer('activity_events', { data: events }, ...history);
        answer('profiles', { data: [] });
        const { alerts } = await fetchAdminAlertsResult({ limit: 100 });
        return alerts.filter((alert) => alert.rule === 'product_price_changed').map((alert) => alert.id);
      };
      const events = editsOf('c').slice(0, 90);
      expect(await poll(events, historyOf(0), { error: { message: 'boom' } })).toEqual(['c0']);
      expect(await poll(events, historyOf(85))).toEqual(['c0', 'c85']);
      expect(historyQueries()).toEqual([events.slice(80).map((e) => e.entity_id)]);
      expect(await poll(events)).toEqual(['c0', 'c85']);
      expect(historyQueries()).toEqual([]);
      expect(await poll([{ ...edited, id: 'c-new', entity_id: 'p0' }, ...events], historyOf(0))).toEqual(['c-new', 'c0', 'c85']);
      expect(historyQueries()).toEqual([['p0']]);
    });
  });
});

describe('fetchWeeklyReports', () => {
  it('يقرأ التقارير المحفوظة', async () => {
    answer('weekly_reports', { data: [{ id: 'r1', label: '20/09 – 26/09', total: 4, generated_at: '2026-09-27T05:00:00Z' }] });
    expect(await fetchWeeklyReports()).toEqual([
      expect.objectContaining({ id: 'r1', total: 4, critical: 0, html: '', generatedAt: '2026-09-27T05:00:00Z' }),
    ]);
  });

  it.each(['PGRST205', '42P01'])('الجدول غير مُهيّأ (%s): لا تقارير', async (code) => {
    answer('weekly_reports', { error: { code, message: 'missing table' } });
    expect(await fetchWeeklyReports()).toEqual([]);
  });

  it('فشل الشبكة خطأ يُعرض لا قائمة فارغة', async () => {
    answer('weekly_reports', { error: { code: '', message: 'TypeError: Failed to fetch' } });
    await expect(fetchWeeklyReports()).rejects.toBe('تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى');
  });
});

describe('subscribeToAlerts', () => {
  function stubChannel() {
    const channel = { on: vi.fn(), subscribe: vi.fn() };
    channel.on.mockReturnValue(channel);
    channel.subscribe.mockReturnValue(channel);
    supabase.channel.mockReturnValue(channel);
    return { channel, emit: () => channel.on.mock.calls[0][2]() };
  }

  it('يستمع لإضافات activity_events ويبلّغ بكل حدث', () => {
    const { channel, emit } = stubChannel();
    const onInsert = vi.fn();
    subscribeToAlerts(onInsert);
    expect(channel.on.mock.calls[0].slice(0, 2)).toEqual([
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'activity_events' },
    ]);
    expect(channel.subscribe).toHaveBeenCalledOnce();
    emit();
    expect(onInsert).toHaveBeenCalledOnce();
  });

  it('الإلغاء يزيل القناة ويوقف التبليغ', () => {
    const { channel, emit } = stubChannel();
    const onInsert = vi.fn();
    subscribeToAlerts(onInsert)();
    expect(supabase.removeChannel).toHaveBeenCalledExactlyOnceWith(channel);
    emit();
    expect(onInsert).not.toHaveBeenCalled();
  });

  it('اسم قناة فريد لكل اشتراك', () => {
    stubChannel();
    subscribeToAlerts(() => {});
    subscribeToAlerts(() => {});
    const [first, second] = supabase.channel.mock.calls.map(([name]) => name);
    expect(first).not.toBe(second);
  });
});
