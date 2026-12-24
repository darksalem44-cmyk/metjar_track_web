import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ProfileProvider } from '@/components/ProfileContext';
import { RouterProvider } from '@/components/RouterContext';
import { mapProduct } from '@/lib/data/products';
import { newOptionDraft, newProductDraft, type ProductDraft } from '@/lib/trendsy/draft';
import { indexReference } from '@/lib/trendsy/reference';
import type { Profile } from '@/lib/types';
import { ProductView } from '../ProductDetails';
import ProductForm from '../ProductForm';

vi.mock('@/lib/supabase', () => import('../../../lib/__tests__/helpers/supabase'));
vi.mock('@/lib/useTrendsyReference', () => ({ useTrendsyReference: () => ({ index, labels: index, error: null, retry: () => {} }) }));
// لا DOM في الاختبارات: النوافذ المفتوحة فوق body لا تُرسم هنا
vi.mock('react-dom', async (original) => ({ ...(await original<typeof import('react-dom')>()), createPortal: () => null }));

const index = indexReference({
  categories: [
    { id: 'clothes', slug: 'clothes', rootId: 'clothes', nameAr: 'الألبسة', pathAr: 'الألبسة', depth: 0, sort: 1, isLeaf: false, isActive: true, fields: [] },
    {
      id: 'shirts', slug: 'shirts', rootId: 'clothes', nameAr: 'قمصان', pathAr: 'الألبسة › قمصان', depth: 1, sort: 2, isLeaf: true, isActive: true,
      fields: [{ code: 'model', level: 'product', required: false }, { code: 'size', level: 'variant', required: true }],
    },
  ],
  attributes: [
    { code: 'model', labelAr: 'الموديل', type: 'text', options: [] },
    { code: 'size', labelAr: 'المقاس', type: 'select', options: [{ code: 'm', label: 'وسط' }, { code: 'l', label: 'كبير' }] },
  ],
  units: [{ code: 'piece', dimension: 'count', symbol: 'قطعة', nameAr: 'قطعة', sort: 1 }],
  markets: [],
});
const profile: Profile = { id: 'u1', fullName: '', role: 'manager', canEdit: true, canDelete: true, isActive: true };
const html = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <ProfileProvider profile={profile}>
      <RouterProvider initial={{ name: 'home' }}>{node}</RouterProvider>
    </ProfileProvider>,
  );
/** النص الظاهر، عنصراً في كل سطر. */
const lines = (markup: string) => markup.split(/<[^>]*>/).map((t) => t.trim()).filter(Boolean);

