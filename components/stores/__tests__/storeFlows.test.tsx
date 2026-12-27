import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BranchDetails from '@/components/branches/BranchDetails';
import BranchForm from '@/components/branches/BranchForm';
import BranchesPage from '@/components/branches/BranchesPage';
import { ProfileProvider } from '@/components/ProfileContext';
import { FakeNode, mount } from '@/components/products/__tests__/dom';
import { createBranch, fetchBranchById, fetchBranchesByStore, updateBranch } from '@/lib/data/branches';
import { countAllStores, createStore, deleteStore, fetchStoreById, fetchStores, updateStore } from '@/lib/data/stores';
import { toastError, toastSuccess } from '@/lib/toast';
import type { Branch, Profile, Store } from '@/lib/types';
import StoreDetails, { StoreView } from '../StoreDetails';
import StoreForm from '../StoreForm';
import StoresList from '../StoresList';

const router = { pop: vi.fn(), push: vi.fn(), replace: vi.fn() };
vi.mock('@/components/RouterContext', () => ({ useRouter: () => router }));
vi.mock('@/lib/supabase', () => ({
  supabase: {}, deleteImageObjects: async () => {}, removedImages: () => [], resolveImageUrl: async (v: string) => v,
}));
vi.mock('@/lib/toast', () => ({ toastError: vi.fn(), toastSuccess: vi.fn() }));
vi.mock('next/dynamic', () => ({ default: () => () => null })); // الخريطة
vi.mock('@/lib/useTrendsyReference', () => ({ useTrendsyReference: () => ({ index: null, labels: {}, error: 'تعذّر', retry() {} }) }));
vi.mock('@/lib/data/branches', () => ({
  createBranch: vi.fn(), fetchBranchById: vi.fn(), fetchBranchesByStore: vi.fn(), updateBranch: vi.fn(), generateBranchCode: () => `BR-${Math.random()}`,
}));
vi.mock('@/lib/data/stores', async (original) => ({
  ...(await original<typeof import('@/lib/data/stores')>()),
  countAllStores: vi.fn(), createStore: vi.fn(), deleteStore: vi.fn(), fetchStoreById: vi.fn(), fetchStores: vi.fn(), updateStore: vi.fn(),
  getCreatorNames: async () => ({}),
}));

const manager: Profile = { id: 'm', fullName: '', role: 'manager', canEdit: true, canDelete: true, isActive: true };
const store: Store = {
  id: 's1', name: 'النور', openAt: '', isBranch: false, coverImageUrls: [], createdBy: 'm', createdAt: '2026-12-01', updatedAt: '2026-12-01',
  customFields: {}, trendsyCategoryIds: ['r1', 'r2'], trendsyMarketId: 'm1', closedDays: [],
};
const branch: Branch = { ...store, id: 'b1', storeId: 's1', name: 'المزة', isActive: true };

