import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileProvider } from '@/components/ProfileContext';
import { fetchBranchesByStore } from '@/lib/data/branches';
import { createProduct, deleteProduct, fetchProductById, mapProduct, updateProduct } from '@/lib/data/products';
import { fetchStoreById, fetchStoreNames } from '@/lib/data/stores';
import { deleteImageObjects } from '@/lib/supabase';
import { emptyLabels } from '@/lib/trendsy/reference';
import type { Branch, Product, Profile, Store } from '@/lib/types';
import ProductDetails from '../ProductDetails';
import ProductForm from '../ProductForm';
import ProductsPage from '../ProductsPage';
import QuickAddProduct from '../QuickAddProduct';
import { mount, type FakeNode } from './dom';

const router = { pop: vi.fn(), push: vi.fn(), replace: vi.fn() };
vi.mock('@/components/RouterContext', () => ({ useRouter: () => router }));
vi.mock('@/lib/supabase', () => ({
  supabase: {},
  deleteImageObjects: vi.fn(async () => {}),
  filterStoredPaths: (paths: string[]) => paths,
  removedImages: () => [],
  resolveImageUrl: async (path: string) => path,
  uploadImage: async (_folder: string, file: string) => file,
}));
vi.mock('@/lib/toast', () => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));
vi.mock('@/lib/data/branches', () => ({ fetchBranchesByStore: vi.fn() }));
vi.mock('@/lib/data/stores', () => ({ fetchStoreById: vi.fn(), fetchStoreNames: vi.fn(), getCreatorNames: async () => ({}) }));
vi.mock('@/lib/data/products', async (original) => ({
  ...(await original<typeof import('@/lib/data/products')>()),
  fetchProductById: vi.fn(),
  createProduct: vi.fn(),
  deleteProduct: vi.fn(),
  fetchAllProducts: async () => ({ items: [], hasMore: false }),
  countAllProducts: async () => 0,
  updateProduct: vi.fn(),
}));
vi.mock('@/lib/useTrendsyReference', () => ({ useTrendsyReference: () => ({ index: null, labels: emptyLabels, error: null, retry() {} }) }));

const profile: Profile = { id: 'u1', fullName: '', role: 'employee', canEdit: true, canDelete: false, isActive: true };
const option = (key: string, price: number) => ({ key, name: key, values: [], price });
const product = mapProduct({ id: 'p1', store_id: 's1', branch_id: null, name: 'قميص', images_url: ['a.jpg'], options: [option('أحمر', 500), option('أزرق', 700)] });

let page: FakeNode;
let unmount: () => Promise<void>;
let press: (key: string) => Promise<void>;
const open = async (node: React.ReactNode, who = profile) => {
  ({ page, unmount, press } = await mount(<ProfileProvider profile={who}>{node}</ProfileProvider>));
};

/** طلب ينتظر أن يجيبه الاختبار. */
const pending = <T,>(request: { mockImplementationOnce: (f: () => Promise<T>) => unknown }) => {
  let answer: (value: T) => void = () => {};
  request.mockImplementationOnce(() => new Promise<T>((resolve) => (answer = resolve)));
  return (value: T) => act(async () => answer(value));
};
const branch = (id: string, isActive: boolean) => ({ id, name: id, isActive }) as Branch;

