'use client';

import { useState } from 'react';
import {
  Building2,
  CalendarOff,
  ChevronLeft,
  FileText,
  FileUp,
  FolderTree,
  Languages,
  Link2,
  MapPinned,
  Navigation,
  Pencil,
  Plus,
  QrCode,
  ShoppingBag,
  Split,
  Trash2,
  UserRound,
} from 'lucide-react';
import { LoadError } from '@/components/accounts/AccountParts';
import { useProfile } from '@/components/ProfileContext';
import QuickAddProduct from '@/components/products/QuickAddProduct';
import { useRouter } from '@/components/RouterContext';
import { entityPosition } from '@/components/forms/entityDraft';
import { LocationCard } from '@/components/forms/LocationSection';
import { useRecord } from '@/components/forms/useRecord';
import { MissingCard } from '@/components/trendsy/Readiness';
import { CopyButton } from '@/components/ui/accountUtils';
import { Button, CenteredSpinner, Chip, EmptyState, PageHeader } from '@/components/ui/controls';
import { ResolvedImage } from '@/components/ui/images';
import { cacheKey, cachedLoad } from '@/lib/cache';
import { fetchBranchesByStore } from '@/lib/data/branches';
import { countProductsByStore, fetchProductsByStore } from '@/lib/data/products';
import { canDeleteStore, canEditStore, deleteStore, fetchStoreById, getCreatorNames } from '@/lib/data/stores';
import { fetchReadiness, type StoreReadiness } from '@/lib/data/trendsy';
import { categoryName, marketName } from '@/lib/trendsy/reference';
import type { Branch, Product, Store } from '@/lib/types';
import { useTrendsyReference } from '@/lib/useTrendsyReference';
import { formatNumber } from '@/lib/format';
import { countText, formatDistanceText, relativeTime } from '@/lib/utils';
import {
  ContactTiles,
  DeleteDialog,
  EntityPhotos,
  InfoTile,
  LinkRow,
  NotesAndFieldsCards,
  PRODUCTS_PREVIEW,
  ProductsSection,
  WalletsCard,
} from './EntityInfo';
import { closedDaysText } from './entityText';

const BRANCHES_PREVIEW = 3;

interface StorePage {
  store: Store;
  branches: Branch[];
  /** أحدث المنتجات فقط. */
  products: Product[];
  productCount: number;
  creatorName: string;
  /** غير موجودة لمتجر بلا منتجات، وnull إن تعذّر حسابها. */
  readiness?: StoreReadiness | null;
}

async function fetchStorePage(storeId: string): Promise<StorePage | null> {
  const store = await fetchStoreById(storeId);
  if (!store) return null;
  const [branches, products, productCount, names, readiness] = await Promise.all([
    fetchBranchesByStore(storeId),
    fetchProductsByStore(storeId, PRODUCTS_PREVIEW),
    countProductsByStore(storeId),
    getCreatorNames([store.createdBy]),
    // فشلها وحدها لا يحجب المتجر
    fetchReadiness(storeId).catch(() => null),
  ]);
  return { store, branches, products, productCount, creatorName: names[store.createdBy] ?? '', readiness: readiness && readiness[0] };
}

export default function StoreDetails({ storeId }: { storeId: string }) {
  const router = useRouter();
  const { data, error, reload } = useRecord<StorePage>(
    storeId,
    (apply) =>
      cachedLoad(
        cacheKey('stores', `page:${storeId}`),
        () => fetchStorePage(storeId),
        apply,
        (page) => page?.readiness !== null,
      ),
    { missingText: 'تعذّر العثور على المتجر', errorText: 'تعذّر تحميل المتجر' },
  );
  if (data) return <StoreView {...data} onChanged={reload} />;
  if (!error) return <CenteredSpinner label="جارٍ تحميل المتجر..." />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="المتجر" onBack={() => router.pop()} />
      <LoadError message={error} onRetry={reload} />
    </div>
  );
}