describe('نموذج المنتج', () => {
  const form = (draft: Partial<ProductDraft> = {}) => html(<ProductForm storeId="s1" draft={newProductDraft(draft)} />);
  const titles = (markup: string) => [...markup.matchAll(/<h3[^>]*>(.*?)<\/h3>/g)].map((m) => lines(m[1])[0]);

  it('الأقسام بترتيبها، و«تفاصيل المنتج» لتصنيف له حقول فقط', () => {
    expect(titles(form())).toEqual(['بيانات المنتج', 'صور المنتج', 'تصنيف ترندسي', 'الأصناف والأسعار', 'النص الإنجليزي (اختياري)']);
    expect(titles(form({ trendsyCategoryId: 'shirts' }))[3]).toBe('تفاصيل المنتج');
  });

  it('صنف وحيد بلا عنوان، واسمه يظهر إن لم يكن للتصنيف حقول صنف أو كان مكتوباً', () => {
    expect(form()).not.toContain('حذف صنف');
    expect(form()).toContain('اسم الصنف');
    expect(form({ trendsyCategoryId: 'shirts' })).not.toContain('اسم الصنف');
    expect(form({ trendsyCategoryId: 'shirts', options: [{ ...newOptionDraft(), name: 'أحمر' }] })).toContain('اسم الصنف');
  });

  it('صنفان فأكثر: لكل منهما عنوان وزر حذف', () => {
    const markup = form({
      trendsyCategoryId: 'shirts',
      options: [{ ...newOptionDraft(), values: [{ code: 'size', optionCodes: ['l'] }] }, newOptionDraft()],
    });
    expect([...markup.matchAll(/aria-label="حذف ([^"]+)"/g)].map((m) => m[1])).toEqual(['كبير', 'صنف 2']);
    expect(markup.match(/اسم الصنف/g)).toHaveLength(2);
  });

  it('«متوفر دائماً» يخفي الكمية، والعملة الأجنبية تنبّه', () => {
    expect(lines(form())).toContain('الكمية');
    expect(lines(form({ options: [{ ...newOptionDraft(), trackQuantity: false }] }))).not.toContain('الكمية');
    const note = 'ترندسي يقبل الليرة السورية فقط، ستُحوَّل عند التصدير';
    expect(form()).not.toContain(note);
    expect(form({ currency: 'USD' })).toContain(note);
  });

  it('وحدة محفوظة ليست من وحدات ترندسي تبقى مختارة', () => {
    const markup = form({ options: [{ ...newOptionDraft(), unit: 'oz', unitValue: '3' }] });
    expect(markup).toMatch(/<option value="oz" selected="">أونصة/);
  });
});

describe('صفحة المنتج', () => {
  const view = (row: Record<string, unknown>, onEdit?: () => void) =>
    lines(
      html(
        <ProductView
          product={mapProduct({ id: 'p1', store_id: 's1', name: 'قميص', created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-02T10:00:00Z', ...row })}
          storeName="محل الأناقة"
          place="فرع: المزة"
          creatorName="سامر"
          onEdit={onEdit}
        />,
      ),
    );
  const option = (over: Record<string, unknown>) => ({ key: 'k', name: null, values: [], price: null, compare_at: null, stock_qty: null, track_quantity: true, sku: null, unit: null, unit_value: null, ...over });

  it('ما ينقصه في أعلاها مع «تعديل» لمن يملك الصلاحية', () => {
    expect(view({ trendsy_missing: ['price'] }, () => {}).slice(0, 3)).toEqual(['ينقصه لترندسي', 'تعديل', 'سعر لكل صنف، بلا كسور بالليرة']);
    expect(view({ trendsy_missing: ['price'] })).not.toContain('تعديل');
    expect(view({ trendsy_missing: [] })[0]).toBe('جاهز لترندسي');
  });

  it('منتج بلا سعر ولا أصناف: «بلا سعر» مرة واحدة وبلا قائمة أصناف', () => {
    const text = view({ price: 0 });
    expect(text.filter((t) => t === 'بلا سعر')).toHaveLength(1);
    expect(text).not.toContain('الأصناف');
    expect(text).toEqual(expect.arrayContaining(['محل الأناقة', 'فرع: المزة', 'سامر']));
  });

  it('الأصناف بأسعارها وما يُعرف عنها، والسعر الأدنى في الأعلى', () => {
    const text = view({
      trendsy_category_id: 'shirts',
      attributes: [{ code: 'model', text: 'X1' }, { code: 'newer', text: 'يبقى' }],
      options: [
        option({ values: [{ code: 'size', option_codes: ['l'] }], price: 90000, compare_at: 100000, stock_qty: 0, sku: 'A1' }),
        option({ key: 'k2', unit: 'piece', unit_value: 6, price: 50000, track_quantity: false }),
        option({ key: 'k3' }),
      ],
    });
    expect(text).toContain('من 50,000 ل.س');
    const list = text.slice(text.indexOf('الأصناف (3)') + 1, text.indexOf('تصنيف ترندسي'));
    expect(list).toEqual([
      'كبير', '100,000 ل.س', '90,000 ل.س', 'المقاس:', 'كبير', 'الكمية:', '0', 'الرمز:', 'A1',
      '6 قطعة', '50,000 ل.س', 'متوفر دائماً',
      'صنف 3', 'بلا سعر',
    ]);
    expect(text).toEqual(expect.arrayContaining(['الألبسة › قمصان', 'الموديل', 'X1', 'newer', 'يبقى']));
  });

  it('النص الإنجليزي والوصف حين يوجدان فقط', () => {
    expect(view({})).not.toContain('النص الإنجليزي');
    expect(view({ name_en: 'Shirt', description: 'قطن' })).toEqual(expect.arrayContaining(['النص الإنجليزي', 'Shirt', 'الوصف', 'قطن']));
  });
});
