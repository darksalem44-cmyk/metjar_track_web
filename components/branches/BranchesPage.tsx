'use client';

import { useState } from 'react';
import { ChevronLeft, Hash, Pencil, Plus, Split, Trash2 } from 'lucide-react';
import { LoadError } from '@/components/accounts/AccountParts';
import { useLoad } from '@/components/accounts/useLoad';
import { useProfile } from '@/components/ProfileContext';
import { useRouter } from '@/components/RouterContext';
import { DeleteDialog } from '@/components/stores/EntityInfo';
import { Button, CenteredSpinner, Chip, EmptyState, PageHeader } from '@/components/ui/controls';
import { cacheKey, cachedLoad } from '@/lib/cache';
import { deleteBranch, fetchBranchesByStore } from '@/lib/data/branches';
import { fetchStoreById } from '@/lib/data/stores';
import { canDelete, canEdit } from '@/lib/permissions';
import type { Branch } from '@/lib/types';

interface BranchList {
  branches: Branch[];
  storeName: string;
}

export default function BranchesPage({ storeId }: { storeId: string }) {
  const router = useRouter();
  const profile = useProfile();
  const editable = canEdit(profile);
  const deletable = canDelete(profile);
  const [target, setTarget] = useState<Branch | null>(null);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const { data, error, reload } = useLoad<BranchList>(
    storeId,
    (apply) =>
      cachedLoad(
        cacheKey('branches', `list:${storeId}`),
        async () => {
          const [branches, store] = await Promise.all([fetchBranchesByStore(storeId), fetchStoreById(storeId)]);
          return { branches, storeName: store?.name ?? '' };
        },
        apply,
      ),
    'تعذّر تحميل الفروع',
  );

  const branches = data?.branches.filter((branch) => !deletedIds.includes(branch.id));

  const addButton = editable && (
    <Button onClick={() => router.push({ name: 'branch-form', storeId })} icon={<Plus className="h-4 w-4" />}>
      إضافة فرع
    </Button>
  );

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="فروع المتجر" subtitle={data?.storeName} onBack={() => router.pop()} trailing={addButton} />

      {branches ? (
        branches.length === 0 ? (
          <EmptyState icon={<Split />} title="لا توجد فروع لهذا المتجر" action={addButton} />
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {branches.map((branch) => (
              <BranchRow
                key={branch.id}
                branch={branch}
                onOpen={() => router.push({ name: 'branch-details', storeId, branchId: branch.id })}
                onEdit={editable ? () => router.push({ name: 'branch-form', storeId, branchId: branch.id }) : undefined}
                onDelete={deletable ? () => setTarget(branch) : undefined}
              />
            ))}
          </div>
        )
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : (
        <CenteredSpinner label="جارٍ تحميل الفروع..." />
      )}

      {target && (
        <DeleteDialog
          title="حذف الفرع"
          message={'سيتم تعطيل الفرع.\nلن يتم حذف البيانات نهائياً.'}
          name={target.name}
          successText="تم حذف الفرع بنجاح"
          errorText="تعذّر حذف الفرع"
          remove={(name) => deleteBranch(target.id, name)}
          onClose={() => setTarget(null)}
          onDeleted={() => {
            setDeletedIds([...deletedIds, target.id]);
            setTarget(null);
          }}
        />
      )}
    </div>
  );
}

function BranchRow({
  branch,
  onOpen,
  onEdit,
  onDelete,
}: {
  branch: Branch;
  onOpen: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <div className="card card-hover flex items-center gap-1 p-4">
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-start">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--primary-surface)] text-[var(--primary)]">
          <Split className="h-5 w-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="break-words text-[14px] font-bold text-[var(--text)]">{branch.name}</span>
            {branch.branchCode && (
              <Chip
                tone="purple"
                icon={<Hash className="h-3 w-3" />}
                label={<span>الرمز <bdi dir="ltr">{branch.branchCode}</bdi></span>}
              />
            )}
            <Chip tone={branch.isActive ? 'success' : 'warning'} label={branch.isActive ? 'نشط' : 'معطّل'} />
          </span>
          <span className="mt-1.5 block truncate text-[12px] text-[var(--text-secondary)]">
            {branch.phone ? <bdi dir="ltr">{branch.phone}</bdi> : branch.address || 'بدون تفاصيل'}
          </span>
        </span>
      </button>
      {onEdit && (
        <button type="button" onClick={onEdit} aria-label={`تعديل ${branch.name}`} className="action-btn shrink-0">
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      {onDelete && (
        <button type="button" onClick={onDelete} aria-label={`حذف ${branch.name}`} className="action-btn shrink-0 text-[var(--error)]">
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
      <ChevronLeft className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
    </div>
  );
}