beforeEach(() => {
  vi.mocked(fetchStoreById).mockResolvedValue({ id: 's1', name: 'النور', trendsyCategoryIds: [] } as unknown as Store);
  vi.mocked(fetchBranchesByStore).mockResolvedValue([]);
  vi.mocked(fetchProductById).mockResolvedValue(product);
});
afterEach(async () => {
  await unmount();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('تعديل المنتج', () => {
  it('فشل تحميل المنتج يعرض إعادة المحاولة لا نموذجاً يُحفظ فوق بياناته', async () => {
    vi.mocked(fetchProductById).mockRejectedValueOnce('تعذّر الاتصال بالخادم');
    await open(<ProductForm storeId="s1" productId="p1" />);
    expect(page.textContent).toContain('تعذّر الاتصال بالخادم');
    expect(page.textContent).not.toContain('حفظ المنتج');

    await page.button('إعادة المحاولة').fire('onClick');
    expect(page.textContent).toContain('حفظ المنتج');
    expect(page.fields('اسم المنتج')[0].value).toBe('قميص');
  });

  it('بلا صلاحية تعديل لا يُحمَّل المنتج ولا يُفتح النموذج', async () => {
    await open(<ProductForm storeId="s1" productId="p1" />, { ...profile, canEdit: false });
    expect(page.textContent).toContain('ليس لديك صلاحية لتعديل المنتجات');
    expect(page.textContent).not.toContain('حفظ المنتج');
    expect(fetchProductById).not.toHaveBeenCalled();
    await unmount();
    await open(<ProductForm storeId="s1" />, { ...profile, canEdit: false });
    expect(page.textContent).toContain('حفظ المنتج');
  });

  it('الحفظ يعود إلى الشاشة السابقة مرة واحدة، ولا ينقل من غادر النموذج أثناءه', async () => {
    let finish = pending<Product>(vi.mocked(updateProduct));
    await open(<ProductForm storeId="s1" productId="p1" />);
    await page.fields('اسم المنتج')[0].type('قميص قطن');
    await page.button('حفظ المنتج').fire('onClick');
    await page.button('رجوع').fire('onClick');
    expect(router.pop).not.toHaveBeenCalled();
    await finish(product);
    expect(router.pop).toHaveBeenCalledTimes(1);

    router.pop.mockClear();
    finish = pending<Product>(vi.mocked(updateProduct));
    await page.button('حفظ المنتج').fire('onClick');
    await unmount();
    await finish(product);
    expect(router.pop).not.toHaveBeenCalled();
  });

  it('الحقول مقفلة أثناء الحفظ: ما يُكتب بعد إرسالها يضيع بصمت', async () => {
    const locked = () => page.all((n) => n.nodeName === 'FIELDSET')[0].attributes.has('disabled');
    const finish = pending<Product>(vi.mocked(updateProduct));
    await open(<ProductForm storeId="s1" productId="p1" />);
    await page.fields('اسم المنتج')[0].type('قميص قطن');
    expect(locked()).toBe(false);
    await page.button('حفظ المنتج').fire('onClick');
    expect(locked()).toBe(true);
    await finish(product);
    expect(locked()).toBe(false);
  });

  it('منتج في فرع محذوف: يظهر مكانه ليُنقل إلى المتجر الرئيسي، وإلا فلا مكان لمتجر بلا فروع', async () => {
    await open(<ProductForm storeId="s1" productId="p1" />);
    expect(page.fields('مكان المنتج')).toHaveLength(0);
    await unmount();

    vi.mocked(fetchProductById).mockResolvedValue({ ...product, branchId: 'gone' });
    await open(<ProductForm storeId="s1" productId="p1" />);
    const choices = () => page.fields('مكان المنتج')[0].options.map((o) => o.textContent);
    expect(choices()).toEqual(['المتجر الرئيسي', 'الفرع الحالي']);
    await page.fields('مكان المنتج')[0].type('');
    expect(choices()).toEqual(['المتجر الرئيسي', 'الفرع الحالي']);
    await page.button('حفظ المنتج').fire('onClick');
    expect(vi.mocked(updateProduct).mock.calls[0][1].branchId).toBeUndefined();
  });
});

describe('مكان المنتج', () => {
  const choices = () => page.fields('مكان المنتج')[0].options.map((o) => [o.textContent, o.attributes.has('disabled')]);

  it('الفرع المعطّل يظهر ولا يُختار، إلا لمنتج محفوظ فيه', async () => {
    vi.mocked(fetchBranchesByStore).mockResolvedValue([branch('b1', true), branch('b2', false)]);
    await open(<ProductForm storeId="s1" branchId="b2" />);
    expect(choices()).toEqual([
      ['اختر مكان المنتج', true], ['المتجر الرئيسي', false], ['فرع: b1', false], ['فرع: b2 (معطّل)', true],
    ]);
    await unmount();

    vi.mocked(fetchProductById).mockResolvedValue({ ...product, branchId: 'b2' });
    await open(<ProductForm storeId="s1" productId="p1" />);
    expect(choices()).toEqual([['المتجر الرئيسي', false], ['فرع: b1', false], ['فرع: b2 (معطّل)', false]]);
  });
});

describe('متجر محذوف', () => {
  it('لا يُفتح نموذج منتج لا تعرضه أي قائمة', async () => {
    vi.mocked(fetchStoreById).mockResolvedValue(null);
    await open(<ProductForm storeId="s1" />);
    expect(page.textContent).toContain('المتجر محذوف أو لم يعد متاحاً');
    expect(page.textContent).not.toContain('حفظ المنتج');
    await unmount();
    await open(<QuickAddProduct open storeId="s1" onClose={() => {}} onAdded={() => {}} />);
    expect(page.textContent).toContain('المتجر محذوف أو لم يعد متاحاً');
    expect(page.fields('اسم المنتج')).toHaveLength(0);
    expect(page.button('حفظ المنتج').attributes.has('disabled')).toBe(true);
  });
});

describe('حذف المنتج', () => {
  const manager = { ...profile, canDelete: true };
  /** زر التأكيد في النافذة، بعد زر الصفحة الذي بالاسم نفسه. */
  const confirm = () => page.all((n) => n.nodeName === 'BUTTON' && n.textContent === 'حذف')[1];
  const openDialog = async () => {
    await open(<ProductDetails productId="p1" />, manager);
    await page.button('حذف').fire('onClick');
  };

  it('أثناء الحذف لا تُغلق النافذة، وبعده رجوع واحد', async () => {
    const finish = pending<void>(vi.mocked(deleteProduct));
    await openDialog();
    await confirm().fire('onClick');
    await press('Escape');
    expect(page.all((n) => n.attributes.get('role') === 'dialog')).toHaveLength(1);
    expect(router.pop).not.toHaveBeenCalled();
    await finish();
    expect(router.pop).toHaveBeenCalledTimes(1);
    expect(deleteImageObjects).toHaveBeenCalledWith(['a.jpg']);
  });

  it('من غادر الصفحة أثناء الحذف لا يُرجَع شاشة أخرى', async () => {
    const finish = pending<void>(vi.mocked(deleteProduct));
    await openDialog();
    await confirm().fire('onClick');
    await unmount();
    await finish();
    expect(router.pop).not.toHaveBeenCalled();
  });

  it('حذف مرفوض: الصور باقية والصفحة مفتوحة', async () => {
    vi.mocked(deleteProduct).mockRejectedValueOnce('لا تملك صلاحية حذف هذا المنتج');
    await openDialog();
    await confirm().fire('onClick');
    expect(deleteImageObjects).not.toHaveBeenCalled();
    expect(router.pop).not.toHaveBeenCalled();
    await press('Escape');
    expect(page.all((n) => n.attributes.get('role') === 'dialog')).toHaveLength(0);
  });
});

describe('«منتجاتي»', () => {
  const merchant = { ...profile, role: 'merchant' as const };

  it('جواب متاجر التاجر المتأخر لا ينقله من شاشة فتحها بعد «إضافة منتج»', async () => {
    const own = [{ id: 's1', name: 'النور' }];
    vi.mocked(fetchStoreNames).mockResolvedValue(own);
    const add = () => page.all((n) => n.nodeName === 'BUTTON' && n.textContent === 'إضافة منتج')[0].fire('onClick');
    await open(<ProductsPage scope={{ type: 'all' }} />, merchant);
    await add();
    expect(router.push).toHaveBeenCalledWith({ name: 'product-form', storeId: 's1' });
    await unmount();

    router.push.mockClear();
    const answer = pending(vi.mocked(fetchStoreNames));
    await open(<ProductsPage scope={{ type: 'all' }} />, merchant);
    await add();
    await unmount();
    await answer(own);
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('بطاقات الأصناف', () => {
  it('بطاقة مطوية فتحها خطأ تبقى مفتوحة بعد إصلاحه، فلا تنقطع الكتابة', async () => {
    await open(<ProductForm storeId="s1" productId="p1" />);
    await page.fields('السعر قبل الخصم')[0].type('9');
    const [first] = page.all((n) => n.nodeName === 'BUTTON' && n.attributes.get('aria-expanded') === 'true');
    await first.fire('onClick');
    expect(page.fields('السعر قبل الخصم')).toHaveLength(1);

    await page.button('حفظ المنتج').fire('onClick');
    expect(updateProduct).not.toHaveBeenCalled();
    const [input] = page.fields('السعر قبل الخصم');
    expect(input.attributes.get('aria-invalid')).toBe('true');
    for (const text of ['95', '950', '9500']) {
      await input.type(text);
      expect(page.fields('السعر قبل الخصم')[0]).toBe(input);
    }
    expect(input.attributes.has('aria-invalid')).toBe(false);
    await first.fire('onClick');
    expect(page.fields('السعر قبل الخصم')).toHaveLength(1);
  });
});

describe('الإضافة السريعة', () => {
  const quickAdd = (onAdded = vi.fn()) => <QuickAddProduct open storeId="s1" onClose={() => {}} onAdded={onAdded} />;

  it('بعد حفظ ناجح تعود فارغة، وبعد حفظ فاشل يبقى ما كُتب', async () => {
    const onAdded = vi.fn();
    await open(quickAdd(onAdded));
    const name = () => page.fields('اسم المنتج')[0];
    await name().type('حذاء');
    vi.mocked(createProduct).mockRejectedValueOnce('تعذّر الاتصال بالخادم').mockResolvedValueOnce(product);
    await page.button('حفظ المنتج').fire('onClick');
    expect(name().value).toBe('حذاء');
    expect(onAdded).not.toHaveBeenCalled();
    await page.button('حفظ المنتج').fire('onClick');
    expect(name().value).toBe('');
    expect(onAdded).toHaveBeenCalledTimes(1);
  });

  it('أثناء الحفظ لا تُكتب الحقول ولا تُغلق النافذة', async () => {
    const onClose = vi.fn();
    const finish = pending<Product>(vi.mocked(createProduct));
    await open(<QuickAddProduct open storeId="s1" onClose={onClose} onAdded={() => {}} />);
    await page.fields('اسم المنتج')[0].type('حذاء');
    await page.button('حفظ المنتج').fire('onClick');
    expect(page.all((n) => n.nodeName === 'FIELDSET')[0].attributes.has('disabled')).toBe(true);
    await press('Escape');
    expect(onClose).not.toHaveBeenCalled();
    await finish(product);
    await press('Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('محاولات المسودة الواحدة بمعرّف واحد، ولو اكتملت في النموذج الكامل، والمسودة التالية بمعرّف جديد', async () => {
    const sentIds = () => vi.mocked(createProduct).mock.calls.map(([, , id]) => id);
    vi.mocked(createProduct).mockRejectedValue('تعذّر الاتصال بالخادم');
    await open(quickAdd());
    await page.fields('اسم المنتج')[0].type('حذاء');
    await page.button('حفظ المنتج').fire('onClick');
    await page.button('حفظ المنتج').fire('onClick');
    await page.button('كل التفاصيل').fire('onClick');
    const [{ draft }] = router.push.mock.calls[0];

    vi.mocked(createProduct).mockResolvedValue(product);
    await page.button('حفظ المنتج').fire('onClick');
    await page.fields('اسم المنتج')[0].type('حقيبة');
    await page.button('حفظ المنتج').fire('onClick');
    await unmount();
    await open(<ProductForm storeId="s1" draft={draft} />);
    await page.button('حفظ المنتج').fire('onClick');

    const [first, second, third, next, full] = sentIds();
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect([second, third, full]).toEqual([first, first, first]);
    expect(next).not.toBe(first);
  });

  it('Escape في عارض الصور يغلقه وحده، والثانية تغلق النافذة', async () => {
    const onClose = vi.fn();
    await open(<QuickAddProduct open storeId="s1" onClose={onClose} onAdded={() => {}} />);
    const [picker] = page.all((n) => n.nodeName === 'INPUT' && n.props.type === 'file');
    await picker.fire('onChange', { target: { files: ['a.jpg'] } });
    await page.button('تكبير الصورة').fire('onClick');
    const dialogs = () => page.all((n) => n.attributes.get('role') === 'dialog');
    expect(dialogs()).toHaveLength(2);

    await press('Escape');
    expect(dialogs()).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
    await press('Escape');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
