import { describe, expect, it } from 'vitest';
import { paginationWindow } from '@/components/ui/controls';

const gap = 'ellipsis';

describe('paginationWindow', () => {
  it.each([
    ['total=0', 1, 0, []],
    ['total=1', 0, 1, [1]],
    ['total=7 كل الأرقام بلا فواصل', 3, 7, [1, 2, 3, 4, 5, 6, 7]],
    ['total=8 قرب الوسط يلاصق البداية', 4, 8, [1, 2, 3, 4, 5, gap, 8]],
    ['total=8 قرب البداية', 1, 8, [1, 2, 3, 4, 5, gap, 8]],
    ['total=8 قرب النهاية', 8, 8, [1, gap, 4, 5, 6, 7, 8]],
    ['total=100 وسط (55)', 55, 100, [1, gap, 53, 54, 55, 56, 57, gap, 100]],
    ['total=100 على حدّ النهاية (97) بلا زر زائد', 97, 100, [1, gap, 96, 97, 98, 99, 100]],
    ['total=100 أول صفحة', 1, 100, [1, 2, 3, 4, 5, gap, 100]],
    ['total=100 آخر صفحة', 100, 100, [1, gap, 96, 97, 98, 99, 100]],
    ['current خارج المدى يُثبّت', 999, 100, [1, gap, 96, 97, 98, 99, 100]],
  ])('%s', (_name, current, total, expected) => {
    expect(paginationWindow(current, total)).toEqual(expected);
  });
});
