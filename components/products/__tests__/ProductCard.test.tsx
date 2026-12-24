import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { emptyLabels, trendsyLabels } from '@/lib/trendsy/reference';
import type { Product, ProductOption } from '@/lib/types';
import { optionsCountText, ProductCard } from '../ProductCard';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const option = (over: Partial<ProductOption>): ProductOption => ({
  key: 'k', name: null, values: [], price: null, compareAt: null, stockQty: null, trackQuantity: true, sku: null, unit: null, unitValue: null, ...over,
});
const product = (over: Partial<Product>): Product => ({
  id: 'p', storeId: 's', name: 'قميص', price: 0, currency: 'SYP', variants: [], priceOptions: [], imageUrls: [], isBestSeller: false,
  createdBy: 'u', createdAt: '', extraCategoryIds: [], attributes: [], options: [], ...over,
} as Product);
const card = (over: Partial<Product>, labels = emptyLabels, showStore?: boolean) =>
  renderToStaticMarkup(<ProductCard product={product(over)} labels={labels} showStore={showStore} onOpen={() => {}} />);

it('أقل سعر مع «من»، والسعر قبل الخصم مشطوب، والحالة', () => {
  const html = card({
    options: [option({ price: 120000 }), option({ key: 'b', price: 85000, compareAt: 99000 })],
    trendsyMissing: [],
    isBestSeller: true,
  });
  expect(html).toContain('>من 85,000 ل.س</bdi>');
  expect(html).toMatch(/<s [^>]*><bdi>99,000 ل\.س<\/bdi><\/s>/);
  expect(html).toContain('>جاهز</span>');
  expect(html).toContain('الأكثر مبيعاً');
});

it('«بلا سعر» بلون التحذير، وعدد ما ينقص', () => {
  const html = card({ trendsyMissing: ['price', 'images'] });
  expect(html).toMatch(/text-\[var\(--warning\)\]">بلا سعر/);
  expect(html).toContain('>ينقصه 2</span>');
  expect(html).not.toContain('<s ');
});

it('وحدة من وحدات ترندسي تظهر برمزها العربي', () => {
  const labels = trendsyLabels({ attributes: [], units: [{ code: 'sqm', dimension: 'area', symbol: 'م²', nameAr: 'متر مربع', sort: 1 }] });
  expect(card({ unit: 'sqm', unitValue: 2 }, labels)).toContain('>2 م²</p>');
});

it('مع أصناف عدة يظهر عددها لا سعة أولها', () => {
  const sizes = [option({ price: 85000, unit: 'g', unitValue: 500 }), option({ key: 'b', price: 160000, unit: 'kg', unitValue: 1 })];
  const html = card({ unit: 'g', unitValue: 500, options: sizes });
  expect(html).toContain('>صنفان</p>');
  expect(html).not.toContain('500');
  // منتج قديم: السعة الأساسية وسعة إضافية
  expect(card({ unit: 'g', unitValue: 500, price: 10, priceOptions: [{ unit: 'kg', unitValue: 1, price: 20 }] })).toContain('>صنفان</p>');
  expect([1, 2, 3, 10, 11, 100].map(optionsCountText)).toEqual(['صنف واحد', 'صنفان', '3 أصناف', '10 أصناف', '11 صنفاً', '100 صنف']);
});

it('اسم المتجر في قوائم كل المتاجر وحدها', () => {
  const over = { storeName: 'Zara', options: [option({ price: 5, unit: 'kg', unitValue: 2 })] };
  expect(card(over, emptyLabels, true)).toContain('<bdi>Zara</bdi> · 2 كغ</p>');
  expect(card({ storeName: 'Zara' }, emptyLabels, true)).toContain('<bdi>Zara</bdi></p>');
  expect(card(over)).not.toContain('Zara');
});