export function StoreView({
  store,
  branches,
  products,
  productCount,
  creatorName,
  readiness,
  onChanged,
}: StorePage & { onChanged: () => void }) {
  const router = useRouter();
  const profile = useProfile();
  const [showDelete, setShowDelete] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const isManager = profile.role === 'manager';
  const position = entityPosition(store);
  const edit = canEditStore(profile) ? () => router.push({ name: 'store-form', storeId: store.id }) : undefined;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={
          <span className="flex items-center gap-2.5">
            {store.logoImageUrl && (
              <ResolvedImage
                src={store.logoImageUrl}
                alt="شعار المتجر"
                className="h-9 w-9 shrink-0 rounded-[10px] border border-[var(--border)] bg-white object-contain"
              />
            )}
            <span className="truncate">{store.name}</span>
          </span>
        }
        subtitle={`أُنشئ بواسطة ${creatorName || 'مستخدم'} • آخر تحديث ${relativeTime(store.updatedAt)}`}
        onBack={() => router.pop()}
      />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Button
          variant="surface"
          size="sm"
          onClick={() => router.push({ name: 'store-qr', storeId: store.id })}
          icon={<QrCode className="h-4 w-4" />}
        >
          رمز QR
        </Button>
        {edit && (
          <Button variant="secondary" size="sm" onClick={edit} icon={<Pencil className="h-4 w-4" />}>
            تعديل
          </Button>
        )}
        {canDeleteStore(profile) && (
          <Button
            variant="surface"
            size="sm"
            onClick={() => setShowDelete(true)}
            icon={<Trash2 className="h-4 w-4 text-[var(--error)]" />}
          >
            حذف
          </Button>
        )}
      </div>

      <div className="mb-5">
        <MissingCard kind="store" missing={store.trendsyMissing} onEdit={edit} />
      </div>
      <TrendsyActions storeId={store.id} readiness={readiness} onRetry={onChanged} canMap={!!edit} canExport={isManager} />
      <EntityPhotos name={store.name} signage={store.signageImageUrl} covers={store.coverImageUrls} />

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {store.category && <InfoTile icon={<ShoppingBag />} label="الفئة" value={store.category} />}
        <ContactTiles entity={store} />
        {store.closedDays.length > 0 && (
          <InfoTile icon={<CalendarOff />} label="أيام العطلة" value={closedDaysText(store.closedDays)} />
        )}
        {store.commercialRegister && (
          <InfoTile
            icon={<FileText />}
            label="السجل التجاري"
            value={<span dir="ltr">{store.commercialRegister}</span>}
            actions={<CopyButton text={store.commercialRegister} iconOnly label="نسخ السجل التجاري" />}
          />
        )}
        {isManager && !!store.actualDistance && (
          <InfoTile icon={<Navigation />} label="المسافة الفعلية" value={formatDistanceText(store.actualDistance)} />
        )}
        <TrendsyTiles store={store} />
      </div>
      {store.description && (
        <section className="card mb-5 p-4">
          <h3 className="mb-1.5 text-[13px] font-bold text-[var(--text)]">ماذا يبيع المتجر؟</h3>
          <p className="whitespace-pre-line break-words text-[13px] leading-relaxed text-[var(--text-secondary)]">{store.description}</p>
        </section>
      )}
      {position && <LocationCard position={position} />}
      <WalletsCard entity={store} />
      <NotesAndFieldsCards entity={store} />

      <BranchesSection storeId={store.id} branches={branches} canAdd={!!edit} />
      <ProductsSection
        title="المنتجات"
        products={products}
        count={productCount}
        onAdd={() => setShowQuickAdd(true)}
        onShowAll={() => router.push({ name: 'products', scope: { type: 'store', storeId: store.id } })}
        showLastAdded
      />

      {showDelete && (
        <DeleteDialog
          title="حذف المتجر"
          message={'سيتم تعطيل المتجر وجميع الفروع التابعة له.\nلن يتم حذف البيانات نهائياً.'}
          name={store.name}
          successText="تم حذف المتجر بنجاح"
          errorText="تعذّر حذف المتجر"
          remove={(name) => deleteStore(store.id, name)}
          onClose={() => setShowDelete(false)}
          onDeleted={() => router.pop()}
        />
      )}
      <QuickAddProduct
        open={showQuickAdd}
        onClose={() => setShowQuickAdd(false)}
        storeId={store.id}
        onAdded={() => {
          setShowQuickAdd(false);
          onChanged();
        }}
      />
    </div>
  );
}

