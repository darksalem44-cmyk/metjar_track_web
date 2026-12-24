import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hasUnsavedChanges } from '@/components/forms/unsavedChanges';
import { ProfileProvider } from '@/components/ProfileContext';
import { fetchBranchesByStore } from '@/lib/data/branches';
import { createProduct, fetchProductById, isProductCreated, mapProduct, updateProduct } from '@/lib/data/products';
import { fetchStoreById } from '@/lib/data/stores';
import { deleteImageObjects } from '@/lib/supabase';
import { toastError } from '@/lib/toast';
import { newProductDraft } from '@/lib/trendsy/draft';
import { emptyLabels } from '@/lib/trendsy/reference';
import type { Profile } from '@/lib/types';
import { PLACE_UNSET, placeError, STORE_GONE, useProductDraft, type ProductFormState } from '../useProductDraft';

vi.mock('@/lib/supabase', () => ({
  supabase: {},
  deleteImageObjects: vi.fn(async () => {}),
  removedImages: (before: string[], after: string[]) => before.filter((path) => !after.includes(path)),
}));
vi.mock('@/lib/toast', () => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));
vi.mock('@/lib/data/branches', () => ({ fetchBranchesByStore: vi.fn() }));
vi.mock('@/lib/data/stores', () => ({ fetchStoreById: vi.fn() }));
vi.mock('@/lib/data/products', async (original) => ({
  ...(await original<typeof import('@/lib/data/products')>()),
  createProduct: vi.fn(),
  fetchProductById: vi.fn(),
  isProductCreated: vi.fn(() => false),
  updateProduct: vi.fn(),
}));
vi.mock('@/lib/useTrendsyReference', () => ({ useTrendsyReference: () => ({ index: null, labels: emptyLabels }) }));

const profile: Profile = { id: 'u1', fullName: '', role: 'employee', canEdit: true, canDelete: false, isActive: true };
const saved = mapProduct({
  id: 'p1', store_id: 's1', branch_id: 'gone', name: 'قميص', price: 100, unit: 'kg', unit_value: 2, images_url: ['a.jpg', 'b.jpg'],
  description: 'قطن', category: 'ألبسة', attributes: [{ code: 'new_code', text: 'x', later: 1 }],
});

let root: Root;
let form: ProductFormState;

/** أقل ما يحتاجه React ليشغّل خطافاً لا يرسم شيئاً (لا jsdom في المشروع). */
function fakeContainer(): Element {
  const document = { nodeType: 9, addEventListener() {}, activeElement: null, defaultView: null };
  vi.stubGlobal('document', document);
  vi.stubGlobal('window', { document, HTMLIFrameElement: class {}, addEventListener() {}, removeEventListener() {} });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  return { nodeType: 1, nodeName: 'DIV', tagName: 'DIV', ownerDocument: document, addEventListener() {}, textContent: '' } as unknown as Element;
}
type Options = Parameters<typeof useProductDraft>[0];
function Probe({ options, onRender }: { options: Options; onRender: (state: ProductFormState) => void }) {
  onRender(useProductDraft(options));
  return null;
}
const open = (options: Partial<Options> = {}) =>
  act(async () =>
    root.render(
      <ProfileProvider profile={profile}>
        <Probe
          options={{ storeId: 's1', ...options }}
          onRender={(state) => {
            form = state;
          }}
        />
      </ProfileProvider>,
    ),
  );
const change = (patch: Parameters<ProductFormState['change']>[0]) => act(async () => form.change(patch));
const save = async () => {
  let result: unknown;
  await act(async () => {
    result = await form.save();
  });
  return result;
};
const branch = { id: 'b1', name: 'المزة', isActive: true } as Awaited<ReturnType<typeof fetchBranchesByStore>>[number];

