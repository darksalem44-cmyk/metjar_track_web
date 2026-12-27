import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { BranchView } from '@/components/branches/BranchDetails';
import BranchForm from '@/components/branches/BranchForm';
import { ProfileProvider } from '@/components/ProfileContext';
import { RouterProvider } from '@/components/RouterContext';
import type { Branch, Product, Profile, Store } from '@/lib/types';
import { formatDateLocal } from '@/lib/utils';
import { StoreView } from '../StoreDetails';
import StoreForm from '../StoreForm';
import { StoreQr } from '../StoreQrPage';

vi.mock('@/lib/supabase', () => import('../../../lib/__tests__/helpers/supabase'));

const manager: Profile = { id: 'm', fullName: 'مدير', role: 'manager', canEdit: true, canDelete: true, isActive: true };
const employee: Profile = { id: 'e', fullName: 'موظف', role: 'employee', canEdit: false, canDelete: false, isActive: true };

const store: Store = {
  id: 's1', name: 'متجر النور', phone: '0944123456', openAt: '08:00:00', closeAt: '20:00:00', isBranch: false,
  coverImageUrls: [], createdBy: 'm', createdAt: '2026-12-01', updatedAt: '2026-12-01', customFields: { المالك: 'سامر' },
  paymeraQrImageUrl: 'stores/q.jpg', actualDistance: 1500, contactName: 'سامر الأحمد', trendsyCategoryIds: [],
  closedDays: ['fri'], trendsyMissing: ['phone', 'categories'],
};
const readiness = { storeId: 's1', total: 12, ready: 5, missing: {} };

const html = (profile: Profile, node: React.ReactNode) =>
  renderToStaticMarkup(
    <ProfileProvider profile={profile}>
      <RouterProvider initial={{ name: 'home' }}>{node}</RouterProvider>
    </ProfileProvider>,
  );
/** النص المرئي بلا وسوم ولا فواصل React. */
const text = (markup: string) => markup.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, '|');
const page = (profile: Profile, over: Partial<Store> = {}, ready: typeof readiness | null = readiness, products: Product[] = [], branches: Branch[] = []) =>
  html(
    profile,
    <StoreView store={{ ...store, ...over }} branches={branches} products={products} productCount={products.length} creatorName="مدير" readiness={ready} onChanged={() => {}} />,
  );

describe('تفاصيل المتجر', () => {
  it('المدير: الجاهزية وما ينقص والأزرار كلها', () => {
    const shown = text(page(manager));
    for (const expected of [
      'ينقص المتجر لترندسي', 'رقم الهاتف', 'التصنيفات الرئيسية في ترندسي', 'جاهز لترندسي: 5 من 12 منتجاً', 'ربط التصنيفات',
      'تصدير إلى ترندسي', 'تعديل', 'حذف', 'المسافة الفعلية', '1.5 كم', '8:00 ص - 8:00 م', 'أيام العطلة', 'الجمعة', 'سامر الأحمد',
    ]) expect(shown).toContain(expected);
  });

  it('موظف بلا صلاحيات: لا تعديل ولا حذف ولا ربط ولا تصدير ولا مسافة', () => {
    const shown = text(page(employee));
    for (const hidden of ['ربط التصنيفات', 'تصدير إلى ترندسي', '|تعديل|', '|حذف|', 'إضافة فرع', 'المسافة الفعلية']) {
      expect(shown).not.toContain(hidden);
    }
    expect(shown).toContain('جاهز لترندسي: 5 من 12 منتجاً');
    expect(text(page({ ...employee, canEdit: true }))).toContain('ربط التصنيفات');
  });

  it('جاهزية تعذّر حسابها سطر مع إعادة المحاولة، لا صفحة متجر بلا منتجات', () => {
    const shown = text(page(employee, {}, null));
    expect(shown).toContain('تعذّر حساب الجاهزية لترندسي|');
    expect(shown).toContain('إعادة المحاولة');
    expect(text(page(employee))).not.toContain('إعادة المحاولة');
  });

  it('محفظة لها صورة QR بلا معرف تظهر، ومتجر بلا محافظ لا قسم له', () => {
    const wallets = page(manager);
    expect(text(wallets)).toContain('محفظة Paymera');
    expect(text(wallets)).not.toContain('محفظة شام كاش');
    expect(wallets).toContain('تكبير رمز QR لمحفظة Paymera');
    expect(text(page(manager, { paymeraQrImageUrl: undefined }))).not.toContain('المحافظ الإلكترونية');
  });

  it('آخر منتج أُضيف: مدته بجانب تاريخه، ولا يتكرر التاريخ لمنتج أقدم من أسبوع', () => {
    const lastAdded = (daysAgo: number) => {
      const createdAt = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
      const product = { id: 'p', name: 'قميص', createdAt, imageUrls: [], variants: [], priceOptions: [], options: [], currency: 'SYP', price: 0 };
      const shown = text(page(manager, {}, readiness, [product as unknown as Product]));
      const line = shown.slice(shown.indexOf('آخر منتج أُضيف:'), shown.indexOf('قميص'));
      return { line, dates: line.split(formatDateLocal(createdAt)).length - 1 };
    };
    expect(lastAdded(2)).toMatchObject({ line: expect.stringContaining('(منذ يومين)'), dates: 1 });
    expect(lastAdded(30).dates).toBe(1);
  });

  it('رمز الفرع وهاتفه معزولان: الهاتف لا يبدو رمزاً، و«+» تبقى في أوله', () => {
    const branch: Branch = { ...store, id: 'b1', storeId: 's1', name: 'فرع المزة', isActive: false, branchCode: 'BR-A1', phone: '+963944123456' };
    const markup = page(manager, {}, readiness, [], [branch]);
    expect(markup).toContain('الرمز <bdi dir="ltr">BR-A1</bdi> • <bdi dir="ltr">+963944123456</bdi>');
  });

  it('واتساب للرقم الصالح فقط', () => {
    expect(page(manager)).toContain('href="https://wa.me/963944123456"');
    expect(page(manager, { phone: '12' })).not.toContain('wa.me');
  });
});