/** جاهزية منتجات المتجر، ومنها إلى القائمة المفلترة وشاشتي الربط والتصدير. */
function TrendsyActions({
  storeId,
  readiness,
  onRetry,
  canMap,
  canExport,
}: Pick<StorePage, 'readiness'> & {
  storeId: string;
  onRetry: () => void;
  canMap: boolean;
  canExport: boolean;
}) {
  const router = useRouter();
  if (readiness === undefined && !canMap && !canExport) return null;
  return (
    <section className="card mb-5 space-y-3 p-4">
      {readiness && (
        <LinkRow
          onClick={() => router.push({ name: 'products', scope: { type: 'store', storeId }, status: 'ready' })}
        >
          جاهز لترندسي: {formatNumber(readiness.ready)} من {countText(readiness.total, 'منتج واحد', 'منتجين', 'منتجات', 'منتجاً', 'منتج')}
        </LinkRow>
      )}
      {readiness === null && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-[var(--text-secondary)]">
          تعذّر حساب الجاهزية لترندسي
          <Button variant="ghost" size="sm" onClick={onRetry}>
            إعادة المحاولة
          </Button>
        </div>
      )}
      {(canMap || canExport) && (
        <div className="flex flex-wrap gap-2">
          {canMap && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push({ name: 'category-map', storeId })}
              icon={<Link2 className="h-4 w-4" />}
            >
              ربط التصنيفات
            </Button>
          )}
          {canExport && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push({ name: 'trendsy-export', storeId })}
              icon={<FileUp className="h-4 w-4" />}
            >
              تصدير إلى ترندسي
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

/** حقول «بيانات ترندسي» الموجودة. */
function TrendsyTiles({ store }: { store: Store }) {
  const { index } = useTrendsyReference();
  return (
    <>
      {store.contactName && <InfoTile icon={<UserRound />} label="اسم الشخص المسؤول" value={store.contactName} />}
      {store.nameEn && <InfoTile icon={<Languages />} label="اسم المتجر بالإنجليزي" value={<span dir="ltr">{store.nameEn}</span>} />}
      {store.trendsyCategoryIds.length > 0 && (
        <InfoTile
          icon={<FolderTree />}
          label="التصنيفات الرئيسية"
          value={store.trendsyCategoryIds.map((id) => categoryName(index, id)).join('، ')}
        />
      )}
      {store.trendsyMarketId && <InfoTile icon={<MapPinned />} label="السوق" value={marketName(index, store.trendsyMarketId)} />}
    </>
  );
}

function BranchesSection({ storeId, branches, canAdd }: { storeId: string; branches: Branch[]; canAdd: boolean }) {
  const router = useRouter();
  return (
    <section className="card mb-5 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] p-4">
        <h3 className="flex items-center gap-2 text-[14px] font-bold text-[var(--text)]">
          <Split className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
          الفروع
          <Chip tone="neutral" label={branches.length} />
        </h3>
        <div className="flex items-center gap-2">
          {canAdd && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => router.push({ name: 'branch-form', storeId })}
              icon={<Plus className="h-4 w-4" />}
            >
              إضافة فرع
            </Button>
          )}
          {branches.length > 0 && (
            <Button variant="surface" size="sm" onClick={() => router.push({ name: 'branches', storeId })}>
              عرض الكل
            </Button>
          )}
        </div>
      </div>
      {branches.length === 0 ? (
        <EmptyState icon={<Building2 />} title="لا توجد فروع لهذا المتجر" />
      ) : (
        <div className="space-y-2 p-3">
          {branches.slice(0, BRANCHES_PREVIEW).map((branch) => (
            <button
              key={branch.id}
              type="button"
              onClick={() => router.push({ name: 'branch-details', storeId, branchId: branch.id })}
              className="card card-hover flex w-full items-center gap-3 rounded-[12px] p-3 text-start"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-[var(--text)]">{branch.name}</span>
                <span className="block truncate text-[11px] text-[var(--text-secondary)]">
                  {branch.branchCode && (
                    <>
                      الرمز <bdi dir="ltr">{branch.branchCode}</bdi> •{' '}
                    </>
                  )}
                  {branch.phone ? <bdi dir="ltr">{branch.phone}</bdi> : branch.address || 'بدون تفاصيل'}
                </span>
              </span>
              <Chip tone={branch.isActive ? 'success' : 'warning'} label={branch.isActive ? 'نشط' : 'معطّل'} />
              <ChevronLeft className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
