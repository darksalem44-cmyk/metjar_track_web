import { describe, expect, it } from 'vitest';
import { formatPrice } from '@/lib/format';

describe('formatPrice', () => {
  it.each([
    ['صحيح', 1500, 'SYP', '1,500 ل.س'],
    ['آلاف', 85000, 'SYP', '85,000 ل.س'],
    ['ملايين', 1234567, 'SYP', '1,234,567 ل.س'],
    ['عشري', 15.25, 'USD', '15.25 $'],
    ['عشري بخانتين', 3.75, 'USD', '3.75 $'],
    ['يُقرَّب إلى خانتين', 3.756, 'USD', '3.76 $'],
    ['بلا أصفار زائدة', 3.5, 'TRY', '3.5 ل.ت'],
    ['أقل من ألف بلا فاصلة', 999, 'SYP', '999 ل.س'],
  ])('%s', (_name, price, currency, expected) => {
    expect(formatPrice(price, currency)).toBe(expected);
  });

  it('العملة الافتراضية الليرة السورية', () => {
    expect(formatPrice(1500)).toBe('1,500 ل.س');
  });

  it('يقبل رمز العملة الجاهز للعرض', () => {
    expect(formatPrice(1500, 'ل.س')).toBe('1,500 ل.س');
  });
});