it('تصنيفات وسوق محفوظة تظهر ولو لم تصل قوائم ترندسي', () => {
  const shown = text(page(employee, { trendsyCategoryIds: ['r1', 'r2'], trendsyMarketId: 'm1' }));
  expect(shown).toContain('تصنيف محفوظ، تصنيف محفوظ');
  expect(shown).toContain('سوق محفوظ');
});

it('تفاصيل الفرع: المسافة الفعلية لكل من يفتحه', () => {
  const branch: Branch = { ...store, id: 'b1', storeId: 's1', name: 'فرع المزة', isActive: true };
  const view = (actualDistance?: number) =>
    text(
      html(
        employee,
        <BranchView branch={{ ...branch, actualDistance }} storeId="s1" storeName="متجر النور" creatorName="" products={[]} productCount={0} onChanged={() => {}} />,
      ),
    );
  expect(view(850)).toMatch(/المسافة الفعلية\|+850 م/);
  expect(view()).not.toContain('المسافة الفعلية');
});

describe('النماذج', () => {
  it('متجر جديد: قسم ترندسي كامل، ولا وقت افتتاح مكتوب مسبقاً', () => {
    const markup = html(employee, <StoreForm />);
    const shown = text(markup);
    for (const label of [
      'اسم الشخص المسؤول', 'اسم المتجر بالإنجليزي', 'ماذا يبيع المتجر؟', 'شعار المتجر', 'التصنيفات الرئيسية (حتى 3)', 'السوق',
      'خارج الأسواق', 'أيام العطلة', 'السبت', 'الجمعة', 'يوجد حساب شام كاش', 'موقعي الحالي',
    ]) expect(shown).toContain(label);
    expect(markup).not.toContain('08:00');
    expect(shown).not.toContain('رقم محفظة');
  });

  it('بلا صلاحية تعديل لا يُفتح النموذج', () => {
    expect(text(html(employee, <StoreForm storeId="s1" />))).toContain('ليس لديك صلاحية لتعديل المتاجر');
    expect(text(html(employee, <BranchForm storeId="s1" />))).toContain('ليس لديك صلاحية لتعديل الفروع');
    expect(text(html(manager, <BranchForm storeId="s1" />))).toContain('رمز الفرع');
  });
});

it('رمز QR: يحتاج سجلاً تجارياً، والتعديل لمن يملكه', () => {
  const withRegister = html(employee, <StoreQr store={{ ...store, commercialRegister: ' 12/34 ' }} />);
  expect(withRegister).toContain('https://trend-sy.com/');
  expect(withRegister).not.toContain('public/qr');
  expect(withRegister).toContain('<canvas');
  expect(text(html(manager, <StoreQr store={store} />))).toMatch(/لا يوجد سجل تجاري.*تعديل المتجر/);
  expect(text(html(employee, <StoreQr store={store} />))).not.toContain('تعديل المتجر');
});
