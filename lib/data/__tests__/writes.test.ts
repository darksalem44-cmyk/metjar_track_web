import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubLocalStorage } from '../../__tests__/helpers/storage';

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
  { data: [{ code: 'g', dimension: 'mass', symbol: 'غ', name_ar: 'غرام', sort: 1, is_active: true }] },
  { data: [{ id: 'm', code: 'M', slug: 'm', name_ar: 'سوق', kind: 'souk', governorate: null, sort: 1, is_active: true }] },
];

beforeEach(() => {
  calls.length = 0;
  results = [];
  vi.resetModules();
});

afterEach(() => vi.unstubAllGlobals());

describe('المتاجر والفروع', () => {
  const store = {
    name: 'متجر', phone: '٠٩٤٤ ١٢٣ ٤٥٦', openAt: '', coverImageUrls: [], customFields: { ' رقم ': ' 0912 ', '': 'x', عدد: 5 },
    userLatitude: 33.5, userLongitude: 36.2,
  };

  it('التعديل لا يلمس موقع الموظف ولا الحقول التي لم تُرسل', async () => {
    const { updateStore } = await import('../stores');
    results = [{ data: { id: '1' } }];
    await updateStore('1', store, {
      id: '1', name: 'اسم قديم', phone: '0933', openAt: '09:00:00', isBranch: false, coverImageUrls: ['a.jpg'], customFields: {},
      createdBy: 'u', createdAt: '', updatedAt: 'read', contactName: 'سامر', trendsyCategoryIds: ['c1'], closedDays: [],
    });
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
    await updateBranch('1', { ...store, storeId: 's', isActive: true }, {
      id: '1', storeId: 's', name: 'اسم قديم', openAt: '', isActive: true, coverImageUrls: [], customFields: {},
      createdBy: 'u', createdAt: '', updatedAt: 'read',
    });
    expect(argsOf('update')[0][0]).toMatchObject({ name: 'متجر', phone: '0944123456' });
    expect(argsOf('update')[0][0]).not.toHaveProperty('user_latitude');
  });

  it('صف عدّله زميل بين القراءة والكتابة لا يُكتب فوقه، ومن لا يملك التعديل يصله سببه', async () => {
    const { CHANGED_MEANWHILE } = await import('../base');
    const { updateBranch } = await import('../branches');
    const read = {
      id: 'b1', storeId: 's', name: 'المزة', openAt: '', isActive: true, coverImageUrls: ['a.jpg'], customFields: {},
      createdBy: 'u', createdAt: '', updatedAt: '2026-12-01T10:00:00.123456+00:00',
    };
    const save = () => updateBranch('b1', { ...read, coverImageUrls: ['a.jpg', 'mine.jpg'] }, read);
    results = [{ data: null }, { data: { updated_at: '2026-12-01T10:00:01+00:00' } }];
    await expect(save()).rejects.toBe(CHANGED_MEANWHILE);
    expect(argsOf('eq').slice(0, 2)).toEqual([['id', 'b1'], ['updated_at', read.updatedAt]]);

    results = [{ data: null }, { data: { updated_at: read.updatedAt } }];
    await expect(save()).rejects.toBe('العنصر غير موجود، أو ليس لديك صلاحية عليه');
    results = [{ data: null }, { data: null }];
    await expect(save()).rejects.toBe('العنصر غير موجود، أو ليس لديك صلاحية عليه');
    results = [{ data: null }, { error: { message: 'Failed to fetch' } }];
    await expect(save()).rejects.toBe('تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى');
  });

  it('فشل القراءة يُرمى، والغياب null', async () => {
    const { fetchStoreById } = await import('../stores');
    const { fetchBranchById } = await import('../branches');
    const { fetchProductById } = await import('../products');
    results = [{ error: { message: 'Failed to fetch' } }, { error: { message: 'Failed to fetch' } }, { error: { message: 'Failed to fetch' } }];
    await expect(fetchStoreById('1')).rejects.toBe('تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى');
    await expect(fetchBranchById('1')).rejects.toBe('تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى');
    await expect(fetchProductById('1')).rejects.toBe('تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى');
    expect(await fetchStoreById('1')).toBeNull();
  });

  it('العدّ الفاشل يُرمى بدل صفر', async () => {
    const { countAllStores } = await import('../stores');
    results = [{ error: { message: 'Failed to fetch' } }];
    await expect(countAllStores()).rejects.toBe('تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى');
  });
});

