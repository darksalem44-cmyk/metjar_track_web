'use client';

import { useState } from 'react';
import { MAX_EXTRA_CATEGORIES } from '@/lib/trendsy/draft';
import { productMissingLabels } from '@/lib/trendsy/missing';
import { categoryName, matchesSearch } from '@/lib/trendsy/reference';
import type { TrendsyCategory } from '@/lib/types';
import { useTrendsyReference } from '@/lib/useTrendsyReference';
import { PickedListField, PickerField, ReferenceRetry, ReferenceStatus } from './FieldParts';
import { PickerDialog } from './PickerDialog';

const MAX_ROOT_CATEGORIES = 3;

/** لماذا لا يقبل ترندسي منتجاً في تصنيفه المحفوظ، أو null. */
function categoryWarning(category: TrendsyCategory | undefined, rootIds?: string[]): string | null {
  if (!category) return null;
  if (!category.isActive || !category.isLeaf) return 'لم يعد تصنيفاً نهائياً في ترندسي، اختر غيره';
  return rootIds?.length && !rootIds.includes(category.rootId) ? productMissingLabels.store_category : null;
}

/**
 * نافذة اختيار تصنيف ترندسي نهائي، مجمّعة تحت التصنيفات الرئيسية.
 * الاختيار الواحد (الافتراضي) يعيد [id] ويغلق النافذة؛ ومع multiple تُعاد كل المعرّفات عند «تم».
 */
export function CategoryPicker({
  open,
  onClose,
  selected,
  onChange,
  title = 'تصنيف ترندسي',
  rootIds,
  excludeIds,
  multiple,
  max,
}: {
  open: boolean;
  onClose: () => void;
  selected: string[];
  onChange: (ids: string[]) => void;
  title?: string;
  /** التصنيفات الرئيسية للمتجر؛ فارغة = كل التصنيفات. */
  rootIds?: string[];
  excludeIds?: string[];
  multiple?: boolean;
  max?: number;
}) {
  const { index, error, retry } = useTrendsyReference();
  if (!open) return null;
  return (
    <PickerDialog
      title={title}
      note={rootIds?.length ? 'تصنيفات هذا المتجر فقط' : undefined}
      searchLabel="ابحث عن تصنيف"
      groups={(search) =>
        (index?.leafGroups({ rootIds, excludeIds, search }) ?? []).map(({ root, leaves }) => ({
          id: root.id,
          title: root.nameAr,
          rows: leaves.map((c) => ({
            id: c.id,
            label: c.nameAr,
            detail: c.pathAr === c.nameAr ? undefined : c.pathAr,
          })),
        }))
      }
      selected={selected}
      onChange={onChange}
      onClose={onClose}
      multiple={multiple}
      max={max}
      status={index ? undefined : <ReferenceStatus error={error} onRetry={retry} />}
    />
  );
}

/** «التصنيف»: يعرض مسار التصنيف المختار. '' = بلا تصنيف. */
export function CategoryField({
  value,
  onChange,
  rootIds,
  label = 'التصنيف',
}: {
  value: string;
  onChange: (id: string) => void;
  rootIds?: string[];
  label?: string;
}) {
  const { index, error, retry } = useTrendsyReference();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <PickerField
        label={label}
        warning={categoryWarning(index?.category(value), rootIds)}
        text={value && categoryName(index, value)}
        placeholder="اختر التصنيف"
        onOpen={() => setOpen(true)}
        onClear={() => onChange('')}
      />
      {/* بلا المراجع لا يظهر اسم التصنيف ولا حقوله؛ والحقل الفارغ يقول السبب عند فتح القائمة */}
      {value && error && <ReferenceRetry error={error} onRetry={retry} />}
      <CategoryPicker
        open={open}
        onClose={() => setOpen(false)}
        selected={value ? [value] : []}
        onChange={([id]) => onChange(id)}
        rootIds={rootIds}
      />
    </div>
  );
}

/** «تصنيفات إضافية (حتى 3)»: النافذة نفسها بلا التصنيف الأساسي. */
export function ExtraCategoriesField({
  value,
  onChange,
  mainId,
  rootIds,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  /** التصنيف الأساسي للمنتج ('' = لم يُختر). */
  mainId: string;
  rootIds?: string[];
}) {
  const { index } = useTrendsyReference();
  const [open, setOpen] = useState(false);
  // التصنيف الذي صار أساسياً لا يُحفظ مرتين (draftToInput)
  const extras = value.filter((id) => id !== mainId);
  const label = `تصنيفات إضافية (حتى ${MAX_EXTRA_CATEGORIES})`;
  const describe = (id: string) => [categoryName(index, id), categoryWarning(index?.category(id), rootIds)].filter(Boolean).join(' — ');
  return (
    <>
      <PickedListField
        label={label}
        placeholder="اختر تصنيفات إضافية"
        items={extras.map((id) => ({ id, text: describe(id) }))}
        onOpen={() => setOpen(true)}
        onRemove={(id) => onChange(extras.filter((x) => x !== id))}
      />
      <CategoryPicker
        open={open}
        onClose={() => setOpen(false)}
        title={label}
        selected={extras}
        onChange={onChange}
        rootIds={rootIds}
        excludeIds={mainId ? [mainId] : undefined}
        multiple
        max={MAX_EXTRA_CATEGORIES}
      />
    </>
  );
}

/** «التصنيفات الرئيسية (حتى 3)» للمتجر. */
export function RootCategoriesField({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { index, error, retry } = useTrendsyReference();
  const [open, setOpen] = useState(false);
  const label = `التصنيفات الرئيسية (حتى ${MAX_ROOT_CATEGORIES})`;
  return (
    <>
      <PickedListField
        label={label}
        placeholder="اختر التصنيفات الرئيسية"
        items={value.map((id) => ({ id, text: categoryName(index, id) }))}
        onOpen={() => setOpen(true)}
        onRemove={(id) => onChange(value.filter((x) => x !== id))}
      />
      {open && (
        <PickerDialog
          title={label}
          searchLabel="ابحث عن تصنيف"
          groups={(search) => {
            const rows = (index?.roots ?? [])
              .filter((c) => matchesSearch(search, c.nameAr, c.nameEn))
              .map((c) => ({ id: c.id, label: c.nameAr }));
            return rows.length > 0 ? [{ id: 'roots', rows }] : [];
          }}
          selected={value}
          onChange={onChange}
          onClose={() => setOpen(false)}
          multiple
          max={MAX_ROOT_CATEGORIES}
          status={index ? undefined : <ReferenceStatus error={error} onRetry={retry} />}
        />
      )}
    </>
  );
}
