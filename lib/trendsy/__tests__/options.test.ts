import { describe, expect, it } from 'vitest';
import type { Product, ProductOption, TrendsyCategory } from '@/lib/types';
import {
  copyOptionDraft,
  draftToInput,
  newOptionDraft,
  newProductDraft,
  optionToDraft,
  productToDraft,
  validateDraft,
  type OptionDraft,
} from '../draft';
import { readinessBadge, missingLabel, isReadinessFilter, readinessFilterOptions } from '../missing';
import { effectiveOptions, legacyColumns, newOption, optionLabel, optionTitle, parseOptions, productPrice, serialiseOptions } from '../options';
import { trendsyLabels } from '../reference';

const labels = trendsyLabels({
  attributes: [
    { code: 'colour', labelAr: 'اللون', type: 'select', options: [{ code: 'red', label: 'أحمر', color: '#FF0000' }] },
    { code: 'volume', labelAr: 'الحجم', type: 'number', unit: 'ml', options: [] },
  ],
  units: [
    { code: 'ml', dimension: 'volume', symbol: 'مل', nameAr: 'مليلتر', sort: 1 },
    { code: 'box', dimension: 'count', symbol: 'صندوق', nameAr: 'صندوق', sort: 2 },
  ],
});

const ID = '0a1b2c3d-4e5f-4711-8899-aabbccddeeff';
const UUID = /^[0-9a-f-]{36}$/;
const product = (over: Partial<Product> = {}): Product => ({
  id: ID, storeId: 's', name: 'منتج', price: 100, currency: 'SYP', variants: [], priceOptions: [], imageUrls: [], isBestSeller: false,
  createdBy: '', createdAt: '', updatedAt: '', extraCategoryIds: [], attributes: [], options: [], ...over,
});
const option = (over: Partial<ProductOption> = {}): ProductOption => ({ ...newOption(), ...over });
/** تصنيف حقوله codes: اللون والحجم على مستوى الصنف، وما سواهما على مستوى المنتج. */
const category = (id: string, codes: string[]): TrendsyCategory => ({
  id, slug: id, rootId: 'r', nameAr: id, pathAr: id, depth: 1, sort: 1, isLeaf: true, isActive: true,
  fields: codes.map((code) => ({ code, level: ['colour', 'volume'].includes(code) ? 'variant' : 'product', required: false })),
});

describe('effectiveOptions', () => {
  const summary = (p: Product) => effectiveOptions(p).map((o) => [o.key.replace(ID, ''), o.name, o.price, o.unitValue, o.unit]);

  it('منتج قديم بسيط، والسعر 0 يعني بلا سعر', () => {
    expect(summary(product({ price: 0, unit: 'g', unitValue: 500 }))).toEqual([['', null, null, 500, 'g']]);
  });

  it('متغير واحد يصبح اسم الصنف', () => {
    expect(summary(product({ variants: ['أحمر'] }))).toEqual([['', 'أحمر', 100, null, null]]);
  });

  it('متغيرات بلا سعات: يسقط الصنف الأساسي', () => {
    expect(summary(product({ variants: ['أ', 'ب'] }))).toEqual([[':v0', 'أ', 100, null, null], [':v1', 'ب', 100, null, null]]);
  });

  it('سعات ومتغيرات معاً', () => {
    const p = product({ unit: 'g', unitValue: 250, priceOptions: [{ unit: 'g', unitValue: 500, price: 180 }], variants: ['أ', 'ب'] });
    expect(summary(p)).toEqual([
      ['', null, 100, 250, 'g'],
      [':p0', null, 180, 500, 'g'],
      [':v0', 'أ', 100, 250, 'g'],
      [':v1', 'ب', 100, 250, 'g'],
    ]);
  });

  it('options المخزّنة تلغي الأعمدة القديمة', () => {
    const options = [option({ price: 7 })];
    expect(effectiveOptions(product({ options, variants: ['أ', 'ب'] }))).toBe(options);
  });
});

describe('التخزين', () => {
  it('المفاتيح والقيم غير المعروفة تعود كما قُرئت', () => {
    const stored = [
      {
        key: '5b1c2d3e-0000-4000-8000-000000000001', name: null, values: [{ code: 'new_code', option_codes: ['x'] }], price: 5.5, compare_at: 6,
        stock_qty: 0, track_quantity: true, sku: 'A-1', unit: 'ml', unit_value: 500, barcode_type: 'ean13',
      },
    ];
    expect(serialiseOptions(parseOptions(stored))).toEqual(stored);
  });

  it('مفاتيح الأصناف المولّدة تصبح معرّفات جديدة', () => {
    const saved = serialiseOptions(effectiveOptions(product({ priceOptions: [{ unit: 'g', unitValue: 1, price: 2 }] })), ID);
    expect(saved.every((o) => UUID.test(String(o.key)) && o.key !== ID)).toBe(true);
  });

  it('المتوفر دائماً بلا كمية، والوحدة بلا كميتها لا تُحفظ', () => {
    const [saved] = serialiseOptions([option({ trackQuantity: false, stockQty: 5, unit: 'g', unitValue: null })]);
    expect(saved).toMatchObject({ stock_qty: null, track_quantity: false, unit: null, unit_value: null });
  });
});

