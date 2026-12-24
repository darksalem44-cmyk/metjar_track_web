import { describe, expect, it } from 'vitest';
import type { TrendsyAttribute, TrendsyCategory } from '@/lib/types';
import { indexReference, matchesSearch, trendsyLabels } from '../reference';
import { arrangeValues, parseValues, serialiseValues, setValue, valueError, valueRows, valueText } from '../values';

const attributes: TrendsyAttribute[] = [
  { code: 'material', labelAr: 'الخامة', type: 'multi_select', options: [{ code: 'cotton', label: 'قطن' }, { code: 'linen', label: 'كتان' }] },
  { code: 'volume', labelAr: 'الحجم', type: 'number', unit: 'ml', options: [] },
  { code: 'handmade', labelAr: 'صناعة يدوية', type: 'boolean', options: [] },
];
const labels = trendsyLabels({ attributes, units: [{ code: 'ml', dimension: 'volume', symbol: 'مل', nameAr: 'مليلتر', sort: 1 }] });

const category = (over: Partial<TrendsyCategory>): TrendsyCategory => ({
  id: 'c1', slug: 's', rootId: 'r1', nameAr: 'اسم', pathAr: 'مسار', depth: 1, sort: 1, isLeaf: true, isActive: true, fields: [], ...over,
});

describe('التخزين', () => {
  it('ما لا نعرفه يعود كما قُرئ', () => {
    const stored = [
      { code: 'brand', option_codes: ['zara'], source: 'ai' },
      { code: 'model_number', text: 'X1' },
      { code: 'power_watt', number: '500' },
      { code: 'handmade', boolean: false },
      { code: 'code_from_the_future', option_codes: ['unknown'] },
      { code: 'dimensions', range: [1, 2] },
    ];
    expect(serialiseValues(parseValues(stored))).toEqual(stored);
  });

  it('يسقط القيم الفارغة ويوحّد الأرقام', () => {
    expect(
      serialiseValues([
        { code: 'a', optionCodes: [] },
        { code: 'b', text: '   ' },
        { code: 'c', number: '' },
        { code: 'd', number: '١٢٫٥' },
        { code: 'e', text: ' X ' },
        { code: 'f', optionCodes: ['x', 'x', 'y'] },
      ]),
    ).toEqual([{ code: 'd', number: '12.5' }, { code: 'e', text: 'X' }, { code: 'f', option_codes: ['x', 'y'] }]);
  });

  it('لا ينهار على بيانات تالفة', () => {
    expect(parseValues(null)).toEqual([]);
    expect(parseValues([null, 'x', {}, { code: '' }])).toEqual([]);
  });
});

describe('التعديل', () => {
  it('setValue يستبدل ويضيف ويحذف الفارغ', () => {
    const one = setValue([], { code: 'a', text: '1' });
    expect(setValue(one, { code: 'b', text: '2' }).map((v) => v.code)).toEqual(['a', 'b']);
    expect(setValue(one, { code: 'a', text: '3' })).toEqual([{ code: 'a', text: '3' }]);
    expect(setValue(one, { code: 'a', text: '' })).toEqual([]);
    expect(setValue([{ code: 'a', text: '1', extra: { source: 'ai' } }], { code: 'a', text: '2' })).toEqual([
      { code: 'a', text: '2', extra: { source: 'ai' } },
    ]);
  });

  it('valueError', () => {
    expect(valueError({ code: 'n', number: '12.345' })).toBeNull();
    expect(valueError({ code: 'n', number: '' })).toBeNull();
    expect(valueError({ code: 'n', number: '12.3456' })).not.toBeNull();
    expect(valueError({ code: 'n', number: 'x' })).not.toBeNull();
    expect(valueError({ code: 't', text: 'س'.repeat(201) })).not.toBeNull();
    // قاعدة البيانات تعدّ الرمز التعبيري محرفاً واحداً
    expect(valueError({ code: 't', text: '😀'.repeat(200) })).toBeNull();
  });

  it('arrangeValues يرتّب بحقول التصنيف، ويحذف الغريب عند تغييره فقط', () => {
    const c = category({
      fields: [
        { code: 'volume', level: 'product', required: false },
        { code: 'material', level: 'product', required: true },
        { code: 'colour', level: 'variant', required: false },
      ],
    });
    const values = parseValues([
      { code: 'colour', option_codes: ['red'] },
      { code: 'material', option_codes: ['cotton'] },
      { code: 'volume', number: '5' },
    ]);
    expect(arrangeValues(values, c, 'product').map((v) => v.code)).toEqual(['volume', 'material', 'colour']);
    expect(arrangeValues(values, c, 'product', { drop: true }).map((v) => v.code)).toEqual(['volume', 'material']);
    expect(arrangeValues(values, undefined, 'product', { drop: true })).toEqual(values);
  });
});

describe('العرض', () => {
  it('valueText', () => {
    expect(valueText({ code: 'material', optionCodes: ['linen', 'silk'] }, labels)).toBe('كتان، silk');
    expect(valueText({ code: 'volume', number: '500' }, labels)).toBe('500 مل');
    expect(valueText({ code: 'handmade', boolean: true }, labels)).toBe('نعم');
  });

  it('valueRows يعرض رمز الخاصية إن لم نعرفها', () => {
    expect(valueRows([{ code: 'zzz', text: 'قيمة' }], labels)).toEqual([{ code: 'zzz', label: 'zzz', text: 'قيمة' }]);
  });
});

