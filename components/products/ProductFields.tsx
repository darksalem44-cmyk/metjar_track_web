'use client';

import { useId } from 'react';
import { CategoryField } from '@/components/trendsy/CategoryPicker';
import { FieldBlock, ReferenceRetry } from '@/components/trendsy/FieldParts';
import { Toggle } from '@/components/ui/controls';
import { CategoryAutocomplete, SelectField, TextArea, TextField } from '@/components/ui/fields';
import { ImagePicker } from '@/components/ui/images';
import { currencyLabels, currencyOptions } from '@/lib/constants';
import { numericInput } from '@/lib/format';
import { DESCRIPTION_MAX, MAX_IMAGES, type OptionDraft, type OptionErrors } from '@/lib/trendsy/draft';
import type { CurrencyCode } from '@/lib/types';
import { cn } from '@/lib/utils';
import { PLACE_UNSET, type ProductFormState } from './useProductDraft';

/** حقول المنتج المشتركة بين النموذج الكامل والإضافة السريعة. */
interface FieldProps {
  form: ProductFormState;
}

export function NameField({ form }: FieldProps) {
  return (
    <TextField
      label="اسم المنتج"
      required
      value={form.draft.name}
      onChange={(e) => form.change({ name: e.target.value })}
      placeholder="مثال: جبنة بلدية 1 كغ"
      error={form.errors?.name}
    />
  );
}

export function DescriptionField({ form, rows = 4 }: FieldProps & { rows?: number }) {
  return (
    <TextArea
      label="الوصف"
      value={form.draft.description}
      onChange={(e) => form.change({ description: e.target.value })}
      maxLength={DESCRIPTION_MAX}
      rows={rows}
      hint="يطلبه ترندسي لنشر المنتج"
    />
  );
}

export function MerchantCategoryField({ form }: FieldProps) {
  return (
    <CategoryAutocomplete
      label="قسم المنتج عند التاجر"
      value={form.draft.category}
      onChange={(category) => form.change({ category })}
      placeholder="اختر أو اكتب القسم"
    />
  );
}

/** «مكان المنتج»: لا يظهر لمتجر بلا فروع، إلا لمنتج في فرع حُذف: ليمكن نقله منه. */
export function PlaceField({ form }: FieldProps) {
  const { startPlace, draft } = form;
  const { data, error, reload } = form.context;
  const branches = data?.branches ?? [];
  const unavailable = !data && !!error;
  const invalid = form.errors?.place;
  // فرع المنتج حين لا تضمّه القائمة (حُذف، أو لم تصل الفروع): يبقى خياراً حتى بعد اختيار غيره
  const unlisted = startPlace !== PLACE_UNSET && !branches.some((b) => b.id === startPlace) ? startPlace : '';
  if (branches.length === 0 && !unlisted && !unavailable && !invalid) return null;

  return (
    <div data-invalid={unavailable && invalid ? true : undefined}>
      <SelectField
        label="مكان المنتج"
        required
        value={draft.branchId}
        onChange={(e) => form.change({ branchId: e.target.value })}
        error={unavailable ? null : invalid}
      >
        {draft.branchId === PLACE_UNSET && (
          <option value={PLACE_UNSET} disabled>
            اختر مكان المنتج
          </option>
        )}
        <option value="">المتجر الرئيسي</option>
        {unlisted && <option value={unlisted}>الفرع الحالي</option>}
        {branches.map((b) => (
          <option key={b.id} value={b.id} disabled={!b.isActive && b.id !== startPlace}>
            فرع: {b.name}
            {!b.isActive && ' (معطّل)'}
          </option>
        ))}
      </SelectField>
      {unavailable && <ReferenceRetry error="خطأ في تحميل الفروع" onRetry={reload} />}
    </div>
  );
}

export function BestSellerField({ form }: FieldProps) {
  return (
    <ToggleTile
      title="الأكثر مبيعاً"
      subtitle="تظهر شارة على بطاقة المنتج"
      checked={form.draft.isBestSeller}
      onChange={(isBestSeller) => form.change({ isBestSeller })}
    />
  );
}

