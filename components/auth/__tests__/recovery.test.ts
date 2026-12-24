import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newPasswordErrors, parseRecoveryLink, recoveryRedirect } from '../recoveryLink';
import { finishRecovery, openRecoverySession } from '../recoverySession';

const auth = vi.hoisted(() => ({ setSession: vi.fn(), verifyOtp: vi.fn(), getSession: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { auth } }));

const PAGE = 'https://mtrack.trend-sy.com/reset-password';
const TOKENS = 'access_token=a.b.c&expires_in=3600&refresh_token=r1&token_type=bearer';
const EXPIRED = 'error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid';

describe('parseRecoveryLink', () => {
  it('رموز الجلسة بعد #', () => {
    expect(parseRecoveryLink(`${PAGE}#${TOKENS}&type=recovery`)).toEqual({
      kind: 'session',
      accessToken: 'a.b.c',
      refreshToken: 'r1',
    });
  });

  it('token_hash بعد ؟', () => {
    expect(parseRecoveryLink(`${PAGE}?token_hash=h1&type=recovery`)).toEqual({ kind: 'token', tokenHash: 'h1' });
  });

  it('رابط منتهٍ', () => {
    expect(parseRecoveryLink(`${PAGE}#${EXPIRED}`)).toEqual({ kind: 'rejected' });
  });

  it.each([
    ['بلا رموز', PAGE],
    ['رابط دخول لا استعادة', `${PAGE}#${TOKENS}&type=magiclink`],
    ['رابط طلبه تطبيق الموبايل', `${PAGE}?code=c1`],
    ['رموز ناقصة', `${PAGE}#access_token=a&type=recovery`],
  ])('ليس رابط استعادة صالحاً: %s', (_name, href) => {
    expect(parseRecoveryLink(href)).toBeNull();
  });
});

describe('recoveryRedirect', () => {
  it('رابط وصل إلى الصفحة الرئيسية ينتقل برموزه كما هي', () => {
    expect(recoveryRedirect(`https://mtrack.trend-sy.com/#${TOKENS}&type=recovery`)).toBe(
      `/reset-password#${TOKENS}&type=recovery`,
    );
    expect(recoveryRedirect(`https://mtrack.trend-sy.com/?token_hash=h1&type=recovery`)).toBe(
      '/reset-password?token_hash=h1&type=recovery',
    );
  });

  it('الروابط العادية تبقى', () => {
    expect(recoveryRedirect('https://mtrack.trend-sy.com/products?price=0')).toBeNull();
  });

  it('لا ينقل صفحة الاستعادة إلى نفسها', () => {
    expect(recoveryRedirect(`${PAGE}?token_hash=h1&type=recovery`)).toBeNull();
  });
});

describe('newPasswordErrors', () => {
  it.each([
    ['', '', { password: 'أدخل كلمة المرور الجديدة', confirmation: 'أكّد كلمة المرور' }],
    ['1234567', '1234567', { password: 'كلمة المرور يجب أن تكون 8 محارف على الأقل' }],
    ['12345678', '12345679', { confirmation: 'كلمتا المرور غير متطابقتين' }],
    ['12345678', '12345678', {}],
  ])('%s / %s', (password, confirmation, expected) => {
    expect(newPasswordErrors(password, confirmation)).toEqual(expected);
  });
});

describe('openRecoverySession', () => {
  const replaceState = vi.fn();
  const expired = new AuthApiError('expired', 403, 'otp_expired');
  let storage: Map<string, string>;

  beforeEach(() => {
    storage = new Map();
    vi.stubGlobal('window', { history: { replaceState }, location: { pathname: '/reset-password' } });
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetAllMocks();
  });

  it('يفتح الجلسة ويزيل الرموز من العنوان', async () => {
    auth.setSession.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    expect(await openRecoverySession(`${PAGE}#${TOKENS}&type=recovery`)).toBe('opened');
    expect(auth.setSession).toHaveBeenCalledWith({ access_token: 'a.b.c', refresh_token: 'r1' });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/reset-password');
  });

  it('token_hash يُتحقق منه كاستعادة', async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    expect(await openRecoverySession(`${PAGE}?token_hash=h1&type=recovery`)).toBe('opened');
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: 'recovery', token_hash: 'h1' });
  });

  it.each([
    ['انقطاع الشبكة', new AuthRetryableFetchError('Failed to fetch', 0)],
    ['عطل الخادم', new AuthApiError('unexpected failure', 500, 'unexpected_failure')],
    ['كثرة الطلبات', new AuthApiError('rate limit', 429, 'over_request_rate_limit')],
  ])('%s لا يحرق الرابط: رموزه تبقى والمحاولة التالية تفتحه', async (_name, error) => {
    for (const [href, open] of [
      [`${PAGE}#${TOKENS}&type=recovery`, auth.setSession],
      [`${PAGE}?token_hash=h1&type=recovery`, auth.verifyOtp],
    ] as const) {
      replaceState.mockClear();
      open.mockResolvedValueOnce({ data: { user: null }, error });
      expect(await openRecoverySession(href)).toBe('offline');
      expect(replaceState).not.toHaveBeenCalled();

      open.mockResolvedValueOnce({ data: { user: { id: 'u1' } }, error: null });
      expect(await openRecoverySession(href)).toBe('opened');
      expect(replaceState).toHaveBeenCalledOnce();
    }
  });

  it('الرابط المنتهي أو المرفوض لا يفتح شيئاً', async () => {
    auth.verifyOtp.mockResolvedValue({ data: { user: null }, error: expired });
    expect(await openRecoverySession(`${PAGE}?token_hash=h1&type=recovery`)).toBe('invalid');
    expect(await openRecoverySession(`${PAGE}#${EXPIRED}`)).toBe('invalid');
    expect(auth.setSession).not.toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledTimes(2);
  });

  it('جلسة دخول عادية بلا رابط لا تكفي', async () => {
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } });
    expect(await openRecoverySession(PAGE)).toBe('invalid');
  });

  it('تحديث الصفحة يكمل الاستعادة لصاحبها فقط، وتنتهي بعد الحفظ', async () => {
    auth.setSession.mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    await openRecoverySession(`${PAGE}#${TOKENS}&type=recovery`);

    auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } });
    expect(await openRecoverySession(PAGE)).toBe('opened');
    auth.getSession.mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) });
    expect(await openRecoverySession(PAGE)).toBe('offline');
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'u2' } } } });
    expect(await openRecoverySession(PAGE)).toBe('invalid');

    finishRecovery();
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } });
    expect(await openRecoverySession(PAGE)).toBe('invalid');
  });
});
