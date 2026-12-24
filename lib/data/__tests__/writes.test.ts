import { beforeEach, describe, expect, it, vi } from 'vitest';

/** باني استعلام وهمي يسجّل كل استدعاء ويعيد النتيجة التالية عند انتظاره. */
const calls: [string, unknown[]][] = [];
let results: { data?: unknown; error?: unknown; count?: number | null }[] = [];

function recorder(): unknown {
  return new Proxy(() => {}, {
    get(_, name: string) {
      if (name === 'then') {
        const result = { data: null, error: null, ...results.shift() };
        return (resolve: (value: unknown) => void) => resolve(result);
      }
      return (...args: unknown[]) => {
        calls.push([name, args]);
        return recorder();
      };
    },
  });
}

vi.mock('@/lib/supabase', () => ({ supabase: recorder() }));

const argsOf = (name: string) => calls.filter(([n]) => n === name).map(([, args]) => args);
const reference = [
  { data: [{ id: 'c1', slug: 's', root_id: 'c1', name_ar: 'أ', path_ar: 'أ', depth: 0, sort: 1, is_leaf: true, is_active: true, fields: [] }] },
  { data: [{ code: 'colour', label_ar: 'اللون', type: 'select', unit: null, options: [{ code: 'red', label: 'أحمر', color: null }] }] },
  { data: [{ code: 'g', dimension: 'mass', symbol: 'غ', name_ar: 'غرام', sort: 1 }] },
  { data: [{ id: 'm', code: 'M', slug: 'm', name_ar: 'سوق', kind: 'souk', governorate: null, sort: 1, is_active: true }] },
];

beforeEach(() => {
  calls.length = 0;
  results = [];
  vi.resetModules();
});

describe('المتاجر والفروع', () => {
  const store = {
    name: 'متجر', phone: '٠٩٤٤ ١٢٣ ٤٥٦', openAt: '', coverImageUrls: [], customFields: { ' رقم ': ' 0912 ', '': 'x', عدد: 5 },
    userLatitude: 33.5, userLongitude: 36.2,
  };

  it('التعديل لا يلمس موقع الموظف ولا الحقول التي لم تُرسل', async () => {
    const { updateStore } = await import('../stores');
    results = [{ data: { id: '1' } }];
    await updateStore('1', store);
    const [row] = argsOf('update')[0] as [Record<string, unknown>];
    expect(row).not.toHaveProperty('user_latitude');
    expect(row).not.toHaveProperty('user_longitude');
    expect(row).not.toHaveProperty('contact_name');
    expect(row).not.toHaveProperty('trendsy_category_ids');
    expect(row).toMatchObject({ phone: '0944123456', open_at: null, custom_fields: { رقم: '0912', عدد: '5' } });
    expect(String(argsOf('select')[0][0])).not.toContain('trendsy_missing');
  });

  it('الإنشاء يحفظ الموقع، وnull يفرّغ حقل ترندسي', async () => {
    const { createStore } = await import('../stores');
    results = [{ data: { id: '1' } }];
    await createStore({ ...store, contactName: null, trendsyMarketId: 'm', closedDays: ['fri'] }, 'u');
    expect(argsOf('insert')[0][0]).toMatchObject({
      user_latitude: 33.5, user_longitude: 36.2, contact_name: null, trendsy_market_id: 'm', closed_days: ['fri'], created_by: 'u',
    });
  });

  it('تعديل الفرع لا يلمس موقع الموظف', async () => {
    const { updateBranch } = await import('../branches');
    results = [{ data: { id: '1' } }];
    await updateBranch('1', { ...store, storeId: 's', isActive: true });
    expect(argsOf('update')[0][0]).not.toHaveProperty('user_latitude');
  });

  it('فشل القراءة يُرمى، والغياب null', async () => {
    const { fetchStoreById } = await import('../stores');
    const { fetchBranchById } = await import('../branches');
    const { fetchProductById } = await import('../products');
    results = [{ error: { message: 'Failed to fetch' } }, { error: { message: 'Failed to fetch' } }, { error: { message: 'Failed to fetch' } }];
    await expect(fetchStoreById('1')).rejects.toBe('تعذّر الاتصال بالخادم');
    await expect(fetchBranchById('1')).rejects.toBe('تعذّر الاتصال بالخادم');
    await expect(fetchProductById('1')).rejects.toBe('تعذّر الاتصال بالخادم');
    expect(await fetchStoreById('1')).toBeNull();
  });

  it('العدّ الفاشل يُرمى بدل صفر', async () => {
    const { countAllStores } = await import('../stores');
    results = [{ error: { message: 'Failed to fetch' } }];
    await expect(countAllStores()).rejects.toBe('تعذّر الاتصال بالخادم');
  });
});

