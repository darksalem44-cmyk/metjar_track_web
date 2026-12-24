import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => import('./helpers/supabase'));

/** الوحدة تحفظ وعد تسجيل عامل الخدمة، فيبدأ كل اختبار بنسخة جديدة منها. */
let push: typeof import('@/lib/push');

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('navigator', {});
  push = await import('@/lib/push');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Notification بإذن محدد، ويسجّل ما يُعرض منه مباشرة. */
function stubNotification(permission: NotificationPermission) {
  const shown = vi.fn();
  const requestPermission = vi.fn<() => Promise<NotificationPermission>>();
  vi.stubGlobal(
    'Notification',
    class {
      static permission = permission;
      static requestPermission = requestPermission;
      constructor(title: string, options: NotificationOptions) {
        shown(title, options);
      }
    },
  );
  return { shown, requestPermission };
}

function stubServiceWorker({ registered }: { registered: boolean }) {
  const registration = { active: {}, showNotification: vi.fn().mockResolvedValue(undefined) };
  const register = vi.fn().mockResolvedValue(registration);
  vi.stubGlobal('navigator', {
    serviceWorker: {
      getRegistration: async () => (registered ? registration : undefined),
      register,
      ready: Promise.resolve(registration),
    },
  });
  return { registration, register };
}

describe('الدعم والإعداد', () => {
  it('pushSupported بلا عامل خدمة', () => {
    expect(push.pushSupported()).toBe(false);
  });

  it('pushConfigured بلا مفتاح', () => {
    vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', '');
    expect(push.pushConfigured()).toBe(false);
  });

  it('pushConfigured بمفتاح من البيئة', () => {
    vi.stubEnv('NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'BEl62i');
    expect(push.pushConfigured()).toBe(true);
  });
});

describe('urlBase64ToUint8Array', () => {
  const bytesOf = (base64: string) => new Uint8Array(Buffer.from(base64, 'base64'));

  it('مفتاح VAPID: 65 بايت تبدأ بـ 0x04', () => {
    const bytes = push.urlBase64ToUint8Array(
      'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
    );
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes).toHaveLength(65);
    expect(bytes[0]).toBe(0x04);
    expect(bytes).toEqual(
      bytesOf('BEl62iUYgUivxIkv69yViEuiBIa+Ib9+SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U='),
    );
  });

  it('استبدال - و _', () => {
    expect(push.urlBase64ToUint8Array('a-b_')).toEqual(bytesOf('a+b/'));
  });

  it('حشوة قصيرة', () => {
    expect(push.urlBase64ToUint8Array('a-b')).toEqual(bytesOf('a+b='));
  });
});

describe('إذن إشعار النظام', () => {
  it('systemPermission unsupported بلا Notification', async () => {
    expect(push.systemNotificationsSupported()).toBe(false);
    expect(push.systemPermission()).toBe('unsupported');
    expect(await push.requestSystemPermission()).toBe('unsupported');
  });

  it('المحسوم سابقاً يعود بلا سؤال المستخدم', async () => {
    const { requestPermission } = stubNotification('granted');
    expect(push.systemNotificationsSupported()).toBe(true);
    expect(push.systemPermission()).toBe('granted');
    expect(await push.requestSystemPermission()).toBe('granted');
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('غير المحسوم يسأل المستخدم ويعيد جوابه', async () => {
    const { requestPermission } = stubNotification('default');
    requestPermission.mockResolvedValue('denied');
    expect(await push.requestSystemPermission()).toBe('denied');
  });

  it('hint لكل حالة', () => {
    expect(push.systemPermissionHints.granted).toContain('مسموح');
    expect(push.systemPermissionHints.denied).toContain('يمنع');
  });
});

describe('showSystemNotification', () => {
  const critical = { title: 'حرج', body: 'نص', tag: 'mt-alert-crit', requireInteraction: true };

  it('لا تفعل شيئاً بلا إذن', async () => {
    const { shown } = stubNotification('denied');
    const { registration } = stubServiceWorker({ registered: true });
    expect(await push.showSystemNotification(critical)).toBe(false);
    expect(shown).not.toHaveBeenCalled();
    expect(registration.showNotification).not.toHaveBeenCalled();
  });

  it('بلا عامل خدمة تسقط إلى new Notification', async () => {
    const { shown } = stubNotification('granted');
    expect(await push.showSystemNotification({ title: 'تنبيه', body: 'نص', tag: 'mt-alert-x' })).toBe(true);
    expect(shown).toHaveBeenCalledExactlyOnceWith('تنبيه', expect.objectContaining({ body: 'نص', tag: 'mt-alert-x' }));
  });

  it('تفضّل عامل الخدمة: يبقى الإشعار على الشاشة بصوت ومن اليمين لليسار', async () => {
    const { shown } = stubNotification('granted');
    const { registration } = stubServiceWorker({ registered: true });
    expect(await push.showSystemNotification(critical)).toBe(true);
    expect(registration.showNotification).toHaveBeenCalledExactlyOnceWith(
      'حرج',
      expect.objectContaining({ body: 'نص', tag: 'mt-alert-crit', requireInteraction: true, silent: false, dir: 'rtl' }),
    );
    expect(shown).not.toHaveBeenCalled();
  });
});

describe('ensureServiceWorker', () => {
  it('يعيد التسجيل القائم بلا تسجيل جديد', async () => {
    const { registration, register } = stubServiceWorker({ registered: true });
    expect(await push.ensureServiceWorker()).toBe(registration);
    expect(register).not.toHaveBeenCalled();
  });

  it('يسجّل /sw.js مرة واحدة مهما تكرر الاستدعاء', async () => {
    const { registration, register } = stubServiceWorker({ registered: false });
    const results = await Promise.all([push.ensureServiceWorker(), push.ensureServiceWorker()]);
    expect(results).toEqual([registration, registration]);
    expect(register).toHaveBeenCalledExactlyOnceWith('/sw.js');
  });
});
