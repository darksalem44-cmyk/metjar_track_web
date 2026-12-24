import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Loaded } from '@/components/accounts/useLoad';
import { mount } from '@/components/products/__tests__/dom';
import { ProfileProvider } from '@/components/ProfileContext';
import { RouterProvider } from '@/components/RouterContext';
import { playAlertSound } from '@/lib/alert-sound';
import { defaultAlertSettings, type AlertSettings } from '@/lib/notifications';
import type { Profile } from '@/lib/types';
import { alert } from '../../../lib/__tests__/helpers/alerts';
import AlertsArchivePage from '../AlertsArchivePage';
import AlertSettingsModal from '../AlertSettingsModal';
import AlertsPage from '../AlertsPage';
import NotificationPrefsCard from '../NotificationPrefsCard';

vi.mock('@/lib/supabase', () => import('../../../lib/__tests__/helpers/supabase'));

vi.mock('@/lib/alert-sound', () => ({ playAlertSound: vi.fn() }));

const state = {
  alerts: [alert()],
  loading: false,
  error: null as string | null,
  truncated: false,
  unread: 0,
  hiddenByRules: 0,
  mutedCount: 0,
  settings: defaultAlertSettings(),
  saveSettings: vi.fn(),
  saveLive: vi.fn(),
  primeSound: vi.fn(),
};
let shown: typeof state;
vi.mock('../AlertsProvider', () => ({ useAlerts: () => shown }));

let loads: Record<string, Partial<Loaded<unknown>>>;
vi.mock('@/components/accounts/useLoad', () => ({
  useLoad: (key: string) => ({ data: null, loading: false, error: null, reload: () => {}, ...loads[key] }),
}));

const manager = { id: 'u1', role: 'manager' } as Profile;
/** نص الصفحة كما يُقرأ، بلا وسوم. */
const textOf = (page: React.ReactNode) =>
  renderToStaticMarkup(
    <ProfileProvider profile={manager}>
      <RouterProvider initial={{ name: 'alerts' }}>{page}</RouterProvider>
    </ProfileProvider>,
  )
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ');

let page: Awaited<ReturnType<typeof mount>> | undefined;
beforeEach(() => {
  shown = { ...state };
  loads = {};
  page = undefined;
  vi.clearAllMocks();
});
afterEach(async () => {
  await page?.unmount();
  vi.unstubAllGlobals();
});

describe('AlertsPage', () => {
  it('عدد المكتوم والمخفي بالقواعد', () => {
    shown = { ...state, hiddenByRules: 3, mutedCount: 7 };
    expect(textOf(<AlertsPage />)).toContain('مخفي بقواعد التنبيهات: 3 • مكتوم: 7 • إدارة الكتم والقواعد');
  });

  it('تعذّر القراءة: السبب وإعادة المحاولة، لا «لا توجد تنبيهات»', () => {
    shown = { ...state, alerts: [], error: 'تعذّر الاتصال بالخادم' };
    const text = textOf(<AlertsPage />);
    expect(text).toContain('تعذّر الاتصال بالخادمإعادة المحاولة');
    expect(text).not.toMatch(/لا توجد (تنبيهات|أحداث)/);
  });
});

describe('AlertSettingsModal', () => {
  const HOUR = 60 * 60 * 1000;
  const mutedUntil = (...hours: number[]): AlertSettings => ({
    ...state.settings,
    mutedActors: hours.map((h, i) => ({ id: `u${i}`, name: `مستخدم ${i}`, until: new Date(Date.now() + h * HOUR).toISOString() })),
  });

  it('الكتم المنتهي: «منذ» مرة واحدة', () => {
    shown = { ...state, settings: mutedUntil(-3) };
    expect(textOf(<AlertSettingsModal open onClose={() => {}} />)).toContain('يوجد كتم منتهٍ منذ 3 ساعات — يمكنك إزالته');
  });

  it('المدة المتبقية بصيغة عددها', () => {
    shown = { ...state, settings: mutedUntil(2, 5, 12, 24, 48, 24 * 7) };
    const text = textOf(<AlertSettingsModal open onClose={() => {}} />);
    expect([...text.matchAll(/ينتهي خلال (.+?)إلغاء الكتم/g)].map((m) => m[1])).toEqual([
      'ساعتين', '5 ساعات', '12 ساعة', 'يوم واحد', 'يومين', '7 أيام',
    ]);
  });
});

