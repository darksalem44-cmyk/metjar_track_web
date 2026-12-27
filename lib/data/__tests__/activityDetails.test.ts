import { beforeEach, describe, expect, it, vi } from 'vitest';
import { eventBriefDetail, eventDetailFields, getActorDaily, getActorSummariesForActors } from '../activities';
import { sumActions } from '@/lib/trends';
import { answer, resetSupabase, supabase } from '../../__tests__/helpers/supabase';

vi.mock('@/lib/supabase', () => import('../../__tests__/helpers/supabase'));

beforeEach(resetSupabase);

const option = (price: number | null) => ({ key: 'k', name: null, values: [], price, track_quantity: true });

describe('لقطة الحدث', () => {
  it('المفاتيح التقنية وحقول ترندسي المخزّنة برموزها لا تُعرض', () => {
    expect(
      eventDetailFields(
        {
          id: 'p1', store_id: 's1', name: 'كوكيز', actor_name: 'سارة', soft_delete: false, is_branch: false,
          trendsy_category_id: 'c1', extra_category_ids: ['c2'], attributes: [{ code: 'brand', option_codes: ['zara'] }],
          options: [option(10)], trendsy_market_id: 'm1', trendsy_category_ids: ['r1'], logo_image_url: 'stores/logo.png',
        },
        'product',
      ),
    ).toEqual([{ label: 'الاسم', value: 'كوكيز' }]);
  });

  it('حقول المتجر الجديدة بأسمائها، وأيام العطلة بالعربية', () => {
    expect(
      eventDetailFields({ name: 'النور', name_en: 'Al Noor', contact_name: 'عمر', closed_days: ['fri', 'sat'] }, 'store'),
    ).toEqual([
      { label: 'الاسم', value: 'النور' },
      { label: 'الاسم بالإنجليزي', value: 'Al Noor' },
      { label: 'اسم الشخص المسؤول', value: 'عمر' },
      { label: 'أيام العطلة', value: 'الجمعة، السبت' },
    ]);
  });

  it('«ربط التصنيفات» الجماعي: القسم والتصنيف والعدد بأسمائها، بلا رمز العملية', () => {
    const bulk = { name: 'النور', is_main_branch: true, bulk_action: 'assign_trendsy_category', bulk_count: 12, bulk_target: 'الموضة / الأحذية' };
    expect(eventDetailFields({ ...bulk, bulk_category: 'أحذية' }, 'store')).toEqual([
      { label: 'الاسم', value: 'النور' },
      { label: 'قسم المنتج عند التاجر', value: 'أحذية' },
      { label: 'تصنيف ترندسي', value: 'الموضة / الأحذية' },
      { label: 'عدد المنتجات المربوطة', value: '12' },
    ]);
    // المنتجات بلا قسم تُربط بقسم فارغ
    expect(eventDetailFields({ ...bulk, bulk_category: '' }, 'store').map((f) => f.label)).not.toContain('قسم المنتج عند التاجر');
  });

  it('القسم والمحافظ بأسمائها في النماذج: قسم المنتج ليس تصنيف ترندسي', () => {
    const details = { category: 'أحذية' };
    expect(eventDetailFields(details, 'product')).toEqual([{ label: 'قسم المنتج عند التاجر', value: 'أحذية' }]);
    expect(eventDetailFields(details, 'store')).toEqual([{ label: 'الفئة', value: 'أحذية' }]);
    expect(eventBriefDetail(details, 'product')).toBe('قسم المنتج عند التاجر: أحذية');
    expect(eventBriefDetail(details, 'branch')).toBe('الفئة: أحذية');
    expect(eventDetailFields({ paymera_wallet_id: '12' }, 'branch')).toEqual([{ label: 'محفظة Paymera', value: '12' }]);
  });

  it('حقول المنتج بأسمائها في نموذجه', () => {
    const labels = eventDetailFields(
      { unit_value: 500, unit: 'g', price_options: [{ unit_value: 1, unit: 'kg', price: 900 }] },
      'product',
    ).map((field) => field.label);
    expect(labels).toEqual(['الكمية في الوحدة', 'وحدة البيع', 'أسعار الأصناف الأخرى']);
  });

  it('وحدة البيع باسمها في ترندسي كما في الأصناف: box «صندوق» وpack «علبة»', () => {
    const unit = (code: string) => eventDetailFields({ unit: code, price_options: [{ unit_value: 12, unit: code, price: 5 }] }, 'product');
    expect(unit('box').map((f) => f.value)).toEqual(['صندوق', '12 صندوق: 5 ل.س']);
    expect(unit('pack')[0].value).toBe('علبة');
  });

  it('السعر من الأصناف إن وُجدت، والصفر «بلا سعر»', () => {
    const price = (details: Record<string, unknown>) => eventBriefDetail({ currency: 'USD', ...details }, 'product');
    expect(price({ price: 0, options: [option(12), option(9.5)] })).toBe('السعر: من 9.5 $');
    expect(price({ price: 0, options: [option(null)] })).toBe('السعر: بلا سعر');
    expect(price({ price: 0 })).toBe('السعر: بلا سعر');
    expect(price({ price: 3.75 })).toBe('السعر: 3.75 $');
  });
});

