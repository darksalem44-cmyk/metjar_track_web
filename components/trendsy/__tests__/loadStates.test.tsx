import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Loaded } from '@/components/accounts/useLoad';
import { ProfileProvider } from '@/components/ProfileContext';
import { RouterProvider } from '@/components/RouterContext';
import { newOption } from '@/lib/trendsy/options';
import { indexReference } from '@/lib/trendsy/reference';
import type { Profile } from '@/lib/types';
import CategoryMappingPage from '../CategoryMappingPage';
import TrendsyExportPage from '../TrendsyExportPage';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const load = vi.hoisted(() => ({ state: {} as unknown }));
vi.mock('@/components/accounts/useLoad', () => ({ useLoad: () => load.state }));

const show = (state: Partial<Loaded<unknown>>, page: React.ReactNode) => {
  load.state = { data: null, loading: false, error: null, reload: () => {}, ...state };
  const profile = { id: 'm', role: 'manager' } as Profile;
  return renderToStaticMarkup(
    <ProfileProvider profile={profile}>
      <RouterProvider initial={{ name: 'home' }}>{page}</RouterProvider>
    </ProfileProvider>,
  );
};

describe('ربط التصنيفات', () => {
  const data = {
    store: { id: 's1', name: 'متجر النور', trendsyCategoryIds: [] },
    rows: [
      { category: 'أحذية', total: 10, assigned: 0, targets: [] },
      { category: 'حقائب', total: 4, assigned: 4, targets: ['a'] },
    ],
  };
  const disabled = (loading: boolean) =>
    show({ data, loading }, <CategoryMappingPage storeId="s1" />).match(/<button[^>]* disabled=""/g)?.length ?? 0;

  it('لا ربط جديد قبل وصول الأرقام بعد الربط السابق', () => {
    expect(disabled(false)).toBe(0);
    expect(disabled(true)).toBe(2);
  });
});

describe('تصدير إلى ترندسي', () => {
  const product = (currency: string) => ({
    id: currency, name: 'قميص', currency, trendsyCategoryId: 'c', options: [{ ...newOption(), price: 5 }], attributes: [], missing: ['currency'],
  });
  const leaf = { id: 'c', slug: 'c', rootId: 'c', nameAr: 'قمصان', pathAr: 'قمصان', depth: 0, sort: 1, isLeaf: true, isActive: true, fields: [] };
  const data = {
    store: { id: 's1', name: 'متجر النور', trendsyCategoryIds: ['c'] },
    products: [product('USD'), product('TRY')],
    index: indexReference({ categories: [leaf], attributes: [], units: [], markets: [] }),
  };
  const values = (html: string) => [...html.matchAll(/<input[^>]*value="([^"]*)"/g)].map(([, value]) => value);

  it('الحقول المحفوظة في السجل تعود كما كُتبت، وغيابها يبدأ بالكمية 10', () => {
    const inputs = { usdRate: '13000', tryRate: '350', stock: '3' };
    expect(values(show({ data }, <TrendsyExportPage storeId="s1" inputs={inputs} />))).toEqual(['13000', '350', '3']);
    expect(values(show({ data }, <TrendsyExportPage storeId="s1" />))).toEqual(['', '', '10']);
  });

  it('سعر صرف بالليرة القديمة: تحذير ولا تنزيل', () => {
    const page = (usdRate: string) => show({ data }, <TrendsyExportPage storeId="s1" inputs={{ usdRate, tryRate: '2.9', stock: '1' }} />);
    const download = /<button[^>]*disabled=""[^>]*aria-label="تنزيل قمصان"|<button[^>]*aria-label="تنزيل قمصان"[^>]*disabled=""/;
    expect(page('13250')).toContain('يبدو أن سعر الصرف بالليرة القديمة. اكتبه بالليرة الجديدة (مثلاً 122 للدولار)');
    expect(page('13250')).toMatch(download);
    expect(page('122')).toContain('تنزيل قمصان');
    expect(page('122')).not.toMatch(download);
    expect(page('122')).not.toContain('بالليرة القديمة');
  });

  it('سعر كُتب لمتجر سابق وحقله لا يظهر الآن لا يمنع التنزيل', () => {
    const inputs = { usdRate: '13250', tryRate: '2.9', stock: '1' };
    const html = show({ data: { ...data, products: [product('TRY')] } }, <TrendsyExportPage storeId="s1" inputs={inputs} />);
    expect(html).not.toContain('سعر صرف الدولار');
    expect(html).not.toContain('بالليرة القديمة');
  });

  it('متجر بلا تصنيفات رئيسية: تحذير مع رابط تعديله', () => {
    const page = (trendsyCategoryIds: string[]) =>
      show({ data: { ...data, store: { ...data.store, trendsyCategoryIds } } }, <TrendsyExportPage storeId="s1" />);
    expect(page([])).toMatch(/لم تُحدَّد التصنيفات الرئيسية للمتجر\. ترندسي يرفض الملف.*<button[^>]*>تعديل المتجر/);
    expect(page(['c'])).not.toContain('لم تُحدَّد التصنيفات الرئيسية');
  });

  it('فشل تحميل متجر جديد لا يعرض اسم المتجر السابق ولا حقوله', () => {
    const html = show({ data, error: 'تعذّر الاتصال بالخادم' }, <TrendsyExportPage storeId="s2" />);
    expect(html).toContain('تعذّر الاتصال بالخادم');
    expect(html).not.toContain('متجر النور');
    expect(html).not.toContain('سعر صرف الدولار');
    // إعادة تحميل المتجر نفسه تعرف اسمه ولو فشلت
    expect(show({ data, error: 'تعذّر الاتصال بالخادم' }, <TrendsyExportPage storeId="s1" />)).toContain('متجر النور');
  });
});