describe('optionLabel', () => {
  it('الاسم ثم القيم ثم السعة', () => {
    const values = [{ code: 'colour', optionCodes: ['red'] }, { code: 'volume', number: '500' }, { code: 'x', boolean: true }];
    expect(optionLabel(option({ name: ' طقم ', values }), labels)).toBe('طقم');
    expect(optionLabel(option({ values, unit: 'g', unitValue: 5 }), labels)).toBe('أحمر · 500 مل');
    expect(optionLabel(option({ unit: 'g', unitValue: 500 }), labels)).toBe('500 غ');
    expect(optionLabel(option({ unit: 'box', unitValue: 2 }), labels)).toBe('2 صندوق');
    expect(optionLabel(option(), labels)).toBe('');
    expect(optionTitle(option(), 1, labels)).toBe('صنف 2');
  });
});

describe('legacyColumns', () => {
  it('صنف واحد بلا اسم', () => {
    expect(legacyColumns([option({ price: 9, unit: 'g', unitValue: 5 })], labels)).toEqual({
      price: 9, unit_value: 5, unit: 'g', variants: [], price_options: [],
    });
  });

  it('أقل سعر، وصفر إن بقي صنف بلا سعر، وعناوين بلا تكرار', () => {
    const options = [option({ price: 9, name: 'أ' }), option({ price: 7, name: 'ب' }), option({ price: 8, name: 'أ' })];
    expect(legacyColumns(options, labels)).toMatchObject({ price: 7, variants: ['أ', 'ب'], unit: null });
    expect(legacyColumns([...options, option({ name: 'ج' })], labels).price).toBe(0);
  });
});

describe('productPrice', () => {
  it('سعر واحد أو «من» أو «بلا سعر»', () => {
    expect(productPrice(product({ options: [option({ price: 85000, compareAt: 90000 })] }))).toEqual({
      text: '85,000 ل.س', priced: true, compareAt: '90,000 ل.س',
    });
    expect(productPrice(product({ options: [option({ price: 9 }), option({ price: 7 }), option()] })).text).toBe('من 7 ل.س');
    expect(productPrice(product({ options: [option({ price: 7 }), option({ price: 7 })] })).text).toBe('7 ل.س');
    expect(productPrice(product({ price: 0 }))).toEqual({ text: 'بلا سعر', priced: false });
  });
});

