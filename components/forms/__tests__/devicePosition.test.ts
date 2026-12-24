import { afterEach, expect, it, vi } from 'vitest';
import { readDevicePosition } from '../devicePosition';

afterEach(() => vi.unstubAllGlobals());

it.each([
  [1, /لم يُسمح بالوصول إلى موقعك/],
  [3, /^تعذّر قراءة الموقع، حاول مرة أخرى$/],
])('فشل قراءة الموقع (رمز %i): سببه بالعربية', async (code, message) => {
  const getCurrentPosition = (_done: unknown, fail: (error: { code: number }) => void) => fail({ code });
  vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });
  await expect(readDevicePosition()).rejects.toMatch(message);
});

it('متصفح بلا تحديد موقع', async () => {
  vi.stubGlobal('navigator', {});
  await expect(readDevicePosition()).rejects.toBe('هذا المتصفح لا يدعم تحديد الموقع');
});
