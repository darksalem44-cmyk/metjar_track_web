import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { Loaded } from '@/components/accounts/useLoad';
import { RouterProvider } from '@/components/RouterContext';
import type { StoreProductStats } from '@/lib/data/storeProductStats';
import StoreProductStatsPage from '../StoreProductStatsPage';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const load = vi.hoisted(() => ({ stats: {} as unknown }));
vi.mock('@/components/accounts/useLoad', () => ({
  useLoad: (key: string) => (key === 'stats' ? load.stats : { data: { ids: null }, loading: false, error: null, reload: () => {} }),
}));

/** قيم البطاقات وعناوينها، قبل خانة البحث. */
const cards = (state: Partial<Loaded<StoreProductStats[]>>) => {
  load.stats = { data: null, loading: false, error: null, reload: () => {}, ...state };
  const html = renderToStaticMarkup(
    <RouterProvider initial={{ name: 'home' }}>
      <StoreProductStatsPage />
    </RouterProvider>,
  );
  return html
    .slice(html.indexOf('تحديث'), html.indexOf('<input'))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
};
const store = (over: Partial<StoreProductStats>): StoreProductStats => ({
  storeId: 'a', storeName: 'متجر النور', total: 0, unpriced: 0, priced: 0, ready: 0, ...over,
});

it('لا أصفار أثناء التحميل ولا بعد الفشل', () => {
  const unknown = (mark: string) =>
    `${mark} المتاجر ${mark} إجمالي المنتجات ${mark} غير مسعّرة ${mark} مسعّرة ${mark} جاهز لترندسي `;
  expect(cards({ loading: true })).toContain(unknown('…'));
  expect(cards({ error: 'تعذّر الاتصال بالخادم' })).toContain(unknown('—'));
  // فشل التحديث بعد عرض أرقام سابقة
  expect(cards({ data: [store({ total: 9 })], error: 'تعذّر الاتصال بالخادم' })).toContain(unknown('—'));
});

it('الأرقام والنسبة بعد وصولها، ولا نسبة بلا منتجات', () => {
  expect(cards({ data: [store({ total: 1200, unpriced: 300, priced: 900, ready: 600 })] })).toContain(
    '1 المتاجر 1,200 إجمالي المنتجات 300 غير مسعّرة 900 مسعّرة 600 جاهز لترندسي (50%) ',
  );
  // 100% تعني أن كل المنتجات جاهزة، كما في ملف CSV
  expect(cards({ data: [store({ total: 1000, priced: 1000, ready: 999 })] })).toContain('999 جاهز لترندسي (99%) ');
  expect(cards({ data: [store({})] })).toContain('0 جاهز لترندسي ');
  expect(cards({ data: [store({})] })).not.toContain('%');
});
