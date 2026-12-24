import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cacheBump,
  cachedCount,
  cachedLoad,
  cacheGeneration,
  cacheGet,
  cacheKey,
  cacheSet,
} from '@/lib/cache';
import { stubLocalStorage } from './helpers/storage';

let storage: Storage;

beforeEach(() => {
  storage = stubLocalStorage();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('القراءة والكتابة', () => {
  it('فارغ يرجع null', () => {
    expect(cacheGet('nope:key')).toBeNull();
  });

  it('إدخال فاسد يرجع null', () => {
    cacheSet('broken', 'v1');
    const storageKey = storage.key(0)!;
    storage.setItem(storageKey, '{corrupted');
    expect(cacheGet('broken')).toBeNull();
  });

  it('نسخة أقدم من يوم تُتجاهل', () => {
    vi.useFakeTimers({ now: new Date('2026-09-23T10:00:00') });
    cacheSet('old', 'v1');
    vi.setSystemTime(new Date('2026-09-24T09:59:00'));
    expect(cacheGet('old')).toBe('v1');
    vi.setSystemTime(new Date('2026-09-24T10:01:00'));
    expect(cacheGet('old')).toBeNull();
  });
});

describe('الإبطال بالأجيال', () => {
  it('cacheKey يقرأ المخزون', () => {
    cacheSet(cacheKey('dom', 'x'), 'v1');
    expect(cacheGet(cacheKey('dom', 'x'))).toBe('v1');
  });

  it('cacheBump يبطل النطاق وحده', () => {
    cacheSet(cacheKey('dom', 'x'), 'v1');
    cacheSet(cacheKey('other', 'x'), 'v1');
    const before = cacheGeneration('dom');
    cacheBump('dom');
    expect(cacheGeneration('dom')).not.toBe(before);
    expect(cacheGet(cacheKey('dom', 'x'))).toBeNull();
    expect(cacheGet(cacheKey('other', 'x'))).toBe('v1');
  });
});

describe('cachedLoad', () => {
  const offline = () => Promise.reject(new Error('offline'));

  it('أول مرة: شبكة فقط باستدعاء واحد وتطبيق واحد', async () => {
    const fetcher = vi.fn().mockResolvedValue({ n: 1 });
    const apply = vi.fn();
    await cachedLoad('k1', fetcher, apply);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(apply.mock.calls).toEqual([[{ n: 1 }, 'network']]);
  });

  it('ثانية: الكاش أولاً ثم الشبكة', async () => {
    await cachedLoad('k1', async () => ({ n: 1 }), () => {});
    const apply = vi.fn();
    await cachedLoad('k1', async () => ({ n: 2 }), apply);
    expect(apply.mock.calls).toEqual([[{ n: 1 }, 'cache'], [{ n: 2 }, 'network']]);
    expect(cacheGet('k1')).toEqual({ n: 2 });
  });

  it('فشل مع كاش يبقي المعروض بلا خطأ', async () => {
    cacheSet('k1', { n: 1 });
    const apply = vi.fn();
    await cachedLoad('k1', offline, apply);
    expect(apply.mock.calls).toEqual([[{ n: 1 }, 'cache']]);
    expect(cacheGet('k1')).toEqual({ n: 1 });
  });

  it('نسخة ناقصة تُعرض ولا تُخزَّن فوق الكاملة', async () => {
    cacheSet('k1', { part: 5 });
    const apply = vi.fn();
    await cachedLoad<{ part: number | null }>('k1', async () => ({ part: null }), apply, (data) => data.part !== null);
    expect(apply.mock.calls).toEqual([[{ part: 5 }, 'cache'], [{ part: null }, 'network']]);
    expect(cacheGet('k1')).toEqual({ part: 5 });
  });

  it('فشل بلا كاش يرمي الخطأ للصفحة', async () => {
    const apply = vi.fn();
    await expect(cachedLoad('k2', offline, apply)).rejects.toThrow('offline');
    expect(apply).not.toHaveBeenCalled();
  });
});

describe('cachedCount', () => {
  it('يعيد المخزون ضمن المدة ويعدّ من جديد بعدها', async () => {
    vi.useFakeTimers({ now: new Date('2026-09-23T10:00:00') });
    const count = vi.fn().mockResolvedValueOnce(3).mockResolvedValueOnce(4);
    expect(await cachedCount('c', 60_000, count)).toBe(3);
    vi.advanceTimersByTime(59_000);
    expect(await cachedCount('c', 60_000, count)).toBe(3);
    vi.advanceTimersByTime(2_000);
    expect(await cachedCount('c', 60_000, count)).toBe(4);
  });

  it('الصفر عدد صحيح يُخزَّن', async () => {
    const count = vi.fn().mockResolvedValue(0);
    await cachedCount('c', 60_000, count);
    expect(await cachedCount('c', 60_000, count)).toBe(0);
    expect(count).toHaveBeenCalledOnce();
  });
});