export function ImagesField({ form, label }: FieldProps & { label?: string }) {
  return (
    <ImagePicker
      label={label}
      value={form.draft.imageUrls}
      onChange={(imageUrls) => form.change({ imageUrls })}
      folder={form.imageFolder}
      max={MAX_IMAGES}
      onUploadingChange={form.onUploadingChange}
    />
  );
}

export function TrendsyCategoryField({ form, label }: FieldProps & { label?: string }) {
  return (
    <CategoryField
      label={label}
      value={form.draft.trendsyCategoryId}
      onChange={(trendsyCategoryId) => form.change({ trendsyCategoryId })}
      rootIds={form.context.data?.store?.trendsyCategoryIds}
    />
  );
}

/** «العملة»: واحدة لكل أصناف المنتج. */
export function CurrencyField({ form }: FieldProps) {
  const { currency } = form.draft;
  return (
    <SelectField
      label="العملة"
      value={currency}
      onChange={(e) => form.change({ currency: e.target.value as CurrencyCode })}
      hint={currency === 'SYP' ? 'السعر بالليرة السورية الجديدة' : 'ترندسي يقبل الليرة السورية فقط، ستُحوَّل عند التصدير'}
    >
      {currencyOptions.map((c) => (
        <option key={c.value} value={c.value}>
          {c.label}
        </option>
      ))}
    </SelectField>
  );
}

/** ما يلزم حقول صنف واحد، بلا النموذج كله: تغيير صنف لا يعيد رسم بطاقات غيره. */
export interface OptionFieldProps {
  option: OptionDraft;
  currency: CurrencyCode;
  errors?: OptionErrors;
  onChange: (patch: Partial<OptionDraft>) => void;
}

export function PriceField({ option, currency, errors, onChange }: OptionFieldProps) {
  return (
    <AmountField
      label="السعر"
      value={option.price}
      onChange={(price) => onChange({ price })}
      error={errors?.price}
      suffix={currencyLabels[currency]}
    />
  );
}

/** حقلان متجاوران، أو أحدهما تحت الآخر حين لا يتسع العرض لسعر من سبع خانات مع عملته. */
export function FieldPair({ children }: { children: React.ReactNode }) {
  return (
    <div className="@container">
      <div className="grid grid-cols-1 items-start gap-3 @[15rem]:grid-cols-2">{children}</div>
    </div>
  );
}

/** لماذا زر الحفظ معطّل. */
export function UploadNote({ form }: FieldProps) {
  if (!form.uploading) return null;
  return <p className="me-auto text-[12px] text-[var(--text-secondary)]">جارٍ رفع الصور...</p>;
}

/** رقم موجب يُكتب بأي أرقام (عربية أو فارسية أو لاتينية)، ومعه وحدته أو عملته. */
export function AmountField({
  label,
  value,
  onChange,
  error,
  suffix,
  decimals = true,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  error?: string;
  suffix?: string;
  decimals?: boolean;
}) {
  const id = useId();
  return (
    <FieldBlock label={label} htmlFor={id} error={error}>
      <div className={cn('field flex items-center rounded-[12px]', error && 'border-[var(--error)]')} dir="ltr">
        <input
          id={id}
          inputMode={decimals ? 'decimal' : 'numeric'}
          value={value}
          onChange={(e) => onChange(numericInput(e.target.value))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-msg` : undefined}
          className="min-w-0 flex-1 rounded-[12px] bg-transparent px-3 py-2.5 text-[13px] text-[var(--text)] focus-visible:shadow-none"
        />
        {suffix && (
          <span className="shrink-0 pe-3 text-[12px] text-[var(--text-secondary)]">
            <bdi>{suffix}</bdi>
          </span>
        )}
      </div>
    </FieldBlock>
  );
}

export function ToggleTile({
  title,
  subtitle,
  checked,
  onChange,
  className,
}: {
  title: string;
  subtitle?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
}) {
  return (
    <label className={cn('card flex cursor-pointer items-center justify-between gap-3 rounded-[12px] px-3.5 py-3', className)}>
      <span>
        <span className="block text-[13px] font-semibold text-[var(--text)]">{title}</span>
        {subtitle && <span className="block text-[11px] text-[var(--text-secondary)]">{subtitle}</span>}
      </span>
      <Toggle checked={checked} onChange={onChange} />
    </label>
  );
}
