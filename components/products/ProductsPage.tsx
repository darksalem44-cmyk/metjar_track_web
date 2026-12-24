'use client';

import { useState } from 'react';
import { ChevronDown, Package, Plus } from 'lucide-react';
import { LoadError } from '@/components/accounts/AccountParts';
import { useDebounced } from '@/components/accounts/useDebounced';
import { useLoad } from '@/components/accounts/useLoad';
import { useIsMounted } from '@/components/forms/useIsMounted';
import { useKeptState } from '@/components/keptState';
import { useProfile } from '@/components/ProfileContext';
import { useRouter, type View } from '@/components/RouterContext';
import { PickerField } from '@/components/trendsy/FieldParts';
import { Button, CenteredSpinner, Chip, EmptyState, PageHeader, PaginationFooter } from '@/components/ui/controls';
import { SearchField, SelectField } from '@/components/ui/fields';
import StorePickerDialog, { type PickedStore } from '@/components/ui/StorePickerDialog';
import { usePagedList } from '@/components/ui/usePagedList';
import { PAGE_SIZE } from '@/lib/data/base';
import { fetchBranchById } from '@/lib/data/branches';
import { countAllProducts, fetchAllProducts, type ProductFilter } from '@/lib/data/products';
import { fetchStoreById, fetchStoreNames } from '@/lib/data/stores';
import { formatNumber } from '@/lib/format';
import { toastError } from '@/lib/toast';
import { readinessFilterOptions, type ReadinessFilter } from '@/lib/trendsy/missing';
import type { Product } from '@/lib/types';
import { useTrendsyReference } from '@/lib/useTrendsyReference';
import { cn } from '@/lib/utils';
import { ProductCard } from './ProductCard';

type Scope = Extract<View, { name: 'products' }>['scope'];

/** نتيجة واحدة يتشاركها كل من يطلبها. الفشل لا يُحفظ، فالطلب التالي يعيد المحاولة. */
function shareResult<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | null = null;
  return () =>
    (pending ??= load().catch((e) => {
      pending = null;
      throw e;
    }));
}

/** اسم المتجر أو الفرع لعنوان الشاشة. */
async function fetchPlaceName(scope: Scope): Promise<string> {
  if (scope.type === 'all') return '';
  const place = await (scope.type === 'store' ? fetchStoreById(scope.storeId) : fetchBranchById(scope.branchId));
  return place?.name ?? '';
}

