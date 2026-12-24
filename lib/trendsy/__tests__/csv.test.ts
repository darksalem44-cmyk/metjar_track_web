import { describe, expect, it } from 'vitest';
import vectors from './spec-vectors.json';
import type { CurrencyCode, TrendsyAttribute, TrendsyCategoryField } from '@/lib/types';
import {
  buildTrendsyFiles,
  CSV_MAX_BYTES,
  hasUnlikelyRate,
  planExport,
  priceMinor,
  sanitizeFileName,
  trendsySkus,
  type ExportProduct,
} from '../csv';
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

type Input = Partial<Parameters<typeof buildTrendsyFiles>[0]>;
/** ملفات التصنيف، برموز محسوبة على منتجاته نفسها. */
const build = ({ products: list = products, ...over }: Input) =>
  buildTrendsyFiles({ category, products: list, skus: trendsySkus(list), params, labels, storeName: 'متجر', ...over });
/** محتوى ملف التصنيف الوحيد. */
const csv = (input: Input) => {
  const files = build(input);
  expect(files).toHaveLength(1);
  return files[0].content;
};
const bytes = (text: string) => new TextEncoder().encode(text).length;
const noFields = { slug: 'x', fields: [] };

describe('محتوى الملف', () => {
  it('يطابق ملف المتجهات المشترك مع الموبايل حرفياً', () => {
    expect(csv({})).toBe(vectors.expected_csv);
  });

  it('السعة مع اسم الصنف إلا إن كان يذكرها أو طال الاسم بها', () => {
    const variantName = (name: string | null, unit: string | null = 'g') => {
      const option = { ...newOption(), price: 1, name, unit, unitValue: unit ? 500 : null };
      return csv({ category: noFields, products: [simple('a', { options: [option] })] }).split('\r\n')[1].split(',')[4];
    };
    expect(variantName('حار')).toBe('حار · 500 غ');
    expect(variantName('كيس 500 غ')).toBe('كيس 500 غ');
    expect(variantName(null)).toBe('500 غ');
    expect(variantName(null, null)).toBe('قميص قطن');
    expect(variantName('ا'.repeat(199))).toBe('ا'.repeat(199));
  });

  it('وصف إنجليزي بلا اسم إنجليزي لا يدخل الملف: ترندسي يرفض الصف كله', () => {
    const english = (nameEn?: string) =>
      csv({ category: noFields, products: [simple('a', { nameEn, description: 'قطن', descriptionEn: 'Cotton' })] })
        .split('\r\n')[1].split(',').slice(1, 4);
    expect(english()).toEqual(['', 'قطن', '']);
    expect(english('Shirt')).toEqual(['Shirt', 'قطن', 'Cotton']);
  });

  it('يترك السعر قبل الخصم فارغاً إن تساوى مع السعر بعد التحويل', () => {
    const product = simple(products[0].id, {
      currency: 'USD',
      options: [{ ...newOption(), price: 1, compareAt: 1.0001 }],
    });
    const row = csv({ category: noFields, products: [product], params: { ...params, usdRate: '13000' } });
    expect(row.split('\r\n')[1].split(',').slice(7, 9)).toEqual(['1300000', '']);
  });
});