describe('المراجع', () => {
  const root = (id: string, sort: number, over = {}) => category({ id, rootId: id, depth: 0, sort, isLeaf: false, nameAr: id, ...over });
  const index = indexReference({
    attributes: [...attributes, { code: 'newer', labelAr: 'نوع جديد', type: 'date' as 'text', options: [] }],
    units: [
      { code: 'g', dimension: 'mass', symbol: 'غ', nameAr: 'غرام', sort: 2 },
      { code: 'gsm', dimension: 'area_density', symbol: 'غ/م²', nameAr: 'غراماج', sort: 1, isActive: false },
      { code: 'kg', dimension: 'mass', symbol: 'كغ', nameAr: 'كيلوغرام', sort: 1, isActive: true },
    ],
    markets: [
      { id: 'm2', code: 'M2', slug: 'm2', nameAr: 'مول', kind: 'mall', sort: 2, isActive: true },
      { id: 'm1', code: 'M1', slug: 'm1', nameAr: 'الحميدية', kind: 'souk', sort: 1, isActive: true },
      { id: 'm0', code: 'M0', slug: 'm0', nameAr: 'مغلق', kind: 'souk', sort: 0, isActive: false },
    ],
    categories: [
      root('r2', 5),
      root('r1', 1),
      category({ id: 'l1', nameAr: 'أحذية رجالية', nameEn: 'Men shoes', pathAr: 'أزياء › أحذية رجالية', sort: 3 }),
      category({ id: 'l0', nameAr: 'حقائب', pathAr: 'أزياء › حقائب', sort: 2 }),
      category({ id: 'old', isActive: false, sort: 4 }),
      category({ id: 'l2', rootId: 'r2', nameAr: 'مصابيح', pathAr: 'المنزل › مصابيح', sort: 6 }),
    ],
  });

  it('التصنيفات النهائية النشطة تحت جذورها بالترتيب', () => {
    expect(index.leafGroups().map((g) => [g.root.id, g.leaves.map((c) => c.id)])).toEqual([['r1', ['l0', 'l1']], ['r2', ['l2']]]);
    expect(index.leafGroups({ rootIds: ['r2'] }).map((g) => g.root.id)).toEqual(['r2']);
    expect(index.leafGroups({ excludeIds: ['l2'] }).map((g) => g.root.id)).toEqual(['r1']);
  });

  it('البحث بالعربي بأي رسم للألف، وبالإنجليزي، وبالمسار', () => {
    const found = (search: string) => index.leafGroups({ search }).flatMap((g) => g.leaves.map((c) => c.id));
    expect(found('احذيه')).toEqual(['l1']);
    expect(found('SHOES')).toEqual(['l1']);
    expect(found('ازياء حقائب')).toEqual(['l0']);
    expect(found('لا شيء')).toEqual([]);
  });

  it('المعطّل يُقرأ بمعرّفه فقط', () => {
    expect(index.category('old')?.id).toBe('old');
    expect(index.category(undefined)).toBeUndefined();
  });

  it('الأسواق النشطة حسب النوع، والمغلق يُقرأ بمعرّفه', () => {
    expect(index.marketGroups.map((g) => [g.kind, g.markets.map((m) => m.id)])).toEqual([['souk', ['m1']], ['mall', ['m2']]]);
    expect(index.market('m0')?.nameAr).toBe('مغلق');
  });

  it('وحدة قديمة خارج وحدات ترندسي تبقى قابلة للاختيار', () => {
    expect(index.unitChoices('g').map((u) => u.code)).toEqual(['kg', 'g']);
    expect(index.unitChoices('carton').at(-1)).toMatchObject({ code: 'carton', nameAr: 'كرتونة' });
  });

  it('وحدة سحبها ترندسي لا تُختار من جديد، وتبقى لمنتج يحملها', () => {
    expect(index.unitChoices().map((u) => u.code)).toEqual(['kg', 'g']);
    expect(index.unitChoices('gsm').map((u) => u.nameAr)).toEqual(['كيلوغرام', 'غرام', 'غراماج']);
    expect(index.unitSymbol('gsm')).toBe('غ/م²');
  });

  it('حقول النموذج: الإلزامية أولاً، وما لا تعريف لخاصيته أو نوعها أحدث يُترك', () => {
    const c = category({
      fields: [
        { code: 'material', level: 'product', required: false },
        { code: 'ghost', level: 'product', required: true },
        { code: 'newer', level: 'product', required: true },
        { code: 'volume', level: 'product', required: true },
        { code: 'handmade', level: 'variant', required: true },
      ],
    });
    expect(index.formFields(c, 'product').map((f) => f.attribute.labelAr)).toEqual(['الحجم', 'الخامة']);
    expect(index.formFields(undefined, 'product')).toEqual([]);
  });

  it('matchesSearch: نص فارغ يطابق الكل', () => expect(matchesSearch('', 'أي شيء')).toBe(true));
});
