import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PwaRegister from '@/components/pwa/PwaRegister';
import { ensureServiceWorker } from '@/lib/push';

vi.mock('@/lib/push', () => ({ ensureServiceWorker: vi.fn().mockResolvedValue(null) }));
// لا DOM هنا: يكفي تشغيل أثر المكوّن عند استدعائه
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => void) => effect(),
}));

const source = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

/** يشغّل public/sw.js الحقيقي في سياق معزول ويطلق أحداثه. */
function loadServiceWorker(windows: object[] = []) {
  const handlers = new Map<string, (event: object) => void>();
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const openWindow = vi.fn().mockResolvedValue(undefined);
  const fetch = vi.fn();
  /** الكاش كله: مفتاح ← جواب. */
  const cached = new Map<unknown, unknown>();
  runInNewContext(source('public/sw.js'), {
    URL,
    fetch,
    caches: {
      open: async () => ({ put: async (key: unknown, response: unknown) => cached.set(key, response) }),
      match: async (key: unknown) => cached.get(key),
    },
    self: {
      location: { origin: 'https://app.test' },
      addEventListener: (type: string, handler: (event: object) => void) => handlers.set(type, handler),
      registration: { showNotification },
      clients: { matchAll: async () => windows, openWindow },
    },
  });
  async function dispatch(type: string, event: object): Promise<void> {
    let work: unknown;
    handlers.get(type)?.({ ...event, waitUntil: (promise: unknown) => { work = promise; } });
    await work;
  }
  /** يفتح صفحة كما يفعل المتصفح ويعيد ما عرضه. */
  async function navigate(path: string): Promise<unknown> {
    let shown: unknown;
    handlers.get('fetch')?.({
      request: { method: 'GET', mode: 'navigate', url: `https://app.test${path}` },
      respondWith: (response: unknown) => { shown = response; },
    });
    return shown;
  }
  return { dispatch, showNotification, openWindow, fetch, navigate };
}

describe('public/sw.js', () => {
  const click = { notification: { close: vi.fn(), data: { url: '/alerts' } } };

  it('النقر يركّز النافذة المفتوحة ويبلّغها بالوجهة، بلا إعادة تحميل الصفحة', async () => {
    const client = { url: 'https://app.test/stores', postMessage: vi.fn(), focus: vi.fn(), navigate: vi.fn() };
    const { dispatch, openWindow } = loadServiceWorker([client]);
    await dispatch('notificationclick', click);
    expect(client.focus).toHaveBeenCalledOnce();
    expect(client.postMessage).toHaveBeenCalledExactlyOnceWith({
      type: 'NOTIFICATION_CLICK',
      url: 'https://app.test/alerts',
    });
    expect(client.navigate).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it('النقر بلا نافذة مفتوحة يفتح الوجهة', async () => {
    const { dispatch, openWindow } = loadServiceWorker();
    await dispatch('notificationclick', click);
    expect(openWindow).toHaveBeenCalledExactlyOnceWith('https://app.test/alerts');
  });

  describe('بلا إنترنت', () => {
    const page = (name: string) => ({ ok: true, type: 'basic', name, clone: () => page(name) });

    it.each(['/reset-password', '/terms', '/privacy'])('%s لا تحل محل التطبيق المخزّن', async (path) => {
      const { fetch, navigate } = loadServiceWorker();
      fetch.mockResolvedValueOnce(page('app'));
      expect(await navigate('/stores')).toMatchObject({ name: 'app' });
      fetch.mockResolvedValueOnce(page('separate'));
      expect(await navigate(path)).toMatchObject({ name: 'separate' });
      fetch.mockRejectedValueOnce(new TypeError('offline'));
      expect(await navigate('/products')).toMatchObject({ name: 'app' });
    });
  });

  it('صوت الإشعار غير مكتوم', async () => {
    const { dispatch, showNotification } = loadServiceWorker();
    await dispatch('push', { data: { json: () => ({ title: 'تقرير', body: 'جاهز' }) } });
    expect(showNotification).toHaveBeenCalledExactlyOnceWith(
      'تقرير',
      expect.objectContaining({ body: 'جاهز', silent: false, dir: 'rtl' }),
    );
  });
});

describe('PwaRegister', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each(['development', 'production'])('يضمن تسجيل عامل الخدمة في %s', (env) => {
    vi.stubEnv('NODE_ENV', env);
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('navigator', { serviceWorker: {} });
    vi.mocked(ensureServiceWorker).mockClear();
    PwaRegister();
    expect(ensureServiceWorker).toHaveBeenCalledOnce();
  });
});

describe('AlertsProvider', () => {
  it('استطلاع الخلفية أقرب من دقيقتين: Chrome يجمّد التبويب الخامل لخمس دقائق', () => {
    // الثابت غير مُصدَّر، ويُكتب كجداء مثل 70 * 1000
    const provider = source('components/notifications/AlertsProvider.tsx');
    const factors = /BACKGROUND_POLL_INTERVAL\s*=\s*([\d_]+(?:\s*\*\s*[\d_]+)*);/.exec(provider)?.[1].split('*');
    const interval = factors?.reduce((product, factor) => product * Number(factor.replaceAll('_', '')), 1);
    expect(interval).toBeGreaterThan(0);
    expect(interval).toBeLessThanOrEqual(120_000);
  });
});
