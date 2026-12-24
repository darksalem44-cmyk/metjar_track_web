import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchProductById, mapProduct, updateProduct } from '@/lib/data/products';
import { deleteImageObjects } from '@/lib/supabase';
import { draftToInput, productToDraft, type ProductDraft } from '@/lib/trendsy/draft';
import { indexReference } from '@/lib/trendsy/reference';
import { saveProductEdit } from '../saveProduct';

vi.mock('@/lib/supabase', () => ({
  supabase: {},
  deleteImageObjects: vi.fn(async () => {}),
  removedImages: (before: (string | undefined)[], now: (string | undefined)[]) => before.filter((p) => p && !now.includes(p)),
}));
vi.mock('@/lib/data/products', async (original) => ({
  ...(await original<typeof import('@/lib/data/products')>()),
  fetchProductById: vi.fn(),
  updateProduct: vi.fn(),
}));

const index = indexReference({
  categories: [
    {
      id: 'shirts', slug: 'shirts', rootId: 'shirts', nameAr: 'قمصان', pathAr: 'قمصان', depth: 0, sort: 1, isLeaf: true, isActive: true,
      fields: [{ code: 'model', level: 'product', required: false }, { code: 'brand', level: 'product', required: false }],
    },
  ],
  attributes: [], units: [], markets: [],
});
const option = { key: '5b1c2d3e-0000-4000-8000-000000000001', name: null, values: [], price: 100 };
const row = {
  id: 'p1', store_id: 's1', name: 'قميص', description: null, currency: 'SYP', price: 100, images_url: ['a.jpg'], is_best_seller: false,
  trendsy_category_id: null, attributes: [], options: [option],
};
const opened = mapProduct(row);

/** يحفظ ما غيّره المستخدم بعد أن أصبح المحفوظ theirs، ويعيد ما أُرسل. */
async function save(mine: Partial<ProductDraft>, theirs: object = {}) {
  const current = mapProduct({ ...row, ...theirs });
  vi.mocked(fetchProductById).mockResolvedValue(current);
  const draft = { ...productToDraft(opened), ...mine };
  await saveProductEdit(draftToInput(draft, { storeId: 's1', category: index.category(draft.trendsyCategoryId) }), opened, index);
  expect(updateProduct).toHaveBeenCalledExactlyOnceWith('p1', expect.anything(), expect.objectContaining({ ...current }));
  return vi.mocked(updateProduct).mock.calls[0][1];
}

beforeEach(() => vi.clearAllMocks());

describe('حفظ تعديل منتج عدّله زميل بعد فتح النموذج', () => {
  it('ما لم يلمسه المستخدم يبقى كما حفظه الزميل، ومنه تصنيف رُبط من «ربط التصنيفات»', async () => {
    const sent = await save(
      { isBestSeller: true },
      { trendsy_category_id: 'shirts', attributes: [{ code: 'model', text: 'X1' }], description: 'قطن', images_url: ['a.jpg', 'b.jpg'], options: [{ ...option, price: 90 }] },
    );
    expect(sent).toMatchObject({
      isBestSeller: true, trendsyCategoryId: 'shirts', attributes: [{ code: 'model', text: 'X1' }], description: 'قطن', imageUrls: ['a.jpg', 'b.jpg'],
    });
    expect(sent.options.map((o) => o.price)).toEqual([90]);
  });

  it('السعر مع عملته، والخصائص مع تصنيفها: لا نصف من كل طرف', async () => {
    const [typed] = productToDraft(opened).options;
    const priced = await save({ options: [{ ...typed, price: '120' }] }, { currency: 'USD', options: [{ ...option, price: 5 }] });
    expect(priced).toMatchObject({ currency: 'SYP', options: [{ price: 120 }] });

    vi.clearAllMocks();
    const filed = await save(
      { trendsyCategoryId: 'shirts', attributes: [{ code: 'model', text: 'مني' }] },
      { trendsy_category_id: 'other', attributes: [{ code: 'brand', text: 'منه' }] },
    );
    expect(filed).toMatchObject({ trendsyCategoryId: 'shirts', attributes: [{ code: 'model', text: 'مني' }] });
  });

  it('صورة حذفها الزميل لا تعود، وصورته الجديدة تبقى، ولا يُحذف من التخزين إلا ما لم يعد مستعملاً', async () => {
    const sent = await save({ imageUrls: ['mine.jpg'] }, { images_url: ['a.jpg', 'theirs.jpg'] });
    expect(sent.imageUrls).toEqual(['mine.jpg', 'theirs.jpg']);
    expect(vi.mocked(deleteImageObjects).mock.calls).toEqual([[['a.jpg']]]);

    vi.clearAllMocks();
    expect((await save({ imageUrls: ['a.jpg', 'mine.jpg'] }, { images_url: [] })).imageUrls).toEqual(['mine.jpg']);
  });
});