describe('ملخصات الحسابات', () => {
  const range = { from: new Date(2026, 8, 1), to: new Date(2026, 8, 2) };

  it('كل دور يُسأل عنه بقيمته الحقيقية ثم تُدمج النتائج', async () => {
    supabase.rpc.mockImplementation(async (_name, args) => ({
      data: args.p_actor_ids.map((id: string) => ({ actor_id: id, total_activities: 2, created_count: 2 })),
      error: null,
    }));
    const summaries = await getActorSummariesForActors(
      [{ id: 'e', role: 'employee' }, { id: 'b', role: 'manager' }, { id: 'm', role: 'merchant' }],
      range,
    );
    expect(supabase.rpc.mock.calls.map(([, args]) => [args.p_actor_role, args.p_actor_ids])).toEqual([
      ['employee', ['e']],
      ['manager', ['b']],
      ['merchant', ['m']],
    ]);
    expect(Object.keys(summaries).sort()).toEqual(['b', 'e', 'm']);
    expect(sumActions(Object.values(summaries))).toEqual({ total: 6, created: 6, updated: 0, deleted: 0 });
  });

  it('فشل دور واحد يُظهر الخطأ ولا يترك أصفاراً صامتة', async () => {
    supabase.rpc.mockImplementation(async (_name, args) =>
      args.p_actor_role === 'merchant'
        ? { data: null, error: { message: 'Failed to fetch' } }
        : { data: [{ actor_id: 'e', total_activities: 1 }], error: null },
    );
    await expect(
      getActorSummariesForActors([{ id: 'e', role: 'employee' }, { id: 'm', role: 'merchant' }], range),
    ).rejects.toBe('تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى');
  });

  it('الدالة فارغة: تُحسب الأعداد من الأحداث نفسها', async () => {
    supabase.rpc.mockResolvedValue({ data: [], error: null });
    answer('activity_events', {
      data: [
        { actor_id: 'e', event_action: 'created', entity_type: 'store' },
        { actor_id: 'e', event_action: 'deleted', entity_type: 'product' },
      ],
    });
    const { e } = await getActorSummariesForActors([{ id: 'e', role: 'employee' }], range);
    expect(e).toMatchObject({ total: 2, created: 1, deleted: 1, stores: 1, products: 1, branches: 0 });
  });

  /** صفوف الدالة كما يرسلها الخادم: دفعة لكل طلب. */
  const answerDaily = (rows: object[]) => {
    const query = {
      order: () => query,
      range: async (from: number, to: number) => ({ data: rows.slice(from, to + 1), error: null }),
    };
    supabase.rpc.mockReturnValue(query);
  };

  it('getActorDaily: صفوف اليوم الواحد تُجمع في عمود واحد، ومعها أعداد المتاجر والفروع والمنتجات', async () => {
    answerDaily([
      { activity_day: '2026-09-02', entity_type: 'store', event_action: 'created', activity_count: 2 },
      { activity_day: '2026-09-01', entity_type: 'product', event_action: 'updated', activity_count: 1 },
      { activity_day: '2026-09-02', entity_type: 'product', event_action: 'deleted', activity_count: 3 },
      { activity_day: '2026-09-02', entity_type: 'branch', event_action: 'created', activity_count: 1 },
    ]);
    expect(await getActorDaily({ actorId: 'e', ...range })).toEqual([
      { day: '2026-09-01', created: 0, updated: 1, deleted: 0, total: 1, stores: 0, branches: 0, products: 1 },
      { day: '2026-09-02', created: 3, updated: 0, deleted: 3, total: 6, stores: 2, branches: 1, products: 3 },
    ]);
  });

  it('getActorDaily: كل الصفوف، ولو فاقت سقف الرد الواحد', async () => {
    const row = { activity_day: '2026-09-01', entity_type: 'product', event_action: 'created', activity_count: 1 };
    answerDaily(Array.from({ length: 1200 }, () => row));
    expect(await getActorDaily({ actorId: 'e', ...range })).toMatchObject([{ day: '2026-09-01', total: 1200 }]);
  });
});
