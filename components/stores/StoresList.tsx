'use client';

import { ChevronLeft, MapPin, Phone, Plus, Store as StoreIcon } from 'lucide-react';
import { LoadError } from '@/components/accounts/AccountParts';
import { useDebounced } from '@/components/accounts/useDebounced';
import { useLoad } from '@/components/accounts/useLoad';
import { useKeptState } from '@/components/keptState';
import { useProfile } from '@/components/ProfileContext';
import { useRouter } from '@/components/RouterContext';
import { Button, CenteredSpinner, Chip, EmptyState, PageHeader, PaginationFooter } from '@/components/ui/controls';
import { SearchField } from '@/components/ui/fields';
import { ResolvedImage } from '@/components/ui/images';
import { usePagedList } from '@/components/ui/usePagedList';
import { PAGE_SIZE } from '@/lib/data/base';
import { countAllStores, fetchStores } from '@/lib/data/stores';
import { formatNumber } from '@/lib/format';
import { canCreate } from '@/lib/permissions';
import type { Store } from '@/lib/types';
import { cn, formatDistanceText } from '@/lib/utils';

export default function StoresList() {
  const router = useRouter();
  const profile = useProfile();
  const isMerchant = profile.role === 'merchant';
  const createdBy = isMerchant ? profile.id : undefined;
  const [search, setSearch] = useKeptState('search', '');
  const query = useDebounced(search.trim());

  const list = usePagedList<Store>({
    domain: 'stores',
    query: JSON.stringify({ query, createdBy }),
    pageSize: PAGE_SIZE,
    fetchPage: (page) => fetchStores({ page, pageSize: PAGE_SIZE, search: query, createdBy }),
    fetchCount: () => countAllStores({ search: query, createdBy }),
    errorText: 'تعذّر تحميل المتاجر',
  });

  // التاجر يملك متجراً واحداً فقط (كما في الموبايل): لا زر إضافة إلا والعدد معروف وهو صفر
  const owned = useLoad<number>(
    createdBy ?? '',
    async (apply) => apply(createdBy ? await countAllStores({ createdBy }) : 0),
    'تعذّر التحقق من متاجرك',
  );
  const canAdd = isMerchant ? owned.data === 0 : canCreate(profile);
  const addButton = canAdd && (
    <Button onClick={() => router.push({ name: 'store-form' })} icon={<Plus className="h-4 w-4" />}>
      إضافة متجر
    </Button>
  );

  return (
    <div>
      <PageHeader
        title={isMerchant ? 'متجري' : 'المتاجر'}
        subtitle={
          <span className="flex items-center gap-2">
            <span className="truncate">{isMerchant ? 'إدارة متجرك وفروعه' : 'استعراض وإدارة جميع المتاجر'}</span>
            {list.total !== null && (
              <Chip tone="primary" label={`العدد الكلي: ${formatNumber(list.total)}`} className="shrink-0" />
            )}
          </span>
        }
        trailing={addButton}
      />
      <SearchField value={search} onChange={setSearch} placeholder="بحث عن متجر بالاسم..." className="mb-5 max-w-md" />

      {list.error ? (
        <LoadError message={list.error} onRetry={list.reload} />
      ) : list.loading || (list.refreshing && list.items.length === 0) ? (
        <CenteredSpinner label="جارٍ تحميل المتاجر..." />
      ) : list.items.length === 0 ? (
        owned.error ? (
          // تاجر بلا متجر وبلا زر إضافة لا يعرف ماذا يفعل
          <LoadError message={owned.error} onRetry={owned.reload} />
        ) : list.page > 0 ? (
          <EmptyState
            icon={<StoreIcon />}
            title="لا متاجر في هذه الصفحة"
            action={<Button onClick={() => list.goToPage(0)}>العودة إلى الصفحة الأولى</Button>}
          />
        ) : (
          <EmptyState
            icon={<StoreIcon />}
            title={query ? 'لا توجد نتائج مطابقة' : 'لا توجد متاجر حتى الآن'}
            subtitle={query ? 'جرّب كلمات بحث مختلفة' : undefined}
            action={!query && addButton}
          />
        )
      ) : (
        <>
          <div
            aria-busy={list.refreshing}
            className={cn('grid grid-cols-1 gap-4 transition-opacity sm:grid-cols-2 lg:grid-cols-3', list.refreshing && 'opacity-60')}
          >
            {list.items.map((store) => (
              <StoreCard
                key={store.id}
                store={store}
                showDistance={profile.role === 'manager'}
                onOpen={() => router.push({ name: 'store-details', storeId: store.id })}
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
    </div>
  );
}

function StoreCard({ store, showDistance, onOpen }: { store: Store; showDistance: boolean; onOpen: () => void }) {
  const photo = store.coverImageUrls[0] ?? store.signageImageUrl;
  return (
    <button type="button" onClick={onOpen} className="card card-hover group overflow-hidden text-start">
      <div className="h-32 overflow-hidden bg-[var(--surface-variant)]">
        <ResolvedImage
          src={photo ?? store.logoImageUrl}
          alt={store.name}
          className={cn(
            'h-full w-full transition-transform duration-[var(--dur-3)] ease-[var(--ease-out)] group-hover:scale-[1.04]',
            // الشعار يظهر كاملاً على أرضية بيضاء: أغلب الشعارات شفافة وداكنة
            !photo && store.logoImageUrl && 'bg-white object-contain p-3',
          )}
        />
      </div>
      <div className="p-3.5">
        <p className="truncate text-[14px] font-bold text-[var(--text)]">{store.name}</p>
        <div className="mt-1.5 space-y-1 text-[11px] text-[var(--text-secondary)]">
          {store.address && (
            <p className="flex items-center gap-1.5">
              <MapPin className="h-3 w-3 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <span className="truncate">{store.address}</span>
            </p>
          )}
          {store.phone && (
            <p className="flex items-center gap-1.5">
              <Phone className="h-3 w-3 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <span dir="ltr">{store.phone}</span>
            </p>
          )}
          {showDistance && !!store.actualDistance && (
            <p className="font-semibold text-[var(--primary)]">المسافة الفعلية: {formatDistanceText(store.actualDistance)}</p>
          )}
        </div>
        <div className="mt-2.5 flex items-center justify-between border-t border-[var(--border)] pt-2.5 text-[var(--primary)]">
          <span className="text-[11px] font-semibold">استعراض التفاصيل</span>
          <ChevronLeft className="h-3.5 w-3.5 transition-transform duration-[var(--dur-2)] ease-[var(--ease-out)] group-hover:-translate-x-1" aria-hidden="true" />
        </div>
      </div>
    </button>
  );
}