describe('المنتجات', () => {
  const input = { storeId: 's', name: 'منتج', currency: 'SYP' as const, imageUrls: [], isBestSeller: false, options: [] };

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
      'p',
    );
    const [row] = argsOf('insert')[0] as [Record<string, unknown>];
    expect(row).toMatchObject({ price: 7, unit: 'g', unit_value: 5, variants: ['أحمر', 'ب'], price_options: [], attributes: [], created_by: 'u', id: 'p' });
    expect(row.options).toHaveLength(2);
    expect(row).not.toHaveProperty('name_en');
  });

  const noReference = [{ error: {} }, { error: {} }, { error: {} }, { error: {} }];
  const colour = (n: number, code: string) => ({
    key: `5b1c2d3e-0000-4000-8000-00000000000${n}`, name: null, values: [{ code: 'colour', option_codes: [code] }], price: 100, compare_at: null,
    stock_qty: null, track_quantity: true, sku: null, unit: null, unit_value: null,
  });
  /** منتج بصنفين بلا اسمين، وعناوينهما المشتقة كما كُتبت في حفظ سابق. */
  const saved = {
    id: 'p', store_id: 's', branch_id: 'b1', name: 'منتج', currency: 'SYP', price: 100, variants: ['اسم قديم', 'أزرق'], images_url: [], is_best_seller: false,
    options: [colour(1, 'red'), colour(2, 'blue')],
  };
  /** يعدّل المنتج المحفوظ ويعيد الأعمدة المُرسلة، أو null إن لم يُرسل شيء. */
  const update = async (over: object, answers: typeof results = reference, stored: object = saved) => {
    const { mapProduct, updateProduct } = await import('../products');
    const { effectiveOptions } = await import('../../trendsy/options');
    const current = mapProduct(stored);
    calls.length = 0;
    results = [...answers, { data: stored }];
    const result = await updateProduct('p', { ...current, options: effectiveOptions(current), ...over }, current);
    const [sent] = argsOf('update') as [Record<string, unknown>][];
    if (!sent) expect(result).toBe(current);
    return sent?.[0] ?? null;
  };

  it('التعديل يرسل ما تغيّر وحده، وبلا تغيير لا يُرسل شيء', async () => {
    expect(await update({}, [])).toBeNull();
    expect(Object.keys((await update({ isBestSeller: true, branchId: undefined }, []))!)).toEqual(['branch_id', 'is_best_seller', 'updated_at']);
    expect(await update({ nameEn: 'Shirt', trendsyCategoryId: null }, [])).toEqual({ name_en: 'Shirt', updated_at: expect.any(String) });
  });

  // عمود قديم يتغيّر وoptions كما هي كتابةُ نسخة قديمة: القاعدة تضيف صنفاً لكل اسم لا تعرفه
  it.each([['مع المراجع', reference], ['بلا المراجع', noReference]])(
    'أصناف لم تتغيّر لا تُرسل ولا أسماؤها المشتقة، ولو تغيّر اسم الخيار في ترندسي: %s',
    async (_name, answers) => {
      const { loadTrendsyReference } = await import('../trendsyReference');
      results = [...answers];
      await loadTrendsyReference().catch(() => {});
      expect(Object.keys((await update({ description: 'قطن' }, []))!)).toEqual(['description', 'updated_at']);
    },
  );

  // مُشغّل القاعدة (20261224150000_product_options_in_step.sql) يعدّ أي عمود بيع بلا options كتابةَ نسخة قديمة
  it('أي عمود بيع يُرسل ومعه options دائماً', async () => {
    const { parseOptions } = await import('../../trendsy/options');
    const { loadTrendsyReference } = await import('../trendsyReference');
    results = [...noReference];
    await loadTrendsyReference().catch(() => {});
    const selling = ['price', 'currency', 'unit', 'unit_value', 'variants', 'price_options'];
    const [red, blue] = parseOptions(saved.options);
    const edits = [
      { currency: 'USD' },
      { options: [{ ...red, price: 90 }, blue] },
      { options: [{ ...red, unit: 'g', unitValue: 5 }, blue] },
      { options: [{ ...red, name: 'اسم' }, blue] },
      { options: [red] },
      { currency: 'TRY', options: [blue, red] },
      { name: 'اسم آخر', category: 'قمصان' },
    ];
    const legacy = { ...saved, options: [], variants: ['أحمر', 'أزرق'], price_options: [{ unit: 'g', unit_value: 5, price: 7 }] };
    for (const [stored, changes] of [[saved, edits], [legacy, [{ currency: 'USD' }, { name: 'اسم آخر' }]]] as const) {
      for (const change of changes) {
        const sent = (await update(change, [], stored))!;
        expect('options' in sent, JSON.stringify(change)).toBe(selling.some((column) => column in sent));
        expect('options' in sent, JSON.stringify(change)).toBe('currency' in change || 'options' in change);
      }
    }
    // العملة وحدها: الأصناف كما هي محفوظة
    expect(await update({ currency: 'USD' }, [])).toMatchObject({ currency: 'USD', options: saved.options });
  });

  it('رقم كُتب «50.» يُحفظ هو واسم صنفه بلا النقطة', async () => {
    const { parseOptions } = await import('../../trendsy/options');
    const [red, blue] = parseOptions(saved.options);
    const typed = { ...red, values: [{ code: 'volume', number: '50.' }] };
    expect(await update({ options: [typed, blue] })).toMatchObject({
      variants: ['50', 'blue'],
      options: [{ values: [{ code: 'volume', number: '50' }] }, {}],
    });
  });

  it('أصناف تغيّرت بلا مراجع: تُحفظ، والرموز لا تُكتب مكان الأسماء', async () => {
    const { parseOptions } = await import('../../trendsy/options');
    const options = parseOptions([colour(1, 'red'), { ...colour(2, 'blue'), price: 90 }]);
    const sent = await update({ options }, noReference);
    expect(sent).toMatchObject({ price: 90, price_options: [], options: [{ price: 100 }, { price: 90 }] });
    expect(sent).not.toHaveProperty('variants');
    // ما لا يحتاج المراجع يُكتب
    expect(await update({ options: options.map((o, i) => ({ ...o, name: `ص${i}` })) }, [])).toMatchObject({ variants: ['ص0', 'ص1'] });
    expect(await update({ options: [options[0]] }, [])).toMatchObject({ variants: [] });
  });

  it('مسافة زائدة في قيمة تُحفظ بلاها ليست تغييراً في الأصناف', async () => {
    const { parseOptions, sameOptions } = await import('../../trendsy/options');
    const [option] = parseOptions([colour(1, 'red')]);
    const typed = (text: string) => [{ ...option, name: text, values: [{ code: 'x', text }] }];
    expect(sameOptions(typed('أ'), typed(' أ '))).toBe(true);
    expect(sameOptions(typed('أ'), typed('ب'))).toBe(false);
  });

  it('الحذف: السبب إن لم يُحذف شيء', async () => {
    const { deleteProduct } = await import('../products');
    results = [{ data: [{ id: 'p' }] }];
    await deleteProduct('p');
    results = [{ data: [] }, { data: saved }];
    await expect(deleteProduct('p')).rejects.toBe('لا تملك صلاحية حذف هذا المنتج');
    results = [{ data: [] }, { data: null }];
    await expect(deleteProduct('p')).rejects.toBe('المنتج غير موجود');
    results = [{ error: { message: 'Failed to fetch' } }];
    await expect(deleteProduct('p')).rejects.toBe('تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى');
  });

  it('كل كتابة على المنتجات تُسقط نسخ المنتجات ونسخ صفحة المتجر المحفوظة', async () => {
    const { cacheGet, cacheKey, cacheSet } = await import('../../cache');
    const { createProduct, deleteProduct } = await import('../products');
    const { assignTrendsyCategory } = await import('../trendsy');
    const writes = {
      إضافة: async () => {
        results = [...reference, { data: { id: 'p' } }];
        await createProduct(input, 'u', 'p');
      },
      تعديل: () => update({ name: 'اسم آخر' }, []),
      حذف: async () => {
        results = [{ data: [{ id: 'p' }] }];
        await deleteProduct('p');
      },
      ربط: async () => {
        results = [{ data: 1 }];
        await assignTrendsyCategory({ storeId: 's', category: '', trendsyCategoryId: 'c', overwrite: false });
      },
    };
    for (const [name, write] of Object.entries(writes)) {
      stubLocalStorage();
      for (const domain of ['products', 'stores']) cacheSet(cacheKey(domain, 'x'), 'قديم');
      await write();
      expect([cacheGet(cacheKey('products', 'x')), cacheGet(cacheKey('stores', 'x'))], name).toEqual([null, null]);
    }
  });

  it('القائمة تحمل اسم المتجر', async () => {
    const { fetchAllProducts } = await import('../products');
    results = [{ data: [{ id: 'p', stores: { id: 's', name: 'متجر النور' } }] }];
    const { items } = await fetchAllProducts({ page: 0, pageSize: 20 });
    expect(items[0].storeName).toBe('متجر النور');
    expect(String(argsOf('select')[0][0])).toContain('stores!inner(id, name)');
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
    await fetchAllProducts({ ...page, readiness: 'unexportable' });
    await fetchAllProducts({ ...page, readiness: 'images' });
    await fetchAllProducts({ ...page, readiness: 'price' });
    expect(argsOf('eq')).toEqual([['trendsy_missing', '{}']]);
    expect(argsOf('neq')).toEqual([['trendsy_missing', '{}']]);
    expect(argsOf('not')).toEqual([['trendsy_missing', 'cd', '{currency}']]);
    expect(argsOf('contains')).toEqual([['trendsy_missing', ['images']], ['trendsy_missing', ['price']]]);
  });
});

