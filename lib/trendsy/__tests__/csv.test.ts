import { describe, expect, it } from 'vitest';
import vectors from './spec-vectors.json';
import type { CurrencyCode, TrendsyAttribute, TrendsyCategoryField } from '@/lib/types';
import { buildTrendsyCsv, buildTrendsyFiles, planExport, priceMinor, sanitizeFileName, type ExportProduct } from '../csv';
import { newOption, parseOptions } from '../options';
import { indexReference, trendsyLabels } from '../reference';
import { parseValues } from '../values';

const category = {
  slug: vectors.category.slug,
  fields: vectors.category.fields as TrendsyCategoryField[],
};
const attributes: TrendsyAttribute[] = Object.entries(vectors.attributes).map(([code, a]) => ({
  code,
  labelAr: a.label_ar,
  type: a.type as TrendsyAttribute['type'],
  unit: a.unit ?? undefined,
  options: a.options.map((o) => ({ code: o.code, label: o.label, color: o.color ?? undefined })),
}));
const labels = trendsyLabels({ attributes, units: [] });
const params = {
  usdRate: vectors.params.usd_rate,
  tryRate: vectors.params.try_rate,
  defaultStock: vectors.params.default_stock,
};
const products: ExportProduct[] = vectors.products.map((p) => ({
  id: p.id,
  name: p.name,
  nameEn: p.name_en ?? undefined,
  description: p.description,
  descriptionEn: p.description_en ?? undefined,
  currency: p.currency as CurrencyCode,
  trendsyCategoryId: vectors.category.id,
  attributes: parseValues(p.attributes),
  options: parseOptions(p.options),
  missing: p.currency === 'SYP' ? [] : ['currency'],
}));

const simple = (id: string, over: Partial<ExportProduct> = {}): ExportProduct => ({
  ...products[0],
  id,
  options: [{ ...newOption(), price: 1000 }],
  ...over,
});

describe('buildTrendsyCsv', () => {
  it('يطابق ملف المتجهات المشترك مع الموبايل حرفياً', () => {
    expect(buildTrendsyCsv({ category, products, params, labels })).toBe(vectors.expected_csv);
  });

  it('يميّز الرموز المكررة ولو كانت اللاحقة نفسها مستعملة أو الرمز في أقصى طوله', () => {
    const long = 'A'.repeat(50);
    const skus = ['X', 'X-2', 'X', long, long].map((sku, i) =>
      simple(`0000000${i}-0000-0000-0000-000000000000`, { options: [{ ...newOption(), price: 1, sku }] }),
    );
    const cells = buildTrendsyCsv({ category: { fields: [] }, products: skus, params, labels })
      .trim()
      .split('\r\n')
      .slice(1)
      .map((line) => line.split(',')[6]);
    expect(cells).toEqual(['X', 'X-2', 'X-3', long, `${'A'.repeat(48)}-2`]);
  });

  it('يترك السعر قبل الخصم فارغاً إن تساوى مع السعر بعد التحويل', () => {
    const product = simple(products[0].id, {
      currency: 'USD',
      options: [{ ...newOption(), price: 1, compareAt: 1.0001 }],
    });
    const row = buildTrendsyCsv({ category: { fields: [] }, products: [product], params: { ...params, usdRate: '13000' }, labels });
    expect(row.split('\r\n')[1].split(',').slice(7, 9)).toEqual(['1300000', '']);
  });
});

describe('priceMinor', () => {
  it('حساب عشري دقيق بلا آثار الفاصلة العائمة', () => {
    expect(priceMinor(1.15, 'SYP', params)).toBe(BigInt(115));
    expect(priceMinor(0.07, 'SYP', params)).toBe(BigInt(7));
    expect(priceMinor(1234567890.12, 'SYP', params)).toBe(BigInt('123456789012'));
  });

  it('يقرّب العملة الأجنبية إلى أقرب 10 ليرات والنصف للأعلى', () => {
    expect(priceMinor(1, 'USD', { ...params, usdRate: '13004.99' })).toBe(BigInt(1300000));
    expect(priceMinor(1, 'USD', { ...params, usdRate: '13005' })).toBe(BigInt(1301000));
  });

  it('يقبل سعر صرف مكتوباً بأرقام عربية، ويرفض الفارغ والصفر', () => {
    expect(priceMinor(2, 'TRY', { ...params, tryRate: '٣١٢٫٥' })).toBe(BigInt(63000));
    expect(priceMinor(2, 'TRY', { ...params, tryRate: '' })).toBeNull();
    expect(priceMinor(2, 'TRY', { ...params, tryRate: '0' })).toBeNull();
    expect(priceMinor(null, 'SYP', params)).toBeNull();
  });
});

describe('buildTrendsyFiles', () => {
  const many = (count: number) =>
    Array.from({ length: count }, (_, i) => simple(`${String(i).padStart(8, '0')}-0000-0000-0000-000000000000`));
  const input = { category, params, labels, storeName: ' أحذية / الشام  ', date: new Date(2026, 11, 4) };

  it('ملف واحد حتى 2000 صف', () => {
    const files = buildTrendsyFiles({ ...input, products: many(2000) });
    expect(files.map((f) => [f.name, f.rows])).toEqual([['trendsy_mens-clothing_أحذية-الشام_2026-12-04.csv', 2000]]);
  });

  it('يقسم ما زاد، وكل ملف له ترويسته', () => {
    const files = buildTrendsyFiles({ ...input, products: many(2001) });
    expect(files.map((f) => [f.name, f.rows])).toEqual([
      ['trendsy_mens-clothing_أحذية-الشام_2026-12-04-1.csv', 2000],
      ['trendsy_mens-clothing_أحذية-الشام_2026-12-04-2.csv', 1],
    ]);
    expect(files[1].content.startsWith('\ufeffname_ar,')).toBe(true);
  });

  it('اسم متجر لا يصلح لاسم ملف', () => {
    expect(sanitizeFileName('///')).toBe('store');
  });
});

describe('planExport', () => {
  const leaf = (id: string, sort: number) => ({
    id, slug: id, rootId: 'r', nameAr: id, pathAr: id, depth: 1, sort, isLeaf: true, isActive: true, fields: [],
  });
  const index = indexReference({ attributes: [], units: [], markets: [], categories: [leaf('b', 2), leaf('a', 1)] });

  it('يفصل الجاهز عن الناقص ومتعدد الأصناف وناقص سعر الصرف', () => {
    const item = (over: Partial<ExportProduct> = {}) => simple(products[0].id, { trendsyCategoryId: 'b', ...over });
    const plan = planExport(
      [
        item(),
        item({ missing: ['price', 'currency'] }),
        item({ trendsyCategoryId: undefined }),
        item({ trendsyCategoryId: 'لا تعرفه المراجع' }),
        item({ options: [newOption(), newOption()] }),
        item({ trendsyCategoryId: 'a', currency: 'USD', missing: ['currency'] }),
        item({ currency: 'TRY', missing: ['currency'] }),
      ],
      { usdRate: '13000', defaultStock: 10 },
      index,
    );
    expect(plan).toMatchObject({ exportable: 2, notReady: 3, multiOption: 1, missingRate: 1 });
    expect(plan.groups.map((g) => [g.category.id, g.products.length])).toEqual([['a', 1], ['b', 1]]);
  });
});
