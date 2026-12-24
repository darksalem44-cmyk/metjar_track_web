import { useState } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@/components/products/__tests__/dom';
import { emptyLabels, indexReference, type FormField, type TrendsyIndex } from '@/lib/trendsy/reference';
import type { AttributeValue, TrendsyAttribute, TrendsyCategory, TrendsyFieldLevel } from '@/lib/types';
import { AttributeFields, attributeChoices, attributeNumberInput, visibleFieldCount } from '../AttributeFields';
import { CategoryField, CategoryPicker, ExtraCategoriesField, RootCategoriesField } from '../CategoryPicker';
import { MarketField } from '../MarketField';
import { MissingCard, MissingDot } from '../Readiness';

let reference: { index: TrendsyIndex | null; error: string | null };
vi.mock('@/lib/useTrendsyReference', () => ({
  useTrendsyReference: () => ({
    ...reference,
    labels: reference.index ?? emptyLabels,
    loading: !reference.index && !reference.error,
    retry: () => {},
  }),
}));
// لا DOM في الاختبارات: النافذة تُرسم مكانها بدل body
vi.mock('react-dom', async (original) => ({
  ...(await original<typeof import('react-dom')>()),
  createPortal: (node: React.ReactNode) => node,
}));

const category = (id: string, over: Partial<TrendsyCategory>): TrendsyCategory => ({
  id, slug: id, rootId: id, nameAr: id, pathAr: id, depth: 0, sort: 1, isLeaf: false, isActive: true, fields: [], ...over,
});
const field = (code: string, level: TrendsyFieldLevel, required = false) => ({ code, level, required });
const shirts = category('shirts', {
  rootId: 'clothes', depth: 1, isLeaf: true, nameAr: 'قمصان', pathAr: 'الألبسة › قمصان',
  fields: [
    field('season', 'product'), field('brand', 'product'), field('warranty', 'product'), field('watt', 'product'), field('model', 'product'),
    field('washable', 'product'), field('fit', 'product'), field('material', 'product', true), field('colour', 'variant'), field('size', 'variant'),
  ],
});
const options = (...labels: string[]) => labels.map((label, i) => ({ code: `o${i}`, label }));
const many = options(...Array.from({ length: 9 }, (_, i) => `خيار ${i}`));
const attribute = (code: string, labelAr: string, type: TrendsyAttribute['type'], over: Partial<TrendsyAttribute> = {}): TrendsyAttribute => ({
  code, labelAr, type, options: [], ...over,
});
const market = (id: string, kind: string, isActive = true) => ({ id, code: id, slug: id, nameAr: `سوق ${id}`, kind, sort: 1, isActive });

const index = indexReference({
  categories: [
    category('clothes', { nameAr: 'الألبسة', pathAr: 'الألبسة' }),
    shirts,
    category('raw', { nameAr: 'مواد أولية', pathAr: 'مواد أولية', isLeaf: true }),
    category('old', { nameAr: 'قديم', pathAr: 'الألبسة › قديم', rootId: 'clothes', depth: 1, isLeaf: true, isActive: false }),
  ],
  attributes: [
    attribute('season', 'الموسم', 'select', { options: options('صيفي', 'شتوي') }),
    attribute('brand', 'الماركة', 'select', { options: many }),
    attribute('warranty', 'الضمان', 'select', { options: options('سنة', 'سنتان') }),
    attribute('watt', 'القدرة', 'number', { unit: 'g' }),
    attribute('model', 'الموديل', 'text'),
    attribute('washable', 'قابل للغسل', 'boolean'),
    attribute('fit', 'القَصّة', 'select', { options: options('ضيق', 'واسع') }),
    attribute('material', 'الخامة', 'multi_select', { options: options('قطن', 'صوف') }),
    attribute('colour', 'اللون', 'select', { options: many.map((o, i) => ({ ...o, color: `#00000${i}` })) }),
    attribute('size', 'المقاس', 'select', { options: options('S', 'M') }),
  ],
  units: [{ code: 'g', dimension: 'mass', symbol: 'غ', nameAr: 'غرام', sort: 1 }],
  markets: [market('a', 'souk'), market('b', 'mall'), market('closed', 'souk', false)],
});