let shown: Awaited<ReturnType<typeof mount>>;
const open = async (node: React.ReactNode, profile = manager) => {
  shown = await mount(<ProfileProvider profile={profile}>{node}</ProfileProvider>);
};
const press = (name: string) => shown.page.button(name).fire('onClick');
const write = (label: string, value: string) => shown.page.fields(label)[0].fire('onChange', { target: { value } });
/** طلب ينتظر أن يجيبه الاختبار. */
const pending = <T,>(request: { mockImplementationOnce: (f: () => Promise<T>) => unknown }) => {
  let answer: (value: T) => void = () => {};
  request.mockImplementationOnce(() => new Promise<T>((resolve) => (answer = resolve)));
  return (value: T) => act(async () => answer(value));
};
const getCurrentPosition = vi.fn();

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('navigator', { geolocation: { getCurrentPosition } });
  vi.mocked(fetchStoreById).mockResolvedValue(store);
  vi.mocked(fetchBranchById).mockResolvedValue(branch);
  vi.mocked(fetchBranchesByStore).mockResolvedValue([]);
  vi.mocked(createStore).mockResolvedValue(store);
  vi.mocked(createBranch).mockResolvedValue(branch);
});
afterEach(async () => {
  await shown.unmount();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

describe('الحفظ', () => {
  it('الرجوع لا يغادر النموذج أثناء الحفظ، والتعديل يعود مرة واحدة', async () => {
    const answer = pending(vi.mocked(updateStore));
    await open(<StoreForm storeId="s1" />);
    await write('اسم المتجر', 'النور الجديد');
    await press('حفظ التعديلات');
    await press('رجوع');
    expect(router.pop).not.toHaveBeenCalled();
    await answer(store);
    expect(router.pop).toHaveBeenCalledTimes(1);
    expect(updateStore).toHaveBeenCalledWith('s1', expect.objectContaining({ name: 'النور الجديد' }), store);
  });

  it.each([
    ['المتجر', <StoreForm key="s" storeId="s1" />, updateStore],
    ['الفرع', <BranchForm key="b" storeId="s1" branchId="b1" />, updateBranch],
  ])('حقول نموذج %s مقفلة أثناء الحفظ: ما يُكتب بعده لن يُحفظ', async (what, form, update) => {
    let fail: (reason: string) => void = () => {};
    vi.mocked(update).mockImplementationOnce(() => new Promise<never>((_, reject) => (fail = reject)));
    await open(form);
    const locked = () => shown.page.all((n) => n.nodeName === 'FIELDSET')[0].props.disabled;
    expect(shown.page.all((n) => n.nodeName === 'FIELDSET')[0].fields(`اسم ${what}`)).toHaveLength(1);
    await write(`اسم ${what}`, 'اسم جديد');
    expect(locked()).toBe(false);
    await press('حفظ التعديلات');
    expect(locked()).toBe(true);
    await act(async () => fail('تعذّر الاتصال بالخادم'));
    expect(locked()).toBe(false);
  });

  it('هاتف واسم مسؤول قديمان لا يصلحان: تنبيه تحت الحقل، وتعديل حقل آخر يُحفظ', async () => {
    vi.mocked(fetchStoreById).mockResolvedValue({ ...store, phone: '0944123456 / 0933123456', contactName: 'م'.repeat(130) });
    vi.mocked(updateStore).mockResolvedValue(store);
    await open(<StoreForm storeId="s1" />);
    expect(shown.page.textContent).toContain('رقم الهاتف غير صحيح');
    expect(shown.page.textContent).toContain('حتى 120 حرفاً');
    await write('اسم الشخص المسؤول', 'م'.repeat(121));
    await press('حفظ التعديلات');
    expect(updateStore).not.toHaveBeenCalled();
    expect(shown.page.fields('اسم الشخص المسؤول')[0].attributes.has('aria-invalid')).toBe(true);
    expect(shown.page.fields('رقم الهاتف')[0].attributes.has('aria-invalid')).toBe(false);
    await write('اسم الشخص المسؤول', 'سامر');
    await press('حفظ التعديلات');
    expect(vi.mocked(updateStore).mock.calls[0][1]).toMatchObject({ contactName: 'سامر', phone: '0944123456 / 0933123456' });
  });

  it('من غادر بزر المتصفح لا يُنقل من شاشته، ويعرف أن الحفظ تمّ', async () => {
    const answerEdit = pending(vi.mocked(updateBranch));
    await open(<BranchForm storeId="s1" branchId="b1" />);
    await write('اسم الفرع', 'فرع المزة');
    await press('حفظ التعديلات');
    await shown.unmount();
    await answerEdit(branch);

    const answerBranch = pending(vi.mocked(createBranch));
    await open(<BranchForm storeId="s1" />);
    await write('اسم الفرع', 'فرع');
    await press('إضافة الفرع');
    await shown.unmount();
    await answerBranch(branch);

    const answerStore = pending(vi.mocked(createStore));
    await open(<StoreForm />);
    await write('اسم المتجر', 'محل');
    await press('إضافة المتجر');
    await shown.unmount();
    await answerStore(store);

    expect(router.pop).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(vi.mocked(toastSuccess).mock.calls.flat()).toEqual([
      'تم حفظ التعديلات بنجاح', 'تم إنشاء الفرع بنجاح', 'تم إنشاء المتجر بنجاح',
    ]);
  });

  it('حفظ مرفوض يضع المؤشر على أول حقل فيه خطأ، في كل مرة', async () => {
    vi.spyOn(FakeNode.prototype as { querySelector: () => FakeNode | null }, 'querySelector').mockImplementation(function (this: FakeNode) {
      return this.all((n) => n.attributes.has('aria-invalid'))[0] ?? null;
    });
    const focus = vi.spyOn(FakeNode.prototype, 'focus');
    for (const [form, save, name, phone] of [
      [<StoreForm key="s" />, 'إضافة المتجر', 'اسم المتجر', 'رقم الهاتف'],
      [<BranchForm key="b" storeId="s1" />, 'إضافة الفرع', 'اسم الفرع', 'رقم الهاتف'],
    ] as const) {
      await open(form);
      await write(phone, '12');
      await press(save);
      expect(focus.mock.contexts).toEqual([shown.page.fields(name)[0]]);
      await write(name, 'النور');
      await press(save);
      expect(focus.mock.contexts.at(-1)).toBe(shown.page.fields(phone)[0]);
      expect(createStore).not.toHaveBeenCalled();
      expect(createBranch).not.toHaveBeenCalled();
      focus.mockClear();
      await shown.unmount();
    }
    vi.restoreAllMocks();
  });

  it('الإعادة بعد فشل: المعرّف نفسه ورمز الفرع نفسه', async () => {
    vi.mocked(createBranch).mockRejectedValueOnce('تعذّر الاتصال بالخادم');
    await open(<BranchForm storeId="s1" />);
    await write('اسم الفرع', 'فرع');
    await press('إضافة الفرع');
    await press('إضافة الفرع');
    const [first, second] = vi.mocked(createBranch).mock.calls;
    expect(second).toEqual(first);
    expect(first[0].branchCode).toMatch(/^BR-/);
    expect(first[2]).toMatch(/^[0-9a-f-]{36}$/);
    await shown.unmount();

    vi.mocked(createStore).mockRejectedValueOnce('تعذّر الاتصال بالخادم');
    vi.mocked(fetchStoreById).mockResolvedValue(null);
    await open(<StoreForm />);
    await write('اسم المتجر', 'محل');
    await press('إضافة المتجر');
    await press('إضافة المتجر');
    const ids = vi.mocked(createStore).mock.calls.map(([, , id]) => id);
    expect(ids).toEqual([ids[0], ids[0]]);
    expect(ids[0]).not.toBe(first[2]);
  });

  it.each([
    ['نعم', false],
    ['لاحقاً', true],
  ])('بعد إنشاء المتجر، جواب «%s»', async (answer, showsQr) => {
    await open(<StoreForm />);
    await write('اسم المتجر', 'محل');
    await press('إضافة المتجر');
    expect(shown.page.textContent).toContain('هل ترغب في إضافة منتجات الآن؟');
    await press(answer);
    expect(router.replace).toHaveBeenCalledWith({ name: 'store-details', storeId: 's1' });
    expect(router.push.mock.calls).toEqual(showsQr ? [[{ name: 'store-qr', storeId: 's1' }]] : []);
  });

  it('حقل خاطئ يوقف الحفظ، ويختفي خطؤه فور إصلاحه', async () => {
    await open(<StoreForm />);
    await press('إضافة المتجر');
    expect(createStore).not.toHaveBeenCalled();
    expect(shown.page.textContent).toContain('اسم المتجر مطلوب');
    await write('اسم المتجر', 'محل');
    expect(shown.page.textContent).not.toContain('اسم المتجر مطلوب');
  });
});

describe('موقع الموظف', () => {
  it('يُقرأ مرة عند فتح نموذج الإضافة ويُحفظ معها، ولا يُسأل عنه عند التعديل', async () => {
    getCurrentPosition.mockImplementation((done) => done({ coords: { latitude: 33.5, longitude: 36.2 } }));
    await open(<BranchForm storeId="s1" />);
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    await write('اسم الفرع', 'فرع');
    await press('إضافة الفرع');
    expect(vi.mocked(createBranch).mock.calls[0][0]).toMatchObject({ userLatitude: 33.5, userLongitude: 36.2 });
    await shown.unmount();
    await open(<BranchForm storeId="s1" branchId="b1" />);
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['المتجر', <StoreForm key="s" storeId="s1" />, updateStore],
    ['الفرع', <BranchForm key="b" storeId="s1" branchId="b1" />, updateBranch],
  ])('نموذج %s: الحفظ ينتظر «موقعي الحالي» الذي لم يجب بعد، ثم يحفظه', async (what, form, update) => {
    let answer: PositionCallback = () => {};
    getCurrentPosition.mockImplementation((done) => (answer = done));
    vi.mocked(update).mockResolvedValue({ ...store, ...branch });
    await open(form);
    await write(`اسم ${what}`, 'اسم جديد');
    const [save] = shown.page.all((n) => n.nodeName === 'BUTTON' && n.textContent === 'حفظ التعديلات');
    await press('موقعي الحالي');
    expect(save.textContent).toBe('جارٍ تحديد الموقع...');
    await save.fire('onClick');
    expect(update).not.toHaveBeenCalled();
    await act(async () => answer({ coords: { latitude: 33.5, longitude: 36.2 } } as GeolocationPosition));
    await press('حفظ التعديلات');
    expect(vi.mocked(update).mock.calls[0][1]).toMatchObject({ name: 'اسم جديد', latitude: 33.5, longitude: 36.2 });
  });

  it('«موقعي الحالي» بلا جواب من المتصفح لا يوقف الحفظ إلى الأبد', async () => {
    await open(<StoreForm storeId="s1" />);
    vi.useFakeTimers();
    await press('موقعي الحالي');
    await act(async () => vi.advanceTimersByTime(30_000));
    vi.useRealTimers();
    expect(toastError).toHaveBeenCalledWith('تعذّر قراءة الموقع، حاول مرة أخرى');
    await write('اسم المتجر', 'النور الجديد');
    await press('حفظ التعديلات');
    expect(updateStore).toHaveBeenCalledTimes(1);
  });

  it('رفض الإذن لا يوقف الإضافة', async () => {
    getCurrentPosition.mockImplementation((_done, fail) => fail({ code: 1 }));
    await open(<StoreForm />);
    await write('اسم المتجر', 'محل');
    await press('إضافة المتجر');
    expect(vi.mocked(createStore).mock.calls[0][0]).toMatchObject({ name: 'محل', userLatitude: undefined });
  });
});

describe('التحميل', () => {
  it('فشل تحميل السجل يعرض إعادة المحاولة لا نموذجاً يُحفظ فوق بياناته', async () => {
    vi.mocked(fetchStoreById).mockRejectedValueOnce('تعذّر الاتصال بالخادم');
    await open(<StoreForm storeId="s1" />);
    expect(shown.page.textContent).toContain('تعذّر الاتصال بالخادم');
    expect(shown.page.textContent).not.toContain('حفظ التعديلات');
    await press('إعادة المحاولة');
    expect(shown.page.fields('اسم المتجر')[0].value).toBe('النور');
  });

  it.each([
    ['نموذج المتجر', <StoreForm key="f" storeId="s1" />],
    ['تفاصيل المتجر', <StoreDetails key="s" storeId="s1" />],
    ['تفاصيل الفرع', <BranchDetails key="b" storeId="s1" branchId="b1" />],
  ])('%s: سجل غير موجود يعود إلى ما قبله، وجوابه المتأخر بعد المغادرة لا يُرجع شيئاً', async (_name, screen) => {
    vi.mocked(fetchStoreById).mockResolvedValue(null);
    vi.mocked(fetchBranchById).mockResolvedValue(null);
    await open(screen);
    expect(router.pop).toHaveBeenCalledTimes(1);
    await shown.unmount();

    const late = [pending<Store | null>(vi.mocked(fetchStoreById)), pending<Branch | null>(vi.mocked(fetchBranchById))];
    await open(screen);
    await shown.unmount();
    for (const answer of late) await answer(null);
    expect(router.pop).toHaveBeenCalledTimes(1);
  });
});

describe('حذف المتجر', () => {
  const startDelete = async () => {
    const answer = pending(vi.mocked(deleteStore));
    await open(<StoreView store={store} branches={[]} products={[]} productCount={0} creatorName="" onChanged={() => {}} />);
    await press('حذف');
    await write('أدخل «النور» للتأكيد', 'النور');
    await shown.page.all((n) => n.nodeName === 'BUTTON' && n.textContent === 'حذف')[1].fire('onClick');
    return answer;
  };

  it('النافذة لا تُغلق والحذف جارٍ، ثم يعود مرة واحدة', async () => {
    const answer = await startDelete();
    await shown.press('Escape');
    await press('إغلاق');
    expect(shown.page.textContent).toContain('أدخل «النور» للتأكيد');
    await answer(undefined);
    expect(router.pop).toHaveBeenCalledTimes(1);
  });

  it('من غادر الصفحة أثناءه لا يُنقل من شاشته', async () => {
    const answer = await startDelete();
    await shown.unmount();
    await answer(undefined);
    expect(toastSuccess).toHaveBeenCalledWith('تم حذف المتجر بنجاح');
    expect(router.pop).not.toHaveBeenCalled();
  });
});

it('قائمة الفروع: الرمز والهاتف معزولا الاتجاه، فلا ينقلب «12-34» ولا تنتقل «+» إلى آخره', async () => {
  vi.mocked(fetchBranchesByStore).mockResolvedValue([{ ...branch, branchCode: '12-34', phone: '+963944123456' }]);
  await open(<BranchesPage storeId="s1" />);
  await vi.waitFor(() => expect(shown.page.textContent).toContain('+963944123456'));
  const isolated = shown.page.all((n) => n.nodeName === 'BDI').map((n) => [n.textContent, n.attributes.get('dir')]);
  expect(isolated).toEqual([['12-34', 'ltr'], ['+963944123456', 'ltr']]);
});

it('تاجر بلا متجر وفشل عدّ متاجره: إعادة المحاولة، لا قائمة فارغة بلا زر إضافة', async () => {
  const merchant: Profile = { ...manager, role: 'merchant' };
  vi.mocked(fetchStores).mockResolvedValue({ items: [], hasMore: false });
  vi.mocked(countAllStores).mockRejectedValueOnce('انقطع').mockRejectedValueOnce('انقطع').mockResolvedValue(0);
  await open(<StoresList />, merchant);
  expect(shown.page.textContent).not.toContain('لا توجد متاجر حتى الآن');
  await press('إعادة المحاولة');
  expect(shown.page.textContent).toContain('لا توجد متاجر حتى الآن');
  expect(shown.page.all((n) => n.nodeName === 'BUTTON' && n.textContent === 'إضافة متجر').length).toBeGreaterThan(0);
});

it('بطاقة متجر بلا صور تعرض شعاره كاملاً، والصورة تتقدّم عليه', async () => {
  const logo = 'https://img.test/logo.png';
  const cover = 'https://img.test/cover.jpg';
  const bare = { ...store, signageImageUrl: undefined, logoImageUrl: logo };
  vi.mocked(fetchStores).mockResolvedValue({
    items: [
      { ...bare, id: 'logo-only', coverImageUrls: [] },
      { ...bare, id: 'with-cover', coverImageUrls: [cover] },
    ],
    hasMore: false,
  });
  vi.mocked(countAllStores).mockResolvedValue(2);
  await open(<StoresList />);
  await vi.waitFor(() => expect(shown.page.all((n) => n.nodeName === 'IMG')).toHaveLength(2));
  const images = shown.page.all((n) => n.nodeName === 'IMG').map((n) => [
    n.attributes.get('src'),
    (n.attributes.get('class') ?? '').includes('object-contain'),
  ]);
  expect(images).toEqual([[logo, true], [cover, false]]);
});

it('قائمة المتاجر تعدّ بنص البحث نفسه الذي تعرض به', async () => {
  vi.mocked(fetchStores).mockResolvedValue({ items: [], hasMore: false });
  vi.mocked(countAllStores).mockResolvedValue(0);
  await open(<StoresList />);
  const search = shown.page.all((n) => n.attributes.get('placeholder') === 'بحث عن متجر بالاسم...')[0];
  await search.fire('onChange', { target: { value: ' جبنة ' } });
  await vi.waitFor(() => expect(countAllStores).toHaveBeenLastCalledWith({ search: 'جبنة', createdBy: undefined }));
  expect(fetchStores).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'جبنة', page: 0 }));
});