describe('trendsySkus', () => {
  const coded = (id: string, ...skus: (string | null)[]) => ({ id, options: skus.map((sku) => ({ ...newOption(), sku })) });

  it('رمز على منتجين يأخذ لاحقة من معرّف كل منهما، ولا يتغيّر بما يُصدَّر معه', () => {
    const all = [coded('aaaaaaaa-1', 'X1'), coded('bbbbbbbb-2', 'X1'), coded('cccccccc-3', 'X2'), coded('dddddddd-4', null)];
    expect([...trendsySkus(all).values()]).toEqual(['X1-AAAAAA', 'X1-BBBBBB', 'X2', 'MT-DDDDDDDD4']);
    expect(trendsySkus([...all].reverse()).get('aaaaaaaa-1')).toBe('X1-AAAAAA');
  });

  it('أصناف منتج متعدد الأصناف تُحسب، والرمز المكرر داخل المنتج نفسه لا', () => {
    expect(trendsySkus([coded('aaaaaaaa-1', 'X1'), coded('bbbbbbbb-2', null, 'X1')]).get('aaaaaaaa-1')).toBe('X1-AAAAAA');
    expect(trendsySkus([coded('aaaaaaaa-1', 'X1', 'X1')]).get('aaaaaaaa-1')).toBe('X1');
  });

  it('الأحرف الكبيرة والصغيرة رمز واحد في ترندسي، والرمز يخرج كما كُتب', () => {
    const all = [coded('aaaaaaaa-1', 'ab-12'), coded('bbbbbbbb-2', 'AB-12'), coded('cccccccc-3', 'ab-13')];
    expect([...trendsySkus(all).values()]).toEqual(['ab-12-AAAAAA', 'AB-12-BBBBBB', 'ab-13']);
  });

  it('رمز مكرر في أقصى طوله يبقى ضمن 50 حرفاً', () => {
    const skus = trendsySkus(['aaaaaaaa', 'bbbbbbbb'].map((id) => coded(id, 'A'.repeat(50))));
    expect([...skus.values()]).toEqual([`${'A'.repeat(43)}-AAAAAA`, `${'A'.repeat(43)}-BBBBBB`]);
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

  it('السعر المحوَّل لا ينزل عن 10 ليرات', () => {
    const rates = { ...params, usdRate: '122', tryRate: '2.9' };
    expect(priceMinor(0.04, 'USD', rates)).toBe(BigInt(1000));
    expect(priceMinor(1, 'TRY', rates)).toBe(BigInt(1000));
    expect(priceMinor(6, 'TRY', rates)).toBe(BigInt(2000));
  });

  it('سعر صرف بالليرة القديمة يُلاحظ', () => {
    expect(hasUnlikelyRate({ usdRate: '122', tryRate: '2.9', defaultStock: 1 })).toBe(false);
    expect(hasUnlikelyRate({ usdRate: '1000', tryRate: '100', defaultStock: 1 })).toBe(false);
    expect(hasUnlikelyRate({ usdRate: '13250', defaultStock: 1 })).toBe(true);
    // الليرة التركية أرخص بكثير من الدولار، فلها حدّها
    expect(hasUnlikelyRate({ tryRate: '100.5', defaultStock: 1 })).toBe(true);
    expect(hasUnlikelyRate({ usdRate: '122', tryRate: '312.5', defaultStock: 1 })).toBe(true);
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
  const input = { storeName: ' أحذية / الشام  ', date: new Date(2026, 11, 4) };

  it('ملف واحد حتى 2000 صف', () => {
    const files = build({ ...input, products: many(2000) });
    expect(files.map((f) => [f.name, f.rows])).toEqual([['trendsy_mens-clothing_أحذية-الشام_2026-12-04.csv', 2000]]);
  });

  it('يقسم ما زاد، وكل ملف له ترويسته', () => {
    const files = build({ ...input, products: many(2001) });
    expect(files.map((f) => [f.name, f.rows])).toEqual([
      ['trendsy_mens-clothing_أحذية-الشام_2026-12-04-1.csv', 2000],
      ['trendsy_mens-clothing_أحذية-الشام_2026-12-04-2.csv', 1],
    ]);
    expect(files[1].content.startsWith('\ufeffname_ar,')).toBe(true);
  });

  it('أوصاف طويلة: يُغلق الملف قبل 5 ميغابايت', () => {
    const files = build({ products: many(1200).map((p) => ({ ...p, description: 'و'.repeat(5000) })) });
    expect(files).toHaveLength(3);
    expect(files.reduce((sum, file) => sum + file.rows, 0)).toBe(1200);
    for (const { content } of files) expect(bytes(content)).toBeLessThanOrEqual(CSV_MAX_BYTES);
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

  it('يعدّ مما سيُصدَّر ما لا يحمله الملف', () => {
    const option = { ...newOption(), price: 1 };
    const packed = { ...option, sku: 'X', unit: 'g', unitValue: 5 };
    const plan = planExport(
      [
        simple('a', { trendsyCategoryId: 'b', options: [packed], extraCategoryIds: ['a'] }),
        simple('b', { trendsyCategoryId: 'b', options: [{ ...option, trackQuantity: false }], extraCategoryIds: [] }),
        simple('not-ready', { trendsyCategoryId: 'b', options: [packed], missing: ['images'] }),
      ],
      params,
      index,
    );
    expect(plan).toMatchObject({ exportable: 2, repeatedSkus: 1, withUnit: 1, withExtraCategories: 1, alwaysAvailable: 1 });
    expect(plan.skus.get('a')).toBe('X-A');
  });
});