it('«الوضع الافتراضي» يسأل في نافذة التطبيق، ولا يعيد شيئاً قبل التأكيد', async () => {
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  const open = async () => {
    page = await mount(
      <ProfileProvider profile={manager}>
        <AlertSettingsModal open onClose={() => {}} />
      </ProfileProvider>,
    );
    return page.page;
  };
  shown = { ...state, settings: { ...state.settings, mutedActors: [{ id: 'u9', name: 'سامر', until: null }] } };
  const body = await open();
  await body.button('الوضع الافتراضي').fire('onClick');
  expect(body.textContent).toContain('إعادة كل إعدادات التنبيهات');
  await body.button('إلغاء').fire('onClick');
  expect(state.saveSettings).not.toHaveBeenCalled();

  await body.button('الوضع الافتراضي').fire('onClick');
  await body.button('إعادة').fire('onClick');
  expect(state.saveSettings).toHaveBeenCalledWith(defaultAlertSettings());
  expect(body.textContent).not.toContain('إعادة كل إعدادات التنبيهات');
});

it('تشغيل الصوت يُسمع نغمة التحذير', async () => {
  shown = { ...state, settings: { ...state.settings, live: { ...state.settings.live, sound: false } } };
  page = await mount(<NotificationPrefsCard />);
  await page.page.button('صوت التنبيه').fire('onClick');
  expect(state.saveLive).toHaveBeenCalledWith({ sound: true });
  expect(playAlertSound).toHaveBeenCalledWith('warning');
});

describe('AlertsArchivePage', () => {
  const failed = { error: 'تعذّر الاتصال بالخادم' };
  const events = { data: { alerts: [alert({ eventAt: new Date().toISOString() })], truncated: false } };

  it('تعذّر التقارير وحدها: السبب وإعادة المحاولة، والأسابيع تبقى', () => {
    loads = { reports: failed, archive: events };
    const text = textOf(<AlertsArchivePage />);
    expect(text).toMatch(/تقارير أُرسلت تلقائياً.*تعذّر الاتصال بالخادم ?إعادة المحاولة/);
    expect(text).toContain('الأسبوع الأكثر نشاطاً');
  });

  it('تعذّر الأحداث وحدها: لا «لا يوجد أرشيف بعد»، والتقارير تبقى', () => {
    const report = { id: 'r1', label: '20/09 – 26/09', total: 4, critical: 0, warning: 0, info: 4, html: '', generatedAt: new Date().toISOString() };
    loads = { archive: failed, reports: { data: [report] } };
    const text = textOf(<AlertsArchivePage />);
    expect(text).toContain('تعذّر الاتصال بالخادمإعادة المحاولة');
    expect(text).not.toContain('لا يوجد أرشيف بعد');
    expect(text).toMatch(/تقرير أسبوع 20\/09 – 26\/09 ?جديد/);
  });

  it('القواعد تخفي كل الأحداث: CSV يبقى لأنه السجل كاملاً، ولا شيء للطباعة', () => {
    loads = { archive: events };
    expect(textOf(<AlertsArchivePage />)).toMatch(/CSV ?طباعة \/ PDF/);
    const { settings } = state;
    const entity_created = { enabled: false, badge: false };
    shown = { ...state, settings: { ...settings, rules: { ...settings.rules, entity_created } } };
    const text = textOf(<AlertsArchivePage />);
    expect(text).toContain('CSV');
    expect(text).not.toContain('طباعة / PDF');
  });

  it('لا تقارير محفوظة: القسم لا يظهر', () => {
    loads = { archive: events, reports: { data: [] } };
    expect(textOf(<AlertsArchivePage />)).not.toContain('تقارير أُرسلت تلقائياً');
  });
});
