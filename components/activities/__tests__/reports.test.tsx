import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@/components/products/__tests__/dom';
import { getActorDaily, getTimeline, type ActorDay } from '@/lib/data/activities';
import type { ActivityEvent } from '@/lib/types';
import { ActionCounts, EventRow } from '../ActivityParts';
import ActivityTimeline from '../ActivityTimeline';
import type { PeriodSelection } from '../period';
import type { PeriodState } from '../PeriodFilter';
import UserReport from '../UserReport';

vi.mock('@/lib/supabase', () => import('../../../lib/__tests__/helpers/supabase'));
vi.mock('@/lib/data/activities', async (original) => ({
  ...(await original<typeof import('@/lib/data/activities')>()),
  getActorDaily: vi.fn(),
  getTimeline: vi.fn(),
}));
vi.mock('@/components/RouterContext', () => ({ useRouter: () => ({ pop: vi.fn() }) }));
// المخطط يحتاج مقاسات متصفح حقيقي
vi.mock('recharts', async (original) => ({
  ...(await original<typeof import('recharts')>()),
  ResponsiveContainer: () => null,
}));

const event = (partial: Partial<ActivityEvent> = {}): ActivityEvent => ({
  id: 'e1',
  action: 'created',
  entityType: 'store',
  entityName: 'النور',
  eventAt: new Date().toISOString(),
  details: {},
  ...partial,
});
const textOf = (html: string) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');

describe('ActivityParts', () => {
  it('جملة الحدث بلا علامتي تنصيص فارغتين حين يغيب الاسم', () => {
    const row = (e: ActivityEvent) => textOf(renderToStaticMarkup(<EventRow event={e} onOpen={() => {}} />));
    expect(row(event())).toContain('إضافة المتجر «النور»');
    expect(row(event({ entityName: undefined }))).not.toContain('«');
  });

  it('إشارة كل شارة تبقى قبل رقمها في السطر العربي', () => {
    const html = renderToStaticMarkup(<ActionCounts counts={{ created: 5, updated: 2, deleted: 1 }} />);
    for (const label of ['+5', '~2', '✕1']) expect(html).toContain(`\u200e${label}`);
  });
});

let shown: Awaited<ReturnType<typeof mount>>;
beforeEach(() => {
  vi.mocked(getTimeline).mockResolvedValue([]);
});
afterEach(async () => {
  await shown?.unmount();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe('ActivityTimeline', () => {
  const now = new Date();
  const period = { id: 'last7', range: { from: now, to: now } } as PeriodState;
  const open = async () => {
    shown = await mount(<ActivityTimeline actorId="u1" period={period} onOpen={() => {}} />);
  };

  it('فترة فارغة، ومرشح لا يطابق شيئاً: نصّان مختلفان', async () => {
    await open();
    expect(shown.page.textContent).toContain('لم يسجل المستخدم أي أحداث في هذه الفترة');

    await shown.page.button('متاجر').fire('onClick');
    expect(shown.page.textContent).toContain('لا نتائج مطابقةلا توجد نشاطات مطابقة للفلاتر المحددة');
    expect(shown.page.textContent).not.toContain('لم يسجل المستخدم');
  });

  it('لا نص فراغ ولا عدد قبل وصول رد المرشح الجديد', async () => {
    vi.mocked(getTimeline).mockResolvedValueOnce([event()]);
    await open();
    await shown.page.button('فروع').fire('onClick');
    expect(shown.page.textContent).toContain('لا نتائج مطابقة');

    vi.mocked(getTimeline).mockReturnValue(new Promise(() => {}));
    await shown.page.all((n) => n.nodeName === 'BUTTON' && n.textContent === 'الكل')[0].fire('onClick');
    for (const text of ['لم يسجل المستخدم', 'لا نتائج مطابقة', 'المعروض']) {
      expect(shown.page.textContent).not.toContain(text);
    }
  });

  it('عنوان واحد لأحداث كل يوم', async () => {
    const noon = (daysAgo: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, 12).toISOString();
    vi.mocked(getTimeline).mockResolvedValue([
      event({ id: 'a', eventAt: noon(0) }),
      event({ id: 'b', eventAt: noon(0) }),
      event({ id: 'c', eventAt: noon(1) }),
      event({ id: 'd', eventAt: '2026-01-05T12:00:00' }),
    ]);
    await open();
    expect(shown.page.all((n) => n.nodeName === 'H4').map((n) => n.textContent)).toEqual(['اليوم', 'أمس', '2026/1/5']);
    expect(shown.page.textContent).toContain('المعروض: 4 أحداث • اضغط على الحدث لتفاصيله');
  });
});

describe('UserReport', () => {
  const day = (partial: Partial<ActorDay>): ActorDay => ({
    day: '2026-09-01', created: 0, updated: 0, deleted: 0, total: 0, stores: 0, branches: 0, products: 0, ...partial,
  });
  const open = async (openingPeriod?: PeriodSelection) => {
    shown = await mount(
      <UserReport actorId="u1" role="manager" actorName="سارة" actorEmail="" openingPeriod={openingPeriod} />,
    );
  };

  it('يفتح على الفترة التي عُدّت بها أحداثه في القائمة، ومنها «الكل»', async () => {
    vi.mocked(getActorDaily).mockResolvedValue([day({ created: 1234, total: 1234, products: 1234 })]);
    await open({ key: 'all', customFrom: '', customTo: '' });
    const chosen = shown.page.all((n) => n.attributes.get('aria-pressed') === 'true').map((n) => n.textContent);
    expect(chosen[0]).toBe('الكل');
    expect(vi.mocked(getActorDaily).mock.calls[0][0].from.getFullYear()).toBeLessThan(2021);
    expect(shown.page.textContent).toContain('1,234إجمالي الأحداث');
  });

  it('أعداد المتاجر والفروع والمنتجات من أيام الإجمالي نفسها، وآخر نشاط أحدث حدث', async () => {
    vi.mocked(getActorDaily).mockResolvedValue([
      day({ created: 4, total: 4, stores: 1, products: 3 }),
      day({ day: '2026-09-02', updated: 3, total: 3, branches: 2, products: 1 }),
    ]);
    vi.mocked(getTimeline).mockResolvedValue([event({ eventAt: '2026-09-02T15:30:00' })]);
    await open();
    const text = shown.page.textContent;
    expect(text).toContain('7إجمالي الأحداث4إضافات3تعديلات0حذف');
    expect(text).toContain('آخر نشاط: 2026/9/2 عند 3:30 م');
    expect(text).toContain('1متاجر2فروع4منتجات');
  });

  it('فترة بلا أحداث: جملة واحدة لا بطاقات أصفار', async () => {
    vi.mocked(getActorDaily).mockResolvedValue([]);
    await open();
    expect(shown.page.textContent).toContain('لا يوجد نشاط لهذا الحساب في الفترة المحددة');
    expect(shown.page.textContent).not.toContain('إجمالي الأحداث');
  });
});
