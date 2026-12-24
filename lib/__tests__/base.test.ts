import { describe, expect, it } from 'vitest';
import { PAGE_SIZE, resolvePage } from '@/lib/data/base';

describe('resolvePage', () => {
  it('صغيرة: كل العناصر ولا مزيد', () => {
    expect(resolvePage([1, 2, 3], 1, 20)).toEqual({ items: [1, 2, 3], hasMore: false });
  });

  it('تقتطع 20 ويوجد مزيد', () => {
    const items = Array.from({ length: 25 }, (_, i) => i);
    expect(resolvePage(items, 1, 20)).toEqual({ items: items.slice(0, 20), hasMore: true });
  });

  it('صفحة ممتلئة تماماً بلا مزيد', () => {
    const items = Array.from({ length: 20 }, (_, i) => i);
    expect(resolvePage(items, 1, 20)).toEqual({ items, hasMore: false });
  });

  it('PAGE_SIZE', () => {
    expect(PAGE_SIZE).toBe(20);
  });
});