describe('المنتجات', () => {
  const input = { storeId: 's', name: 'منتج', currency: 'SYP' as const, imageUrls: [], isBestSeller: false };

  it('الحفظ يكتب الأصناف ويشتق الأعمدة القديمة بأسماء الخيارات العربية', async () => {
    const { createProduct } = await import('../products');
    const { newOption } = await import('../../trendsy/options');
    results = [...reference, { data: { id: 'p' } }];
    await createProduct(
      {
        ...input,
        attributes: [{ code: 'x', text: '' }],
        options: [
          { ...newOption(), price: 9, values: [{ code: 'colour', optionCodes: ['red'] }], unit: 'g', unitValue: 5 },
          { ...newOption(), price: 7, name: 'ب' },
        ],
      },
      'u',
    );
    const [row] = argsOf('insert')[0] as [Record<string, unknown>];
    expect(row).toMatchObject({ price: 7, unit: 'g', unit_value: 5, variants: ['أحمر', 'ب'], price_options: [], attributes: [], created_by: 'u' });
    expect(row.options).toHaveLength(2);
    expect(row).not.toHaveProperty('name_en');
  });

  it('المدخلات القديمة تتحول إلى أصناف، وغياب المراجع لا يوقف الحفظ', async () => {
    const { updateProduct } = await import('../products');
    results = [{ error: {} }, { error: {} }, { error: {} }, { error: {} }, { data: { id: 'p' } }];
    await updateProduct('p', { ...input, price: 5, unit: 'g', unitValue: 1, variants: [' أ ', '', 'أ'], priceOptions: [{ unit: 'g', unitValue: 2, price: 0 }] });
    const [row] = argsOf('update')[0] as [Record<string, unknown>];
    expect(row).toMatchObject({ price: 0, unit: 'g', unit_value: 1, variants: ['أ', '2 غ'] });
    expect(row.options).toMatchObject([{ name: 'أ', price: 5 }, { name: null, price: null, unit_value: 2 }]);
    expect(row).not.toHaveProperty('attributes');
  });

  it('تاجر بلا متاجر: لا منتجات بلا أي طلب', async () => {
    const { fetchAllProducts, countAllProducts } = await import('../products');
    expect(await fetchAllProducts({ page: 0, pageSize: 20, storeIds: [] })).toEqual({ items: [], hasMore: false });
    expect(await countAllProducts({ storeIds: [] })).toBe(0);
    expect(calls).toHaveLength(0);
  });

  it('فلتر الحالة يعمل على العمود المحسوب', async () => {
    const { fetchAllProducts } = await import('../products');
    const page = { page: 0, pageSize: 20 };
    await fetchAllProducts({ ...page, readiness: 'ready' });
    await fetchAllProducts({ ...page, readiness: 'incomplete' });
    await fetchAllProducts({ ...page, readiness: 'images' });
    await fetchAllProducts({ ...page, unpricedOnly: true });
    expect(argsOf('eq')).toEqual([['trendsy_missing', '{}']]);
    expect(argsOf('neq')).toEqual([['trendsy_missing', '{}']]);
    expect(argsOf('contains')).toEqual([['trendsy_missing', ['images']], ['trendsy_missing', ['price']]]);
  });
});

describe('المراجع والجاهزية', () => {
  it('تُحمَّل مرة واحدة لكل الشاشات، وجدول فارغ خطأ لا نسخة صالحة', async () => {
    const { loadTrendsyReference, getTrendsyReferenceState } = await import('../trendsyReference');
    results = [{ data: [] }, ...reference.slice(1)];
    await expect(loadTrendsyReference()).rejects.toBe('تعذّر تحميل تصنيفات ترندسي');
    expect(getTrendsyReferenceState().error).toBe('تعذّر تحميل تصنيفات ترندسي');

    results = [...reference];
    const [a, b] = await Promise.all([loadTrendsyReference(), loadTrendsyReference()]);
    expect(a).toBe(b);
    expect(getTrendsyReferenceState()).toEqual({ reference: a, error: null });
    expect(results).toHaveLength(0);

    results = [{ error: {} }, { error: {} }, { error: {} }, { error: {} }];
    expect(await loadTrendsyReference({ fresh: true })).toBe(a);
    results = [...reference];
    expect(await loadTrendsyReference({ fresh: true })).not.toBe(a);
  });

  it('إحصائية المتاجر: الصفر لمتجر بلا منتجات', async () => {
    const { fetchStoreProductStats } = await import('../storeProductStats');
    results = [
      { data: [{ id: 'a', name: 'أ' }, { id: 'b', name: 'ب' }] },
      { data: [{ store_id: 'a', total: 10, ready: 2, missing: { price: 3, images: 1 } }] },
    ];
    expect(await fetchStoreProductStats()).toEqual([
      { storeId: 'a', storeName: 'أ', total: 10, unpriced: 3, priced: 7, ready: 2 },
      { storeId: 'b', storeName: 'ب', total: 0, unpriced: 0, priced: 0, ready: 0 },
    ]);
  });

  it('ربط التصنيف يعيد العدد ويترجم أسباب الرفض', async () => {
    const { assignTrendsyCategory } = await import('../trendsy');
    results = [{ data: 12 }, { error: { code: 'P0001', message: 'EDIT_NOT_ALLOWED: x' } }];
    const input = { storeId: 's', category: '', trendsyCategoryId: 'c', overwrite: false };
    expect(await assignTrendsyCategory(input)).toBe(12);
    await expect(assignTrendsyCategory(input)).rejects.toBe('لا تملك صلاحية تعديل منتجات هذا المتجر');
  });
});