describe('validateDraft', () => {
  const draft = (over: Partial<OptionDraft> = {}, name = 'منتج') =>
    newProductDraft({ name, options: [{ ...newOptionDraft(), key: 'k', ...over }] });
  const optionError = (over: Partial<OptionDraft>) => validateDraft(draft(over), {})?.options.k;

  it('الاسم وحده يكفي', () => {
    expect(validateDraft(draft(), {})).toBeNull();
    expect(validateDraft(draft({}, '  '), {})?.name).toBe('اسم المنتج مطلوب');
    expect(validateDraft(draft({}, 'س'.repeat(201)), {})?.name).toBeTruthy();
  });

  it('يقبل الأرقام العربية', () => {
    expect(validateDraft(draft({ price: '٨٥٬٠٠٠', compareAt: '٩٠٠٠٠', stockQty: '١٢', unit: 'g', unitValue: '٠٫٥', sku: '٦٢٨١' }), {})).toBeNull();
  });

  it('أخطاء الصنف', () => {
    expect(optionError({ price: 'abc' })).toEqual({ price: 'السعر غير صحيح' });
    expect(optionError({ price: '-1' })?.price).toBeTruthy();
    expect(optionError({ price: '10', compareAt: '10' })?.compareAt).toBe('السعر قبل الخصم يجب أن يكون أعلى من السعر');
    expect(optionError({ compareAt: '5' })).toBeUndefined();
    expect(optionError({ compareAt: '0' })?.compareAt).toBeTruthy();
    expect(optionError({ stockQty: '1.5' })?.stockQty).toBeTruthy();
    expect(optionError({ stockQty: '1000001' })?.stockQty).toBeTruthy();
    expect(optionError({ stockQty: 'x', trackQuantity: false })).toBeUndefined();
    expect(optionError({ sku: 'رمز' })?.sku).toBe('أحرف إنجليزية وأرقام فقط');
    expect(optionError({ unit: 'g' })?.unitValue).toBeTruthy();
    expect(optionError({ unitValue: '5' })?.unit).toBeTruthy();
    expect(optionError({ unit: 'g', unitValue: '0' })?.unitValue).toBeTruthy();
  });

  it('قيمة غير صحيحة في حقل ظاهر تمنع الحفظ', () => {
    const wrong = draft({ values: [{ code: 'volume', number: 'كبير' }] });
    wrong.attributes = [{ code: 'power_watt', number: '1.23456' }];
    const errors = validateDraft(wrong, { category: category('c1', ['volume', 'power_watt']) });
    expect(errors?.options.k?.values).toHaveProperty('volume');
    expect(errors?.attributes).toHaveProperty('power_watt');
  });

  it('صنفان متطابقان بترتيب قيم مختلف مكرران، والسعر لا يفرّق بينهما', () => {
    const a = { ...newOptionDraft(), price: '1', values: [{ code: 'a', text: '1' }, { code: 'b', optionCodes: ['x', 'y'] }] };
    const b = { ...newOptionDraft(), price: '2', values: [{ code: 'b', optionCodes: ['y', 'x'] }, { code: 'a', text: '1' }] };
    const errors = validateDraft(newProductDraft({ name: 'منتج', options: [a, b] }), {});
    expect(errors?.options).toEqual({ [b.key]: { option: 'هذا الصنف مكرر' } });
    expect(validateDraft(newProductDraft({ name: 'منتج', options: [a, { ...b, name: 'آخر' }] }), {})).toBeNull();
  });

  it('رمز مكتوب على صنفين: الخطأ على الثاني، ولو كُتب بأرقام عربية أو بأحرف كبيرة', () => {
    const [a, b, c] = ['6281', ' ٦٢٨١ ', ''].map((sku, i) => ({ ...newOptionDraft(), name: `ص${i}`, sku }));
    const errors = (...options: OptionDraft[]) => validateDraft(newProductDraft({ name: 'منتج', options }), {})?.options;
    expect(errors(a, b, c)).toEqual({ [b.key]: { sku: 'هذا الرمز مستخدم في صنف آخر' } });
    expect(errors(a, c, { ...c, key: 'd', name: 'آخر' })).toBeUndefined();
    expect(errors({ ...a, sku: 'ab-12' }, { ...b, sku: 'AB-12' })?.[b.key].sku).toBe('هذا الرمز مستخدم في صنف آخر');
    const wrong = { ...a, sku: 'رمز' };
    expect(errors(wrong, { ...b, sku: 'رمز' })?.[b.key].sku).toBe('أحرف إنجليزية وأرقام فقط');
  });
});

describe('تغيير التصنيف ثم الحفظ', () => {
  const withColour = category('c1', ['colour', 'power_watt']);
  const withoutColour = category('c2', ['brand']);
  const colours = () =>
    newProductDraft({
      name: 'منتج',
      options: ['red', 'blue'].map((code, i) => ({
        ...newOptionDraft(), key: code, price: `${i + 1}0`, values: [{ code: 'colour', optionCodes: [code] }],
      })),
    });

  it('صنفان لا يفرّقهما إلا حقل لا يملكه التصنيف الجديد مكرران، ومع التصنيف السابق صنفان', () => {
    const draft = colours();
    expect(validateDraft(draft, { category: withColour, previousCategoryId: 'c1' })).toBeNull();
    expect(validateDraft(draft, { category: withoutColour, previousCategoryId: 'c1' })).toEqual({
      attributes: {}, options: { blue: { option: 'هذا الصنف مكرر' } },
    });
    // الاسم يكفي للتفريق بينهما بعد سقوط اللون
    draft.options[1].name = 'أزرق';
    expect(validateDraft(draft, { category: withoutColour, previousCategoryId: 'c1' })).toBeNull();
  });

  it('ما يجتاز الفحص يجتازه بعد الحفظ وإعادة الفتح', () => {
    const draft = colours();
    draft.options[1].name = 'أزرق';
    const saved = draftToInput(draft, { storeId: 's', category: withoutColour, previousCategoryId: 'c1' });
    const reopened = productToDraft(product({ trendsyCategoryId: 'c2', options: saved.options! }));
    expect(validateDraft(reopened, { category: withoutColour, previousCategoryId: 'c2' })).toBeNull();
  });

  it.each([
    ['إلى تصنيف بلا الحقل', { category: withoutColour, previousCategoryId: 'c1' }],
    ['والعودة إلى تصنيف المنتج المحفوظ', { category: withoutColour, previousCategoryId: 'c2' }],
    ['ثم مسحه', { previousCategoryId: 'c2' }],
  ])('قيمة غير صحيحة لحقل لم يعد ظاهراً لا تمنع الحفظ ولا تُحفظ: التغيير %s', (_name, categories) => {
    const draft = newProductDraft({ name: 'منتج', attributes: [{ code: 'power_watt', number: '1.23456' }] });
    draft.options[0].values = [{ code: 'volume', number: 'كبير' }];
    expect(validateDraft(draft, categories)).toBeNull();
    const input = draftToInput(draft, { storeId: 's', ...categories });
    expect(input.attributes).toEqual([]);
    expect(input.options![0].values).toEqual([]);
  });
});

