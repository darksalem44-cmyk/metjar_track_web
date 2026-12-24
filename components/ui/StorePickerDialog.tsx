'use client';

import { useState } from 'react';
import { Check, Store as StoreIcon } from 'lucide-react';
import { LoadError } from '@/components/accounts/AccountParts';
import { useDebounced } from '@/components/accounts/useDebounced';
import { useLoad } from '@/components/accounts/useLoad';
import { fetchStores } from '@/lib/data/stores';
import { cn } from '@/lib/utils';
import { Button, CenteredSpinner } from './controls';
import { SearchField } from './fields';
import { Modal } from './modals';

const STEP = 30;

export interface PickedStore {
  id: string;
  name: string;
}

/**
 * اختيار متجر من كل المتاجر الحية: البحث في الخادم، والأحدث أولاً مع «عرض المزيد».
 * تُركَّب عند الفتح وتُزال عند الإغلاق، فيبدأ البحث فارغاً كل مرة.
 */
export default function StorePickerDialog({
  note,
  createdBy,
  selectedId,
  allLabel,
  onPick,
  onClose,
}: {
  note?: string;
  /** متاجر حساب واحد (التاجر). */
  createdBy?: string;
  selectedId?: string;
  /** سطر أول يعيد null: «كل ...» في الفلتر. */
  allLabel?: string;
  onPick: (store: PickedStore | null) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const query = useDebounced(search.trim());
  const [more, setMore] = useState({ query: '', limit: STEP });
  const limit = more.query === query ? more.limit : STEP;

  const { data, loading, error, reload } = useLoad(
    `${limit}|${query}`,
    async (apply: (page: Awaited<ReturnType<typeof fetchStores>>) => void) =>
      apply(await fetchStores({ page: 0, pageSize: limit, search: query, createdBy })),
    'تعذّر تحميل المتاجر',
  );

  const pick = (store: PickedStore | null) => {
    onPick(store);
    onClose();
  };

  return (
    <Modal open onClose={onClose} title="اختر المتجر">
      <div className="sticky -top-4 z-10 -mx-5 -mt-4 bg-[var(--surface-raised)] px-5 pb-3 pt-4">
        <SearchField value={search} onChange={setSearch} placeholder="بحث عن متجر بالاسم..." />
        {note && <p className="mt-2 text-[11px] text-[var(--text-secondary)]">{note}</p>}
      </div>
      {/* ارتفاع ثابت حتى لا تقفز النافذة مع كل بحث */}
      <div className="min-h-[45vh]">
        {error ? (
          <LoadError message={error} onRetry={reload} />
        ) : !data ? (
          <CenteredSpinner label="جارٍ تحميل المتاجر..." />
        ) : (
          <div aria-busy={loading} className={cn('transition-opacity', loading && 'opacity-60')}>
            {allLabel && !query && <StoreRow label={allLabel} on={!selectedId} onClick={() => pick(null)} />}
            {data.items.map((store) => (
              <StoreRow
                key={store.id}
                label={store.name}
                detail={store.address || store.category}
                on={store.id === selectedId}
                onClick={() => pick({ id: store.id, name: store.name })}
              />
            ))}
            {data.items.length === 0 && (
              <p className="py-10 text-center text-[13px] text-[var(--text-secondary)]">
                {query ? 'لا توجد نتائج مطابقة' : 'لا توجد متاجر بعد'}
              </p>
            )}
            {data.hasMore && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                loading={loading}
                onClick={() => setMore({ query, limit: limit + STEP })}
                className="mt-1 w-full"
              >
                عرض المزيد
              </Button>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function StoreRow({ label, detail, on, onClick }: { label: string; detail?: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start text-[var(--text)] hover:bg-[var(--surface-variant)]',
        on && 'bg-[var(--primary-surface-light)] text-[var(--primary)] hover:bg-[var(--primary-surface-light)]',
      )}
    >
      <StoreIcon className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
      <span className="min-w-0 flex-1 break-words">
        <bdi className="block text-[13px] font-semibold">{label}</bdi>
        {detail && <span className="mt-0.5 block truncate text-[11px] text-[var(--text-secondary)]">{detail}</span>}
      </span>
      {on && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
    </button>
  );
}
