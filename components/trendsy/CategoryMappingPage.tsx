'use client';

import { useState } from 'react';
import { CornerDownLeft, Link2, Package } from 'lucide-react';
import { LoadError } from '@/components/accounts/AccountParts';
import { useLoad } from '@/components/accounts/useLoad';
import { useProfile } from '@/components/ProfileContext';
import { useRouter } from '@/components/RouterContext';
import { Button, CenteredSpinner, EmptyState, PageHeader, StatCard } from '@/components/ui/controls';
import { SearchField } from '@/components/ui/fields';
import { Modal } from '@/components/ui/modals';
import { fetchStoreById } from '@/lib/data/stores';
import { assignTrendsyCategory, fetchCategoryMap, type CategoryMapRow } from '@/lib/data/trendsy';
import { formatNumber } from '@/lib/format';
import { toastError, toastSuccess } from '@/lib/toast';
import { categoryName, matchesSearch, type TrendsyIndex } from '@/lib/trendsy/reference';
import { productsText } from '@/lib/trendsy/storeStats';
import type { Store } from '@/lib/types';
import { useTrendsyReference } from '@/lib/useTrendsyReference';
import { countText } from '@/lib/utils';
import { CategoryPicker } from './CategoryPicker';

/** ما يظهر من تصنيفات القسم الواحد؛ الباقي يُعدّ فقط. */
const SHOWN_TARGETS = 3;

const sectionTitle = (row: CategoryMapRow) => row.category || 'بلا قسم';

/** مجموع كل الأقسام. النسبة تُقرَّب للأسفل: 100% تعني أن كل المنتجات مربوطة. */
export function mappingSummary(rows: CategoryMapRow[]) {
  const total = rows.reduce((sum, r) => sum + r.total, 0);
  const assigned = rows.reduce((sum, r) => sum + r.assigned, 0);
  return { total, assigned, percent: total === 0 ? 0 : Math.floor((assigned * 100) / total) };
}

/**
 * ما يلزم بعد اختيار تصنيف لقسم: 'ask' إن كان فيه منتجات مربوطة بتصنيف آخر،
 * و'none' إن كان كله مربوطاً بالتصنيف نفسه، وإلا 'assign' بلا سؤال.
 */
export function assignStep(row: CategoryMapRow, categoryId: string): 'ask' | 'none' | 'assign' {
  if (row.targets.some((id) => id !== categoryId)) return 'ask';
  return row.assigned === row.total ? 'none' : 'assign';
}

async function loadMapping(storeId: string): Promise<{ store: Store; rows: CategoryMapRow[] }> {
  const [store, rows] = await Promise.all([fetchStoreById(storeId), fetchCategoryMap(storeId)]);
  if (!store) throw 'المتجر غير موجود';
  return { store, rows };
}

/** «ربط التصنيفات»: يربط منتجات كل قسم عند التاجر بتصنيف ترندسي دفعة واحدة. */
export default function CategoryMappingPage({ storeId }: { storeId: string }) {
  const router = useRouter();
  const profile = useProfile();
  const { index } = useTrendsyReference();
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<CategoryMapRow | null>(null);
  const [question, setQuestion] = useState<{ row: CategoryMapRow; categoryId: string } | null>(null);
  /** القسم الذي يُربط الآن ('' قسم صالح). */
  const [saving, setSaving] = useState<string | null>(null);

  const { data, loading, error, reload } = useLoad<{ store: Store; rows: CategoryMapRow[] }>(
    storeId,
    async (apply) => apply(await loadMapping(storeId)),
    'تعذّر تحميل أقسام المتجر',
  );

  const assign = async (row: CategoryMapRow, trendsyCategoryId: string, overwrite: boolean) => {
    setQuestion(null);
    setSaving(row.category);
    try {
      const changed = await assignTrendsyCategory({ storeId, category: row.category, trendsyCategoryId, overwrite });
      toastSuccess(
        changed === 0
          ? 'لم يتغيّر أي منتج'
          : `تم ربط ${countText(changed, 'منتج واحد', 'منتجين', 'منتجات', 'منتجاً', 'منتج')}`,
      );
      reload();
    } catch (e) {
      toastError(typeof e === 'string' ? e : 'تعذّر ربط التصنيف');
    } finally {
      setSaving(null);
    }
  };

  const choose = (row: CategoryMapRow, categoryId: string) => {
    const step = assignStep(row, categoryId);
    if (step === 'ask') setQuestion({ row, categoryId });
    else if (step === 'assign') void assign(row, categoryId, false);
  };

  const header = (
    <PageHeader title="ربط التصنيفات" subtitle={data?.store.name} onBack={() => router.pop()} />
  );
  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl">
        {header}
        {error ? <LoadError message={error} onRetry={reload} /> : <CenteredSpinner label="جارٍ تحميل الأقسام..." />}
      </div>
    );
  }

  const { store, rows } = data;
  // القاعدة نفسها في assign_trendsy_category: غير المدير يعدّل منتجات متاجره وحدها
  const canAssign = profile.role === 'manager' || store.createdBy === profile.id;
  const summary = mappingSummary(rows);
  const visible = rows.filter((row) => matchesSearch(search, sectionTitle(row)));

  return (
    <div className="mx-auto max-w-3xl">
      {header}

      {rows.length === 0 ? (
        <EmptyState
          icon={<Package />}
          title="لا توجد منتجات"
          subtitle="تظهر هنا أقسام التاجر بعد إضافة منتجات إلى متجره"
        />
      ) : (
        <>
          <div className="mb-3 grid grid-cols-3 gap-3">
            <StatCard label="إجمالي المنتجات" value={formatNumber(summary.total)} />
            <StatCard label="مربوطة بترندسي" value={formatNumber(summary.assigned)} tint="primary" />
            <StatCard label="نسبة الربط" value={`${summary.percent}%`} tint={summary.percent === 100 ? 'success' : 'warning'} />
          </div>

          <p className="mb-4 text-[12px] leading-relaxed text-[var(--text-secondary)]">
            {canAssign
              ? 'اختر لكل قسم عند التاجر تصنيفه في ترندسي، فتُربط كل منتجاته دفعة واحدة.'
              : 'لا تملك صلاحية تعديل منتجات هذا المتجر'}
          </p>

          <SearchField value={search} onChange={setSearch} placeholder="ابحث عن قسم" className="mb-4" />

          {visible.length === 0 ? (
            <EmptyState title="لا توجد نتائج مطابقة" />
          ) : (
            <ul className="space-y-2.5">
              {visible.map((row) => (
                <MappingRow
                  key={row.category}
                  row={row}
                  index={index}
                  saving={saving === row.category}
                  // بعد الربط: الأرقام المعروضة قديمة حتى تصل الجديدة، والسؤال قبل الاستبدال يُبنى عليها
                  disabled={saving !== null || loading}
                  onChoose={canAssign ? () => setEditing(row) : undefined}
                />
              ))}
            </ul>
          )}
        </>
      )}

      {editing && (
        <CategoryPicker
          open
          onClose={() => setEditing(null)}
          title={`تصنيف «${sectionTitle(editing)}»`}
          selected={editing.targets}
          onChange={([id]) => choose(editing, id)}
          rootIds={store.trendsyCategoryIds}
        />
      )}

      {question && (
        <AssignedDialog
          row={question.row}
          target={index?.category(question.categoryId)?.pathAr ?? ''}
          onAssign={(overwrite) => assign(question.row, question.categoryId, overwrite)}
          onClose={() => setQuestion(null)}
        />
      )}
    </div>
  );
}

