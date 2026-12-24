import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ProfileProvider } from '@/components/ProfileContext';
import { fetchAdminAlertsResult, subscribeToAlerts, type AlertsFetchResult } from '@/lib/notifications';
import { showSystemNotification, wireSystemNotificationClicks } from '@/lib/push';
import { toast } from '@/lib/toast';
import type { Profile } from '@/lib/types';
import { alert } from '../../../lib/__tests__/helpers/alerts';
import { AlertsProvider, useAlerts } from '../AlertsProvider';

vi.mock('@/lib/supabase', () => import('../../../lib/__tests__/helpers/supabase'));
vi.mock('@/lib/notifications', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/notifications')>()),
  fetchAdminAlertsResult: vi.fn(),
  subscribeToAlerts: vi.fn(),
}));
vi.mock('@/lib/push', () => ({ wireSystemNotificationClicks: vi.fn(), showSystemNotification: vi.fn() }));
vi.mock('@/lib/toast', () => ({ toast: vi.fn() }));
vi.mock('@/lib/alert-sound', () => ({ armAlertSoundOnFirstGesture: () => () => {}, playAlertSound: vi.fn() }));
/** الموجّه الحقيقي قيمة جديدة مع كل شاشة، وكذلك هنا مع كل رسم. */
const push = vi.hoisted(() => vi.fn());
vi.mock('@/components/RouterContext', () => ({ useRouter: () => ({ push }), pathToView: () => ({ name: 'alerts' }) }));

const fetchAlerts = vi.mocked(fetchAdminAlertsResult);
let current: ReturnType<typeof useAlerts>;
let root: Root;

function Probe({ onRender }: { onRender: (state: typeof current) => void }) {
  onRender(useAlerts());
  return null;
}

beforeEach(() => {
  vi.mocked(subscribeToAlerts).mockReturnValue(() => {});
  vi.mocked(wireSystemNotificationClicks).mockReturnValue(() => {});
  const noop = { addEventListener() {}, removeEventListener() {} };
  const document = { nodeType: 9, activeElement: null, defaultView: null, visibilityState: 'visible', ...noop };
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', {
    document, HTMLIFrameElement: class {}, focus() {}, location: { origin: 'https://metjar.test' }, ...noop,
  });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => setTimeout(run, 0));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  const container = { nodeType: 1, nodeName: 'DIV', tagName: 'DIV', ownerDocument: document, textContent: '', ...noop };
  root = createRoot(container as unknown as Element);
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

/** يعرض المزوّد وينتظر قراءته الأولى، وهي تبدأ بعد الرسم. استدعاؤها ثانيةً رسم جديد للمزوّد نفسه. */
async function mount() {
  await act(async () =>
    root.render(
      <ProfileProvider profile={{ id: 'u1', role: 'manager' } as Profile}>
        <AlertsProvider>
          <Probe
            onRender={(state) => {
              current = state;
            }}
          />
        </AlertsProvider>
      </ProfileProvider>,
    ),
  );
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 5)));
}

it('فشل القراءة الأولى خطأ، وبعد أول نجاح يبقى المعروض', async () => {
  fetchAlerts.mockRejectedValueOnce('تعذّر الاتصال بالخادم');
  await mount();
  expect(current).toMatchObject({ loading: false, error: 'تعذّر الاتصال بالخادم', alerts: [] });

  fetchAlerts.mockResolvedValueOnce({ alerts: [alert()], truncated: false });
  await act(() => current.refresh());
  expect(current).toMatchObject({ loading: false, error: null });
  expect(current.alerts).toHaveLength(1);

  fetchAlerts.mockRejectedValueOnce('تعذّر الاتصال بالخادم');
  await act(() => current.refresh());
  expect(current).toMatchObject({ loading: false, error: null });
  expect(current.alerts).toHaveLength(1);
});

it('طلب أثناء قراءة جارية يُنفَّذ بعدها: الجديد يبقى ويُعلن عنه مرة واحدة', async () => {
  const old = alert({ id: 'old' });
  const fresh = alert({ id: 'fresh', entityId: 's2' });
  fetchAlerts.mockResolvedValueOnce({ alerts: [old], truncated: false });
  await mount();

  // كل قراءة تبقى معلّقة حتى يجيبها الاختبار
  const answers: ((alerts: AlertsFetchResult['alerts']) => void)[] = [];
  fetchAlerts.mockImplementation(
    () => new Promise((resolve) => answers.push((alerts) => resolve({ alerts, truncated: false }))),
  );
  const ids = () => current.alerts.map((a) => a.id);

  let slow!: Promise<void>;
  let afterEvent!: Promise<void>;
  await act(async () => {
    slow = current.refresh();
    afterEvent = current.refresh();
    void current.refresh();
  });
  // قراءة ثانية معها كانت تصل قبلها، ثم تعيد الأولى القائمة القديمة
  expect(answers).toHaveLength(1);

  await act(async () => answers[0]([old]));
  expect(ids()).toEqual(['old']);
  // الطلبان المتأخران قراءة واحدة
  expect(answers).toHaveLength(2);

  await act(async () => {
    answers[1]([fresh, old]);
    await Promise.all([slow, afterEvent]);
  });
  expect(ids()).toEqual(['fresh', 'old']);
  expect(answers).toHaveLength(2);

  await act(async () => {
    const next = current.refresh();
    answers[2]([fresh, old]);
    await next;
  });
  expect(ids()).toEqual(['fresh', 'old']);
  expect(showSystemNotification).toHaveBeenCalledTimes(1);
});

it('الإشعار داخل التطبيق: عنوان الحدث، ثم تفصيله واسم صاحبه', async () => {
  fetchAlerts.mockResolvedValueOnce({ alerts: [], truncated: false });
  await mount();
  const fresh = alert({ title: 'حذف المتجر «النور»', detail: 'العنوان: دمشق', severity: 'critical' });
  fetchAlerts.mockResolvedValueOnce({ alerts: [fresh], truncated: false });
  await act(() => current.refresh());
  expect(toast).toHaveBeenCalledWith('حذف المتجر «النور»\nالعنوان: دمشق — أحمد', 'error', 6000);
});

it('قراءة فاشلة لا تُسقط الطلب المنتظر خلفها', async () => {
  fetchAlerts.mockResolvedValueOnce({ alerts: [alert({ id: 'old' })], truncated: false });
  await mount();

  fetchAlerts.mockRejectedValueOnce('تعذّر الاتصال بالخادم');
  fetchAlerts.mockResolvedValueOnce({ alerts: [alert({ id: 'fresh' })], truncated: false });
  await act(async () => {
    await Promise.all([current.refresh(), current.refresh()]);
  });
  expect(current.alerts.map((a) => a.id)).toEqual(['fresh']);
});

it('الانتقال بين الشاشات لا يعيد الاشتراك ولا الجلب، والنقر على الإشعار يفتح شاشته', async () => {
  fetchAlerts.mockResolvedValue({ alerts: [], truncated: false });
  await mount();
  await mount();
  await mount();
  expect(subscribeToAlerts).toHaveBeenCalledTimes(1);
  expect(fetchAlerts).toHaveBeenCalledTimes(1);

  const [open] = vi.mocked(wireSystemNotificationClicks).mock.calls[0];
  open('https://other.test/alerts');
  expect(push).not.toHaveBeenCalled();
  open('/alerts');
  expect(push).toHaveBeenCalledWith({ name: 'alerts' });
});