describe('المسودة', () => {
  it('فتح المنتج وحفظه بلا تعديل لا يغيّر أصنافه وقيمه', () => {
    const p = product({
      nameEn: 'x',
      trendsyCategoryId: 'c1',
      attributes: [{ code: 'unknown', text: 'قيمة' }],
      options: parseOptions([
        { key: ID, name: 'أ', values: [{ code: 'colour', option_codes: ['red'] }], price: 3.75, compare_at: null, stock_qty: 4, track_quantity: true, sku: null, unit: null, unit_value: null, z: 1 },
      ]),
    });
    const input = draftToInput(productToDraft(p), { storeId: 's', category: category('c1', ['colour']), previousCategoryId: 'c1' });
    expect(input.options).toEqual(p.options);
    expect(input.attributes).toEqual(p.attributes);
    expect(input.nameEn).toBe('x');
  });

  it('تغيير التصنيف يحذف ما ليس من حقوله، والإضافية بلا الرئيسي', () => {
    const draft = newProductDraft({
      name: ' منتج ',
      trendsyCategoryId: 'c2',
      extraCategoryIds: ['c2', 'c3', 'c3'],
      attributes: [{ code: 'brand', text: 'ز' }, { code: 'spf', text: '50' }],
      options: [{ ...newOptionDraft(), price: '0', values: [{ code: 'colour', optionCodes: ['red'] }] }],
    });
    const input = draftToInput(draft, { storeId: 's', category: category('c2', ['brand']), previousCategoryId: 'c1' });
    expect(input).toMatchObject({ name: 'منتج', trendsyCategoryId: 'c2', extraCategoryIds: ['c3'], attributes: [{ code: 'brand', text: 'ز' }], nameEn: null });
    expect(input.options![0]).toMatchObject({ values: [], price: null });
  });

  it('نسخ آخر صنف: القيم والسعر والوحدة بلا رمز ولا كمية', () => {
    const last = optionToDraft(option({ name: 'أ', values: [{ code: 'a', text: '1' }], price: 5, compareAt: 6, stockQty: 3, sku: 'S', unit: 'g', unitValue: 2 }));
    const copy = copyOptionDraft(last);
    expect(copy).toMatchObject({ name: '', values: last.values, price: '5', compareAt: '6', stockQty: '', sku: '', unit: 'g', unitValue: '2' });
    expect(copy.key).not.toBe(last.key);
  });
});

describe('النواقص', () => {
  it('الشارة والنصوص', () => {
    expect(readinessBadge([])).toEqual({ ready: true, label: 'جاهز' });
    expect(readinessBadge(['price', 'images'])).toEqual({ ready: false, label: 'ينقصه 2' });
    expect(readinessBadge(undefined)).toBeNull();
    expect(missingLabel('phone')).toBe('رقم الهاتف');
    expect(missingLabel('جديد')).toBe('جديد');
    expect(isReadinessFilter('price')).toBe(true);
    expect(isReadinessFilter('')).toBe(false);
  });

  it('«غير جاهز للتصدير» من رابط شاشة التصدير، وبين الخيارات وهو المختار فقط', () => {
    const labels = (current?: Parameters<typeof readinessFilterOptions>[0]) => readinessFilterOptions(current).map((o) => o.label);
    expect(isReadinessFilter('unexportable')).toBe(true);
    expect(labels().slice(0, 4)).toEqual(['الكل', 'جاهز لترندسي', 'ينقصه شيء', 'بلا اسم أو اسمه أطول من 200 حرف']);
    expect(labels('price')).toEqual(labels());
    expect(labels('unexportable')).toHaveLength(labels().length + 1);
    expect(labels('unexportable')[3]).toBe('غير جاهز للتصدير');
  });
});