export default function ProductsPage({ scope, status }: { scope: Scope; status?: ReadinessFilter }) {
  const router = useRouter();
  const profile = useProfile();
  const { labels } = useTrendsyReference();
  const isMerchant = profile.role === 'merchant';
  const allStores = scope.type === 'all';

  const [search, setSearch] = useKeptState('search', '');
  const query = useDebounced(search.trim());
  const [store, setStore] = useKeptState<PickedStore | null>('store', null);
  const [picker, setPicker] = useState<'filter' | 'add' | null>(null);
  const [opening, setOpening] = useState(false);
  const isOpen = useIsMounted();
  /** متاجر التاجر: نطاق قائمته، ومنها يختار عند الإضافة. */
  const [ownStores] = useState(() => shareResult(() => fetchStoreNames({ createdBy: profile.id })));

  const filter = async (): Promise<ProductFilter> => ({
    search: query,
    readiness: status,
    storeId: allStores ? store?.id : scope.storeId,
    branchId: scope.type === 'branch' ? scope.branchId : undefined,
    storeIds: allStores && isMerchant ? (await ownStores()).map((s) => s.id) : undefined,
  });
  const list = usePagedList<Product>({
    domain: 'products',
    query: JSON.stringify({ scope, query, status, store: store?.id, owner: isMerchant ? profile.id : undefined }),
    pageSize: PAGE_SIZE,
    fetchPage: async (page) => fetchAllProducts({ ...(await filter()), page, pageSize: PAGE_SIZE }),
    fetchCount: async () => countAllProducts(await filter()),
    errorText: 'تعذّر تحميل المنتجات',
  });

  // العنوان تحسين فقط: فشل تحميل الاسم يُبقي «المنتجات» ولا يعطّل القائمة
  const placeName = useLoad<string>(JSON.stringify(scope), async (apply) => apply(await fetchPlaceName(scope)), '').data;
  const title = allStores && isMerchant ? 'منتجاتي' : placeName ? `منتجات ${placeName}` : 'المنتجات';

  const setStatus = (value: string) =>
    router.replace({ name: 'products', scope, ...(value && { status: value as ReadinessFilter }) });

  const openForm = (storeId: string, branchId?: string) =>
    router.push({ name: 'product-form', storeId, ...(branchId && { branchId }) });

  const add = async () => {
    if (scope.type === 'store') return openForm(scope.storeId);
    if (scope.type === 'branch') return openForm(scope.storeId, scope.branchId);
    if (!isMerchant) return setPicker('add');
    setOpening(true);
    try {
      const own = await ownStores();
      // جواب متأخر لا ينقل من غادر القائمة إلى شاشة أخرى
      if (!isOpen()) return;
      if (own.length === 0) {
        toastError('يجب إنشاء متجرك أولاً قبل إضافة منتجات');
        router.push({ name: 'stores-list' });
      } else if (own.length === 1) openForm(own[0].id);
      else setPicker('add');
    } catch (e) {
      toastError(typeof e === 'string' ? e : 'تعذّر تحميل المتاجر');
    } finally {
      setOpening(false);
    }
  };

  const addButton = (
    <Button onClick={add} loading={opening} icon={<Plus className="w-4 h-4" />}>
      إضافة منتج
    </Button>
  );
  const narrowed = !!query || !!status || !!store;

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title={title}
        subtitle={
          <span className="flex items-center gap-2">
            <span className="truncate">إدارة المنتجات المعروضة للبيع</span>
            {list.total !== null && <Chip tone="primary" label={`العدد الكلي: ${formatNumber(list.total)}`} className="shrink-0" />}
          </span>
        }
        onBack={allStores ? undefined : () => router.pop()}
        trailing={addButton}
      />

      <div className="mb-5 grid grid-cols-2 items-end gap-3 lg:grid-cols-4">
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="بحث عن منتج بالاسم..."
          className={cn('col-span-2', !allStores && 'lg:col-span-3')}
        />
        {allStores && (
          <PickerField
            label="المتجر"
            text={store?.name ?? ''}
            placeholder="كل المتاجر"
            onOpen={() => setPicker('filter')}
            onClear={() => setStore(null)}
          />
        )}
        <div className={cn('relative', !allStores && 'col-span-2 lg:col-span-1')}>
          <SelectField label="الحالة" value={status ?? ''} onChange={(e) => setStatus(e.target.value)} className="pe-9">
            {readinessFilterOptions(status).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </SelectField>
          <ChevronDown className="pointer-events-none absolute bottom-3 end-3 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
        </div>
      </div>

      {list.error ? (
        <LoadError message={list.error} onRetry={list.reload} />
      ) : list.loading || (list.refreshing && list.items.length === 0) ? (
        <CenteredSpinner label="جارٍ تحميل المنتجات..." />
      ) : list.items.length === 0 ? (
        list.page > 0 ? (
          <EmptyState
            icon={<Package className="w-6 h-6" />}
            title="لا منتجات في هذه الصفحة"
            action={<Button onClick={() => list.goToPage(0)}>العودة إلى الصفحة الأولى</Button>}
          />
        ) : (
          <EmptyState
            icon={<Package className="w-6 h-6" />}
            title={narrowed ? 'لا توجد نتائج مطابقة' : 'لا توجد منتجات'}
            subtitle={narrowed ? 'جرّب تعديل البحث أو الفلتر' : 'أضف منتجاً جديداً'}
            action={!narrowed && addButton}
          />
        )
      ) : (
        <>
          <div
            aria-busy={list.refreshing}
            className={cn(
              'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 transition-opacity',
              list.refreshing && 'opacity-60',
            )}
          >
            {list.items.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                labels={labels}
                showStore={allStores}
                onOpen={() => router.push({ name: 'product-details', productId: product.id })}
              />
            ))}
          </div>
          <PaginationFooter
            page={list.page}
            hasMore={list.hasMore}
            total={list.pageCount ?? undefined}
            onPage={list.goToPage}
            onPrev={() => list.goToPage(list.page - 1)}
            onNext={() => list.goToPage(list.page + 1)}
            loading={list.refreshing}
          />
        </>
      )}

      {picker && (
        <StorePickerDialog
          note={picker === 'add' ? 'اختر المتجر الذي تريد إضافة المنتج إليه' : undefined}
          createdBy={isMerchant ? profile.id : undefined}
          selectedId={picker === 'filter' ? store?.id : undefined}
          allLabel={picker === 'filter' ? 'كل المتاجر' : undefined}
          onPick={(picked) => (picker === 'filter' ? setStore(picked) : picked && openForm(picked.id))}
          onClose={() => setPicker(null)}
        />
      )}
    </div>
  );
}