beforeEach(() => {
  vi.mocked(fetchStoreById).mockResolvedValue({ trendsyCategoryIds: ['root'] } as Awaited<ReturnType<typeof fetchStoreById>>);
  vi.mocked(fetchBranchesByStore).mockResolvedValue([branch]);
  vi.mocked(createProduct).mockResolvedValue(saved);
  vi.mocked(fetchProductById).mockResolvedValue(saved);
  vi.mocked(updateProduct).mockResolvedValue(saved);
  root = createRoot(fakeContainer());
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('مكان المنتج', () => {
  it('الاختيار مطلوب لمتجر له فروع، أو لا نعرف بعد إن كانت له فروع', () => {
    const none = { data: null, error: null };
    expect(placeError(PLACE_UNSET, { data: { branches: [branch] }, error: null })).toBe('يرجى اختيار مكان المنتج');
    expect(placeError(PLACE_UNSET, { data: { branches: [] }, error: null })).toBeNull();
    expect(placeError(PLACE_UNSET, none)).toBe('جارٍ تحميل الفروع...');
    expect(placeError(PLACE_UNSET, { ...none, error: 'انقطع' })).toBe('خطأ في تحميل الفروع');
    expect(placeError('', none)).toBeNull();
    expect(placeError('b1', none)).toBeNull();
  });

  it('منتج جديد لا يُحفظ قبل الاختيار، ثم يُحفظ في الفرع المختار', async () => {
    await open();
    await change({ name: 'قميص' });
    expect(await save()).toBeNull();
    expect(form.errors).toMatchObject({ place: 'يرجى اختيار مكان المنتج' });
    expect(createProduct).not.toHaveBeenCalled();
    await change({ branchId: 'b1' });
    expect(form.errors).toBeNull();
    expect(await save()).toBe(form.draft.id);
    expect(createProduct).toHaveBeenCalledWith(expect.objectContaining({ storeId: 's1', branchId: 'b1', name: 'قميص' }), 'u1', form.draft.id);
  });

  it('متجر بلا فروع: يُحفظ في المتجر الرئيسي بلا سؤال', async () => {
    vi.mocked(fetchBranchesByStore).mockResolvedValue([]);
    await open();
    await change({ name: 'قميص' });
    await save();
    expect(vi.mocked(createProduct).mock.calls[0][0].branchId).toBeUndefined();
  });

  it('الإضافة من شاشة فرع تبدأ بذلك الفرع، ومسودة الإضافة السريعة بما فيها', async () => {
    await open({ branchId: 'b1' });
    expect(form.draft.branchId).toBe('b1');
    await act(async () => root.unmount());
    root = createRoot(fakeContainer());
    await open({ branchId: 'b1', initial: newProductDraft({ name: 'حذاء', branchId: '', imageUrls: ['x.jpg'] }) });
    expect(form.draft).toMatchObject({ name: 'حذاء', branchId: '', imageUrls: ['x.jpg'] });
  });

  it('فرع معطّل أو محذوف ترفضه القاعدة: لا يبدأ منه منتج جديد، ويبقى مكانَ منتج محفوظ فيه', async () => {
    vi.mocked(fetchBranchesByStore).mockResolvedValue([{ ...branch, isActive: false }]);
    for (const branchId of ['b1', 'gone']) {
      await open({ branchId });
      expect(form).toMatchObject({ draft: { branchId: PLACE_UNSET }, startPlace: PLACE_UNSET });
      await act(async () => root.unmount());
      root = createRoot(fakeContainer());
    }
    await open({ branchId: 'b1' });
    await change({ name: 'قميص' });
    expect(await save()).toBeNull();
    expect(form.errors?.place).toBe('يرجى اختيار مكان المنتج');
    await change({ branchId: '' });
    expect(await save()).toBe(form.draft.id);
    await act(async () => root.unmount());
    root = createRoot(fakeContainer());
    await open({ product: { ...saved, branchId: 'b1' } });
    expect(form).toMatchObject({ draft: { branchId: 'b1' }, startPlace: 'b1' });
  });

  it('النموذج المغلق لا يحمّل بيانات المتجر', async () => {
    await open({ active: false });
    expect(fetchBranchesByStore).not.toHaveBeenCalled();
    await open({ active: true });
    expect(form.context.data?.store?.trendsyCategoryIds).toEqual(['root']);
  });
});

describe('متجر محذوف', () => {
  it('محذوف حين فُتح النموذج', async () => {
    await open();
    expect(form.storeGone).toBe(false);
    await act(async () => root.unmount());
    root = createRoot(fakeContainer());
    vi.mocked(fetchStoreById).mockResolvedValue(null);
    await open();
    expect(form.storeGone).toBe(true);
  });

  it('حُذف والنموذج مفتوح: لا يُنشأ منتج لا تعرضه أي قائمة، وما كُتب يبقى', async () => {
    await open({ branchId: 'b1' });
    await change({ name: 'قميص' });
    vi.mocked(fetchStoreById).mockResolvedValue(null);
    expect(await save()).toBeNull();
    expect(createProduct).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith(STORE_GONE);
    expect(form.draft.name).toBe('قميص');
  });
});

describe('مسودة من سجل المتصفح', () => {
  const initial = { ...newProductDraft({ name: 'الأول', branchId: 'b1', imageUrls: ['a.jpg'] }), id: 'first' };

  it('لم يُحفظ منتجها: تكمل بمعرّفها', async () => {
    await open({ initial });
    expect(form.draft).toMatchObject({ id: 'first', name: 'الأول' });
  });

  it('حُفظ منتجها: نموذج فارغ بمعرّف جديد، فلا يُكتب منتج آخر فوقه', async () => {
    vi.mocked(isProductCreated).mockImplementation((id) => id === 'first');
    await open({ initial });
    expect(form.draft).toMatchObject({ name: '', imageUrls: [], branchId: PLACE_UNSET });
    expect(form.draft.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('تعديل منتج', () => {
  it('فشل تحميل الفروع لا يفرّغ النموذج ولا يمنع الحفظ، ولا ينقل المنتج من فرعه', async () => {
    vi.mocked(fetchBranchesByStore).mockRejectedValue('انقطع الاتصال');
    await open({ product: saved });
    expect(form.context.error).toBe('انقطع الاتصال');
    await change({ isBestSeller: true });
    expect(await save()).toBe('p1');
    expect(updateProduct).toHaveBeenCalledWith('p1', expect.objectContaining({
      branchId: 'gone', name: 'قميص', description: 'قطن', category: 'ألبسة', imageUrls: ['a.jpg', 'b.jpg'],
      attributes: [{ code: 'new_code', text: 'x', extra: { later: 1 } }],
    }), expect.objectContaining({ id: 'p1' }));
  });

  it('الصور المحذوفة من المنتج تُحذف من التخزين بعد نجاح الحفظ فقط', async () => {
    await open({ product: saved });
    await change({ imageUrls: ['b.jpg', 'c.jpg'] });
    vi.mocked(updateProduct).mockRejectedValueOnce('تعذّر الحفظ');
    expect(await save()).toBeNull();
    expect(deleteImageObjects).not.toHaveBeenCalled();
    expect(form.draft.imageUrls).toEqual(['b.jpg', 'c.jpg']);
    await save();
    expect(deleteImageObjects).toHaveBeenCalledWith(['a.jpg']);
  });
});

describe('صور رُفعت ثم أُزيلت', () => {
  const upload = (...paths: string[]) =>
    act(async () => {
      form.onUploadingChange(true);
      form.onUploadingChange(false, paths);
    });

  it('تُحذف من التخزين بعد نجاح الحفظ لا قبله، ولو رُفعت في الإضافة السريعة', async () => {
    await open({ initial: newProductDraft({ name: 'حذاء', branchId: '', imageUrls: ['quick.jpg', 'kept.jpg'] }) });
    await upload('wrong.jpg', 'new.jpg');
    await change({ imageUrls: ['kept.jpg', 'new.jpg'] });
    vi.mocked(createProduct).mockRejectedValueOnce('تعذّر الاتصال بالخادم');
    expect(await save()).toBeNull();
    expect(deleteImageObjects).not.toHaveBeenCalled();
    await save();
    expect(deleteImageObjects).toHaveBeenCalledExactlyOnceWith(['quick.jpg', 'wrong.jpg']);
  });

  it('صور منتج حُفظ من قبل لا تُحذف حين يعود سجل المتصفح إلى مسودته', async () => {
    vi.mocked(isProductCreated).mockReturnValue(true);
    await open({ initial: { ...newProductDraft({ name: 'الأول', branchId: '', imageUrls: ['a.jpg'] }), id: 'first' } as Options['initial'] });
    await change({ name: 'الثاني', branchId: '' });
    await save();
    expect(createProduct).toHaveBeenCalledOnce();
    expect(deleteImageObjects).not.toHaveBeenCalled();
    vi.mocked(isProductCreated).mockReturnValue(false);
  });
});

describe('ما لم يُحفظ', () => {
  it('نموذج لم يُكتب فيه شيء لا يسأل، وبعد الكتابة يسأل حتى يُحفظ', async () => {
    await open({ product: saved });
    expect(hasUnsavedChanges()).toBe(false);
    await change({ name: 'قميص قطن' });
    expect(hasUnsavedChanges()).toBe(true);
    await change({ name: saved.name });
    expect(hasUnsavedChanges()).toBe(false);
    await change({ name: 'قميص قطن' });
    await save();
    expect(hasUnsavedChanges()).toBe(false);
  });

  it('مسودة الإضافة السريعة لم تُحفظ بعد', async () => {
    await open({ initial: newProductDraft({ name: 'حذاء', branchId: '' }) });
    expect(hasUnsavedChanges()).toBe(true);
  });

  it('إضافة سريعة مغلقة، أو أُعيدت إلى البداية، لا تسأل', async () => {
    await open({ branchId: 'b1' });
    await change({ name: 'حذاء' });
    expect(hasUnsavedChanges()).toBe(true);
    await open({ branchId: 'b1', active: false });
    expect(hasUnsavedChanges()).toBe(false);
    await open({ branchId: 'b1' });
    await act(async () => form.reset());
    expect(hasUnsavedChanges()).toBe(false);
  });
});

describe('الأصناف', () => {
  it('الصنف الجديد نسخة من الأخير، والتعديل والحذف بالمفتاح', async () => {
    await open({ product: saved });
    const [first] = form.draft.options;
    await act(async () => form.changeOption(first.key, { sku: 'A1', stockQty: '5' }));
    await act(async () => form.addOption());
    const [, second] = form.draft.options;
    expect(second).toMatchObject({ price: '100', unit: 'kg', unitValue: '2', sku: '', stockQty: '' });
    await act(async () => form.changeOption(second.key, { price: '200' }));
    expect(form.draft.options.map((o) => o.price)).toEqual(['100', '200']);
    await act(async () => form.removeOption(first.key));
    expect(form.draft.options.map((o) => o.key)).toEqual([second.key]);
  });

  it('reset يعيد المسودة إلى بدايتها ويزيل الأخطاء', async () => {
    await open({ branchId: 'b1' });
    await save();
    expect(form.errors?.name).toBe('اسم المنتج مطلوب');
    await change({ name: 'قميص', isBestSeller: true });
    await act(async () => form.reset());
    expect(form.errors).toBeNull();
    expect(form.draft).toMatchObject({ name: '', isBestSeller: false, branchId: 'b1' });
  });
});
