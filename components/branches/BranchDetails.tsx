'use client';

import { useState } from 'react';
import { Hash, Navigation, Pencil, ShoppingBag, Trash2 } from 'lucide-react';
import { LoadError } from '@/components/accounts/AccountParts';
import { entityPosition } from '@/components/forms/entityDraft';
import { LocationCard } from '@/components/forms/LocationSection';
import { useRecord } from '@/components/forms/useRecord';
import { useProfile } from '@/components/ProfileContext';
import QuickAddProduct from '@/components/products/QuickAddProduct';
import { useRouter } from '@/components/RouterContext';
import {
  ContactTiles,
  DeleteDialog,
  EntityPhotos,
  InfoTile,
  NotesAndFieldsCards,
  PRODUCTS_PREVIEW,
  ProductsSection,
  WalletsCard,
} from '@/components/stores/EntityInfo';
import { Button, CenteredSpinner, Chip, PageHeader } from '@/components/ui/controls';
import { cacheKey, cachedLoad } from '@/lib/cache';
import { deleteBranch, fetchBranchById } from '@/lib/data/branches';
import { countAllProducts, fetchProductsByBranch } from '@/lib/data/products';
import { fetchStoreById, getCreatorNames } from '@/lib/data/stores';
import { canDelete, canEdit } from '@/lib/permissions';
import type { Branch, Product } from '@/lib/types';
import { formatDistanceText, relativeTime } from '@/lib/utils';

interface BranchPage {
  branch: Branch;
  storeName: string;
  creatorName: string;
  /** أحدث المنتجات فقط. */
  products: Product[];
  productCount: number;
}

async function fetchBranchPage(storeId: string, branchId: string): Promise<BranchPage | null> {
  const branch = await fetchBranchById(branchId);
  if (!branch) return null;
  const [store, names, products, productCount] = await Promise.all([
    fetchStoreById(storeId),
    getCreatorNames([branch.createdBy]),
    fetchProductsByBranch(branchId, PRODUCTS_PREVIEW),
    countAllProducts({ branchId }),
  ]);
  return { branch, storeName: store?.name ?? '', creatorName: names[branch.createdBy] ?? '', products, productCount };
}

export default function BranchDetails({ storeId, branchId }: { storeId: string; branchId: string }) {
  const router = useRouter();
  const { data, error, reload } = useRecord<BranchPage>(
    branchId,
    (apply) => cachedLoad(cacheKey('stores', `branch-page:${branchId}`), () => fetchBranchPage(storeId, branchId), apply),
    { missingText: 'تعذّر العثور على الفرع', errorText: 'تعذّر تحميل الفرع' },
  );
  if (data) return <BranchView {...data} storeId={storeId} onChanged={reload} />;
  if (!error) return <CenteredSpinner label="جارٍ تحميل الفرع..." />;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="الفرع" onBack={() => router.pop()} />
      <LoadError message={error} onRetry={reload} />
    </div>
  );
}

export function BranchView({
  storeId,
  branch,
  storeName,
  creatorName,
  products,
  productCount,
  onChanged,
}: BranchPage & { storeId: string; onChanged: () => void }) {
  const router = useRouter();
  const profile = useProfile();
  const [showDelete, setShowDelete] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const position = entityPosition(branch);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={branch.name}
        subtitle={[storeName, `أُنشئ بواسطة ${creatorName || 'مستخدم'}`, `آخر تحديث ${relativeTime(branch.updatedAt)}`]
          .filter(Boolean)
          .join(' • ')}
        onBack={() => router.pop()}
      />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Chip tone={branch.isActive ? 'success' : 'warning'} label={branch.isActive ? 'الفرع نشط' : 'الفرع معطّل'} />
        {branch.branchCode && (
          <Chip
            tone="purple"
            icon={<Hash className="h-3 w-3" />}
            label={<span>الرمز <bdi dir="ltr">{branch.branchCode}</bdi></span>}
          />
        )}
        {canEdit(profile) && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => router.push({ name: 'branch-form', storeId, branchId: branch.id })}
            icon={<Pencil className="h-4 w-4" />}
          >
            تعديل
          </Button>
        )}
        {canDelete(profile) && (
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

      <EntityPhotos name={branch.name} signage={branch.signageImageUrl} covers={branch.coverImageUrls} />
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {branch.category && <InfoTile icon={<ShoppingBag />} label="الفئة" value={branch.category} />}
        <ContactTiles entity={branch} />
        {!!branch.actualDistance && (
          <InfoTile icon={<Navigation />} label="المسافة الفعلية" value={formatDistanceText(branch.actualDistance)} />
        )}
      </div>
      {position && <LocationCard position={position} />}
      <WalletsCard entity={branch} />
      <NotesAndFieldsCards entity={branch} />
      <ProductsSection
        title="منتجات الفرع"
        products={products}
        count={productCount}
        onAdd={() => setShowQuickAdd(true)}
        onShowAll={() => router.push({ name: 'products', scope: { type: 'branch', storeId, branchId: branch.id } })}
      />

      {showDelete && (
        <DeleteDialog
          title="حذف الفرع"
          message={'سيتم تعطيل الفرع.\nلن يتم حذف البيانات نهائياً.'}
          name={branch.name}
          successText="تم حذف الفرع بنجاح"
          errorText="تعذّر حذف الفرع"
          remove={(name) => deleteBranch(branch.id, name)}
          onClose={() => setShowDelete(false)}
          onDeleted={() => router.pop()}
        />
      )}
      <QuickAddProduct
        open={showQuickAdd}
        onClose={() => setShowQuickAdd(false)}
        storeId={storeId}
        branchId={branch.id}
        onAdded={() => {
          setShowQuickAdd(false);
          onChanged();
        }}
      />
    </div>
  );
}
