import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const jwt = (expiresAt: number, role: string) =>
  ['{"alg":"HS256","typ":"JWT"}', JSON.stringify({ sub: 'u1', role, exp: expiresAt }), 'sig']
    .map((part) => Buffer.from(part).toString('base64url'))
    .join('.');
const inOneHour = () => Math.floor(Date.now() / 1000) + 3600;
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });

/** أدوار الطلبات التي وصلت إلى الجداول. */
let reached: string[];
let refresh: () => Response;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-24T10:00:00Z') });
  vi.resetModules();
  reached = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.includes('/user')) return json({ id: 'u1', aud: 'authenticated' });
    if (url.includes('/token')) return refresh();
    const token = new Headers(init.headers).get('Authorization')!.split('.')[1];
    const { role } = JSON.parse(Buffer.from(token, 'base64url').toString());
    reached.push(role);
    // جواب قواعد الوصول: من ليس مسجلاً لا يرى صفاً، بلا خطأ
    return json(role === 'authenticated' ? [{ id: 's1' }] : []);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('جلسة تعذّر تجديدها', () => {
  it('القراءة تفشل ولا تعود فارغة، وتعمل بعد عودة الشبكة', async () => {
    const { supabase } = await import('@/lib/supabase');
    await supabase.auth.setSession({ access_token: jwt(inOneHour(), 'authenticated'), refresh_token: 'r1' });
    const read = async () => {
      const answer = supabase.from('stores').select('id').maybeSingle().then((result) => result);
      await vi.advanceTimersByTimeAsync(120_000);
      return answer;
    };
    expect((await read()).data).toEqual({ id: 's1' });

    refresh = () => {
      throw new TypeError('Failed to fetch');
    };
    vi.setSystemTime(Date.now() + 2 * 3600_000);
    const offline = await read();
    expect(offline.data).toBeNull();
    expect(offline.error?.message).toContain('Failed to fetch');

    refresh = () =>
      json({ access_token: jwt(inOneHour(), 'authenticated'), refresh_token: 'r2', expires_in: 3600, token_type: 'bearer', user: { id: 'u1' } });
    await vi.advanceTimersByTimeAsync(120_000);
    expect((await read()).data).toEqual({ id: 's1' });
    expect(new Set(reached)).toEqual(new Set(['authenticated']));
  });
});