describe('الأصناف والخصائص تُدمج واحداً واحداً', () => {
  const key = (n: number) => option.key.replace(/1$/, String(n));
  const [small, medium] = [{ ...option, name: 'صغير' }, { ...option, key: key(2), name: 'وسط', price: 120 }];
  const sized = mapProduct({ ...row, trendsy_category_id: 'shirts', options: [small, medium] });
  /** يحفظ ما غيّره المستخدم في نموذج فُتح على from. */
  async function saveFrom(from: typeof sized, change: (draft: ProductDraft) => Partial<ProductDraft>, theirs: object) {
    vi.mocked(fetchProductById).mockResolvedValue(mapProduct({ ...row, trendsy_category_id: 'shirts', ...theirs }));
    const opened = productToDraft(from);
    const draft = { ...opened, ...change(opened) };
    const input = draftToInput(draft, { storeId: 's1', category: index.category(draft.trendsyCategoryId), previousCategoryId: from.trendsyCategoryId });
    await saveProductEdit(input, from, index);
    return vi.mocked(updateProduct).mock.lastCall![1];
  }
  const priceOf = (name: string, price: string) => (draft: ProductDraft) => ({ options: draft.options.map((o) => (o.name === name ? { ...o, price } : o)) });

  it('سعر صنف عندي لا يحذف صنفاً أضافه زميل، ولا كمية كتبها على غيره', async () => {
    const large = { ...option, key: key(3), name: 'كبير', price: 150, sku: 'BAR-1' };
    const sent = await saveFrom(sized, priceOf('صغير', '95'), { options: [{ ...small, sku: 'S' }, { ...medium, stock_qty: 7 }, large] });
    expect(sent.options.map((o) => [o.name, o.price, o.stockQty, o.sku])).toEqual([['صغير', 95, null, 'S'], ['وسط', 120, 7, null], ['كبير', 150, null, 'BAR-1']]);
  });

  it('صنف حذفه أحدهما لا يعود، وصنف أضفته يبقى، ولا يصبح المنتج بلا أصناف', async () => {
    const added = await saveFrom(sized, (d) => ({ options: [d.options[0], { ...d.options[1], key: key(4), name: 'جديد' }] }), { options: [medium] });
    expect(added.options.map((o) => o.name)).toEqual(['جديد']);
    const emptied = await saveFrom(sized, (d) => ({ options: [d.options[0]] }), { options: [medium] });
    expect(emptied.options.map((o) => o.name)).toEqual(['صغير']);
  });

  it('تغيير التصنيف وحده لا يعيد أسعار الزميل القديمة', async () => {
    const sent = await saveFrom(sized, () => ({ trendsyCategoryId: '' }), { options: [{ ...small, price: 90 }, { ...medium, price: 110 }] });
    expect(sent.options.map((o) => o.price)).toEqual([90, 110]);
    expect(sent.trendsyCategoryId).toBeNull();
  });

  it('خاصيتان ملأهما اثنان في التصنيف نفسه تبقيان', async () => {
    const sent = await saveFrom(sized, () => ({ attributes: [{ code: 'model', text: 'X1 ' }] }), { options: [small, medium], attributes: [{ code: 'brand', text: 'zara' }] });
    expect(sent.attributes).toEqual([{ code: 'brand', text: 'zara' }, { code: 'model', text: 'X1' }]);
  });

  it.each([
    ['منتج قديم مفاتيح أصنافه مولّدة', mapProduct({ ...row, trendsy_category_id: 'shirts', options: [] })],
    ['منتج له أصناف محفوظة', mapProduct({ ...row, trendsy_category_id: 'shirts' })],
  ])('سعر خاطئ وصل وضاع ردّه ثم أُعيد: يُكتب السعر الصحيح (%s)', async (_name, from) => {
    vi.mocked(updateProduct).mockRejectedValueOnce('تعذّر الاتصال بالخادم');
    const price = (value: string) => (draft: ProductDraft) => ({ options: [{ ...draft.options[0], price: value }] });
    await expect(saveFrom(from, price('10'), from.options.length ? {} : { options: [] })).rejects.toBe('تعذّر الاتصال بالخادم');
    const sent = await saveFrom(from, price('100'), { options: [{ ...option, price: 10 }] });
    expect(sent.options.map((o) => o.price)).toEqual([100]);
  });
});

it('بلا تغيير لا يُرسل أي طلب', async () => {
  await saveProductEdit(draftToInput(productToDraft(opened), { storeId: 's1' }), opened, index);
  expect(fetchProductById).not.toHaveBeenCalled();
  expect(updateProduct).not.toHaveBeenCalled();
});

it('منتج حُذف بعد فتح النموذج: رسالته، ولا كتابة', async () => {
  vi.mocked(fetchProductById).mockResolvedValue(null);
  const input = { ...draftToInput(productToDraft(opened), { storeId: 's1' }), name: 'آخر' };
  await expect(saveProductEdit(input, opened, index)).rejects.toBe('المنتج محذوف أو لم يعد متاحاً لك');
  expect(updateProduct).not.toHaveBeenCalled();
});