const nothing = () => {};
const html = (node: React.ReactNode) => renderToStaticMarkup(node);
/** نصوص ملصقات الحقول بترتيب ظهورها. */
const fieldLabels = (markup: string) =>
  [...markup.matchAll(/<(?:p|label) (?:id|for)=[^>]*class="block ps-0\.5[^>]*>([^<]+)(<span[^>]*>\*)?/g)].map((m) => m[1] + (m[2] ? '*' : ''));
const pressed = (markup: string) =>
  [...markup.matchAll(/aria-pressed="true"[^>]*>(?:<span[^>]*><\/span>)?<bdi>([^<]+)/g)].map((m) => m[1]);

beforeEach(() => {
  reference = { index, error: null };
  vi.stubGlobal('document', { body: {} });
});
afterEach(() => vi.unstubAllGlobals());

describe('AttributeFields', () => {
  const product = (values: AttributeValue[] = []) =>
    html(<AttributeFields category={shirts} level="product" values={values} onChange={nothing} />);

  it('الإلزامي أولاً بنجمة، وما بعد السادس خلف «عرض كل التفاصيل»', () => {
    const markup = product();
    expect(fieldLabels(markup)).toEqual(['الخامة*', 'الموسم', 'الماركة', 'الضمان', 'القدرة', 'الموديل']);
    expect(markup).toContain('عرض كل التفاصيل (8)');
  });

  it('حقول الصنف كلها ظاهرة، مع عيّنة اللون', () => {
    const markup = html(
      <AttributeFields category={shirts} level="variant" values={[{ code: 'colour', optionCodes: ['o3'] }]} onChange={nothing} />,
    );
    expect(fieldLabels(markup)).toEqual(['اللون', 'المقاس']);
    expect(markup).toContain('خيار 3');
    expect(markup).toContain('background:#000003');
    expect(markup).not.toContain('عرض كل التفاصيل');
  });

  it('تعرض القيم المحفوظة، ومنها رمز لم يعد من خيارات الخاصية', () => {
    const markup = product([
      { code: 'season', optionCodes: ['spring'] },
      { code: 'material', optionCodes: ['o1', 'silk'] },
      { code: 'brand', optionCodes: ['gone'] },
      { code: 'watt', number: '12.3456' },
      { code: 'model', text: 'X1' },
    ]);
    expect(pressed(markup)).toEqual(['silk', 'صوف', 'spring']);
    expect(markup).toContain('>gone</bdi>');
    expect(markup).toContain('value="X1"');
    expect(markup).toContain('رقم غير صحيح (حتى 3 خانات عشرية)');
    expect(markup).toContain('<bdi>غ</bdi>');
  });

  it('لا تعرض شيئاً بلا تصنيف أو قبل وصول المراجع', () => {
    expect(html(<AttributeFields level="product" values={[]} onChange={nothing} />)).toBe('');
    reference = { index: null, error: null };
    expect(product()).toBe('');
  });

  it('الخطأ أو الإلزام في حقل متأخر يكشف ما قبله', () => {
    const fields = (requiredAt?: number): FormField[] =>
      Array.from({ length: 9 }, (_, i) => ({ ...field(`f${i}`, 'product', i === requiredAt), attribute: attribute(`f${i}`, '', 'number') }));
    expect(visibleFieldCount(fields().slice(0, 4), [])).toBe(4);
    expect(visibleFieldCount(fields(), [{ code: 'f8', number: '5' }])).toBe(6);
    expect(visibleFieldCount(fields(), [{ code: 'f7', number: '1.2345' }])).toBe(8);
    expect(visibleFieldCount(fields(8), [])).toBe(9);
  });

  it('حقل كشفه خطأ يبقى مكانه بعد إصلاحه، فلا تنقطع الكتابة', async () => {
    const fields = Array.from({ length: 8 }, (_, i) => field(`n${i}`, 'product'));
    const numbers = category('numbers', { isLeaf: true, fields });
    reference.index = indexReference({
      categories: [numbers], units: [], markets: [], attributes: fields.map(({ code }) => attribute(code, code, 'number')),
    });
    function Form() {
      const [values, setValues] = useState<AttributeValue[]>([{ code: 'n6', number: '1.2345' }]);
      return <AttributeFields category={numbers} level="product" values={values} onChange={setValues} />;
    }
    const { page, unmount } = await mount(<Form />);
    const [input] = page.fields('n6');
    await input.type('1.234');
    expect(page.fields('n6')[0]).toBe(input);
    expect(input.value).toBe('1.234');
    await unmount();
  });

  it('الرمز المجهول يسبق الخيارات، والسالب لا يفقد إشارته', () => {
    expect(attributeChoices(index.attribute('season')!, ['o1', 'x']).map((o) => o.code)).toEqual(['x', 'o0', 'o1']);
    expect(attributeNumberInput('-٥٫٥')).toBe('-5.5');
    expect(attributeNumberInput('٥٠٠ غ')).toBe('500');
  });
});

describe('اختيار التصنيف', () => {
  const picker = (props: Partial<React.ComponentProps<typeof CategoryPicker>> = {}) =>
    html(<CategoryPicker open onClose={nothing} selected={[]} onChange={nothing} {...props} />);
  const rows = (markup: string) => [...markup.matchAll(/data-row="true".*?<bdi[^>]*>([^<]+)/g)].map((m) => m[1]);

  it('النهائية النشطة تحت جذورها، ومسار التصنيف الرئيسي لا يتكرر', () => {
    const markup = picker({ selected: ['shirts'] });
    expect(rows(markup)).toEqual(['قمصان', 'مواد أولية']);
    expect(markup.match(/مواد أولية/g)).toHaveLength(2); // عنوان المجموعة والصف
    expect(markup).not.toContain('تصنيفات هذا المتجر فقط');
  });

  it('تصنيف محفوظ لم يعد يصلح يُنبَّه عليه، أساسياً كان أو إضافياً', () => {
    const notFinal = 'لم يعد تصنيفاً نهائياً في ترندسي، اختر غيره';
    const outside = 'التصنيف خارج تصنيفات المتجر';
    const main = (value: string) => html(<CategoryField value={value} onChange={nothing} rootIds={['clothes']} />);
    expect(main('old')).toContain(notFinal);
    expect(main('clothes')).toContain(notFinal);
    expect(main('raw')).toContain(outside);
    expect(main('shirts')).not.toMatch(/لم يعد|خارج/);

    const extras = html(<ExtraCategoriesField value={['shirts', 'old', 'raw']} onChange={nothing} mainId="" rootIds={['clothes']} />);
    expect(extras).toContain('>الألبسة › قمصان<');
    expect(extras).toContain(`الألبسة › قديم — ${notFinal}`);
    expect(extras).toContain(`مواد أولية — ${outside}`);
  });

  it('تصنيفات المتجر وحدها مع الملاحظة، وبلا المستثنى', () => {
    const markup = picker({ rootIds: ['clothes'] });
    expect(rows(markup)).toEqual(['قمصان']);
    expect(markup).toContain('تصنيفات هذا المتجر فقط');
    expect(picker({ rootIds: ['clothes'], excludeIds: ['shirts'] })).toContain('لا توجد نتائج مطابقة');
  });

  it('المتعدد يوقف ما فوق الحد ويعدّ في زر «تم»', () => {
    const markup = picker({ selected: ['raw'], multiple: true, max: 1 });
    expect(markup.match(/data-row="true"[^>]*disabled=""/g)).toHaveLength(1);
    expect(markup).toContain('تم (1 / 1)');
  });

  it('بلا مراجع: الخطأ مع إعادة المحاولة، والقيمة المحفوظة ظاهرة', () => {
    reference = { index: null, error: 'تعذّر تحميل تصنيفات ترندسي' };
    expect(picker()).toMatch(/تعذّر تحميل تصنيفات ترندسي.*إعادة المحاولة/);
    const saved = html(<CategoryField value="shirts" onChange={nothing} />);
    expect(saved).toContain('تصنيف محفوظ');
    expect(saved).toContain('إعادة المحاولة');
    expect(html(<CategoryField value="" onChange={nothing} />)).not.toContain('إعادة المحاولة');
  });

  it('الحقل يعرض المسار، وينبّه حين يخرج عن تصنيفات المتجر', () => {
    const inside = html(<CategoryField value="old" onChange={nothing} rootIds={['clothes']} />);
    expect(inside).toContain('الألبسة › قديم');
    expect(inside).toContain('aria-label="مسح التصنيف"');
    expect(inside).not.toContain('التصنيف خارج تصنيفات المتجر');
    expect(html(<CategoryField value="shirts" onChange={nothing} rootIds={['raw']} />)).toContain('التصنيف خارج تصنيفات المتجر');
    expect(html(<CategoryField value="?" onChange={nothing} />)).toContain('تصنيف لم يعد في ترندسي');
  });

  it('الإضافية بلا التصنيف الأساسي، والرئيسية بأسمائها', () => {
    const extras = html(<ExtraCategoriesField value={['shirts', 'raw']} onChange={nothing} mainId="shirts" />);
    expect(extras).toContain('تصنيفات إضافية (حتى 3)');
    expect(extras).toContain('إزالة مواد أولية');
    expect(extras).not.toContain('قمصان');
    const roots = html(<RootCategoriesField value={['clothes']} onChange={nothing} />);
    expect(roots).toContain('التصنيفات الرئيسية (حتى 3)');
    expect(roots).toContain('إزالة الألبسة');
  });
});

describe('MarketField', () => {
  const chosen = (value: string | null) =>
    html(<MarketField value={value} onChange={nothing} />).match(/<option value="[^"]*" selected="">([^<]+)/)?.[1];

  it('«خارج الأسواق» أولاً ثم المجموعات، والسوق الموقوف يبقى مختاراً', () => {
    const markup = html(<MarketField value={null} onChange={nothing} />);
    expect([...markup.matchAll(/<option[^>]*>([^<]+)|<optgroup label="([^"]+)/g)].map((m) => m[1] ?? m[2])).toEqual([
      'خارج الأسواق', 'الأسواق', 'سوق a', 'المولات', 'سوق b',
    ]);
    expect(chosen(null)).toBe('خارج الأسواق');
    expect(chosen('b')).toBe('سوق b');
    expect(chosen('closed')).toBe('سوق closed');
    reference = { index: null, error: 'تعذّر تحميل تصنيفات ترندسي' };
    expect(chosen('b')).toBe('سوق محفوظ');
  });
});

describe('الجاهزية', () => {
  it('بطاقة بما ينقص، أو شارة الجاهز، أو لا شيء', () => {
    const card = html(<MissingCard kind="product" missing={['price', 'new_code']} onEdit={nothing} />);
    expect(card).toContain('ينقصه لترندسي');
    expect(card).toContain('سعر لكل صنف، بلا كسور بالليرة');
    expect(card).toContain('new_code');
    expect(card).toContain('تعديل');
    const store = html(<MissingCard kind="store" missing={['place']} />);
    expect(store).toContain('ينقص المتجر لترندسي');
    expect(store).not.toContain('تعديل');
    expect(html(<MissingCard kind="store" missing={[]} />)).toContain('جاهز لترندسي');
    expect(html(<MissingCard kind="store" />)).toBe('');
  });

  it('شارة القوائم', () => {
    expect(html(<MissingDot missing={[]} />)).toContain('جاهز');
    expect(html(<MissingDot missing={['price', 'unit']} />)).toContain('ينقصه 2');
    expect(html(<MissingDot />)).toBe('');
  });
});