/** قسم واحد: عدده، وما رُبط منه، وتصنيفاته الحالية. */
export function MappingRow({
  row,
  index,
  saving,
  disabled,
  onChoose,
}: {
  row: CategoryMapRow;
  index: TrendsyIndex | null;
  saving: boolean;
  disabled: boolean;
  /** يُترك لمن لا يملك صلاحية التعديل. */
  onChoose?: () => void;
}) {
  const complete = row.assigned === row.total;
  const hidden = row.targets.length - SHOWN_TARGETS;
  return (
    <li className="card p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-[14px] font-bold text-[var(--text)]">{sectionTitle(row)}</h2>
          <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            {`${productsText(row.total)} · ربط ${formatNumber(row.assigned)} من ${formatNumber(row.total)}`}
          </p>
        </div>
        {onChoose && (
          <Button
            size="sm"
            variant={complete ? 'surface' : 'secondary'}
            onClick={onChoose}
            disabled={disabled}
            loading={saving}
            icon={<Link2 className="h-3.5 w-3.5" aria-hidden="true" />}
          >
            {complete ? 'تغيير' : 'ربط'}
          </Button>
        )}
      </div>
      <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[var(--surface-variant)]" aria-hidden="true">
        <div
          className={complete ? 'h-full rounded-full bg-[var(--green)]' : 'h-full rounded-full bg-[var(--primary)]'}
          style={{ width: `${(row.assigned / row.total) * 100}%` }}
        />
      </div>
      {row.targets.length > 0 && (
        <ul className="mt-2.5 space-y-1 text-[12px] text-[var(--text)]">
          {row.targets.slice(0, SHOWN_TARGETS).map((id) => (
            <li key={id} className="flex items-start gap-1.5">
              <CornerDownLeft className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              {categoryName(index, id)}
            </li>
          ))}
          {hidden > 0 && <li className="ps-5 text-[var(--text-secondary)]">و{hidden} غيرها</li>}
        </ul>
      )}
    </li>
  );
}

/** في القسم منتجات مربوطة بتصنيف آخر: تُترك أو تُستبدل. */
export function AssignedDialog({
  row,
  target,
  onAssign,
  onClose,
}: {
  row: CategoryMapRow;
  /** مسار التصنيف المختار. */
  target: string;
  onAssign: (overwrite: boolean) => void;
  onClose: () => void;
}) {
  const unassigned = row.total - row.assigned;
  return (
    <Modal open onClose={onClose} title="في القسم منتجات مربوطة مسبقاً">
      <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
        {`في «${sectionTitle(row)}» منتجات مربوطة (${formatNumber(row.assigned)} من ${formatNumber(row.total)})، وبعضها بتصنيف آخر.`}
      </p>
      {target && (
        <p className="mt-2 text-[13px] text-[var(--text)]">
          التصنيف المختار: <b>{target}</b>
        </p>
      )}
      <div className="mt-5 space-y-2">
        {unassigned > 0 && (
          <Button className="w-full" onClick={() => onAssign(false)}>
            {`ربط غير المربوطة فقط (${formatNumber(unassigned)})`}
          </Button>
        )}
        <Button className="w-full" variant="outline" onClick={() => onAssign(true)}>
          {`استبدال الكل (${formatNumber(row.total)})`}
        </Button>
      </div>
    </Modal>
  );
}