describe('إعادة الإنشاء بعد ردّ ضائع', () => {
  const branch = { storeId: 's', name: 'المزة', openAt: '', coverImageUrls: [], customFields: {}, isActive: true };
  const lost = { error: { message: 'Failed to fetch' } };
  const exists = { error: { code: '23505', message: 'duplicate key value violates unique constraint "branches_pkey"' } };

  it('المعرّف موجود: الصف المحفوظ هو النتيجة، ولا إدراج ثانٍ بمعرّف آخر', async () => {
    const { createBranch } = await import('../branches');
    results = [lost, exists, { data: { id: 'b1', name: 'المزة', actual_distance: 12 } }];
    await expect(createBranch(branch, 'u', 'b1')).rejects.toBe('تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى');
    expect(await createBranch(branch, 'u', 'b1')).toMatchObject({ id: 'b1', name: 'المزة', actualDistance: 12 });
    expect(argsOf('insert').map(([row]) => (row as { id: string }).id)).toEqual(['b1', 'b1']);
    expect(argsOf('eq')).toEqual([['id', 'b1']]);
    expect(argsOf('update')).toHaveLength(0);
  });

  it('ما تغيّر في النموذج بين المحاولتين يُحفظ تعديلاً على الصف الموجود', async () => {
    const { createBranch } = await import('../branches');
    results = [lost, exists, { data: { id: 'b1', name: 'المزة' } }, { data: { id: 'b1', name: 'المزة 2' } }];
    await expect(createBranch(branch, 'u', 'b1')).rejects.toBeDefined();
    expect(await createBranch({ ...branch, name: 'المزة 2' }, 'u', 'b1')).toMatchObject({ name: 'المزة 2' });
    expect(argsOf('update')[0][0]).toMatchObject({ name: 'المزة 2' });
  });

  it('قيمة مكررة في عمود آخر تبقى خطأً', async () => {
    const { createBranch } = await import('../branches');
    results = [exists, { data: null }];
    await expect(createBranch(branch, 'u', 'b1')).rejects.toBe('العنصر موجود مسبقاً');
  });

  it('المنتج كذلك', async () => {
    const { createProduct } = await import('../products');
    const input = { storeId: 's', name: 'منتج', currency: 'SYP' as const, imageUrls: [], isBestSeller: false, options: [] };
    results = [...reference, lost, exists, { data: { id: 'p1', name: 'منتج' } }];
    await expect(createProduct(input, 'u', 'p1')).rejects.toBe('تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى');
    expect(await createProduct(input, 'u', 'p1')).toMatchObject({ id: 'p1', name: 'منتج' });
    expect(argsOf('update')).toHaveLength(0);
  });

  it('مراجع وصلت بين المحاولتين لا تكتب أسماء الأصناف وحدها فوق منتج أُنشئ بلاها', async () => {
    const { createProduct } = await import('../products');
    const { newOption } = await import('../../trendsy/options');
    const { loadTrendsyReference } = await import('../trendsyReference');
    const input = {
      storeId: 's', name: 'منتج', currency: 'SYP' as const, imageUrls: [], isBestSeller: false,
      options: ['red', 'blue'].map((code) => ({ ...newOption(), price: 5, values: [{ code: 'colour', optionCodes: [code] }] })),
    };
    results = [{ error: {} }, { error: {} }, { error: {} }, { error: {} }, lost];
    await expect(createProduct(input, 'u', 'p1')).rejects.toBeDefined();
    const [first] = argsOf('insert')[0] as [Record<string, unknown>];
    expect(first).not.toHaveProperty('variants');

    results = [...reference];
    await loadTrendsyReference();
    results = [exists, { data: { ...first, variants: [] } }];
    expect(await createProduct(input, 'u', 'p1')).toMatchObject({ id: 'p1' });
    expect(argsOf('insert')[1][0]).toMatchObject({ variants: ['أحمر', 'blue'] });
    expect(argsOf('update')).toHaveLength(0);
  });

  it('معرّف يُحفظ منتجه الآن أو حُفظ لا يصلح لمسودة أخرى، والفاشل يصلح للإعادة', async () => {
    const { createProduct, isProductCreated } = await import('../products');
    const input = { storeId: 's', name: 'منتج', currency: 'SYP' as const, imageUrls: [], isBestSeller: false, options: [] };
    results = [...reference, lost, { data: { id: 'p1' } }];
    const failed = createProduct(input, 'u', 'p1');
    expect(isProductCreated('p1')).toBe(true);
    await expect(failed).rejects.toBeDefined();
    expect(isProductCreated('p1')).toBe(false);
    await createProduct(input, 'u', 'p1');
    expect(isProductCreated('p1')).toBe(true);
    expect(isProductCreated('p2')).toBe(false);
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

  it('منتجات التصدير تحمل تصنيفاتها الإضافية', async () => {
    const { fetchExportProducts } = await import('../trendsy');
    results = [{ data: [{ id: 'p', name: 'قميص', extra_category_ids: ['d'] }] }];
    expect((await fetchExportProducts('s'))[0].extraCategoryIds).toEqual(['d']);
    expect(String(argsOf('select')[0][0])).toContain('extra_category_ids');
  });

  it('ربط التصنيف يعيد العدد ويترجم أسباب الرفض', async () => {
    const { assignTrendsyCategory } = await import('../trendsy');
    results = [{ data: 12 }, { error: { code: 'P0001', message: 'EDIT_NOT_ALLOWED: x' } }];
    const input = { storeId: 's', category: '', trendsyCategoryId: 'c', overwrite: false };
    expect(await assignTrendsyCategory(input)).toBe(12);
    await expect(assignTrendsyCategory(input)).rejects.toBe('لا تملك صلاحية تعديل منتجات هذا المتجر');
  });
});
