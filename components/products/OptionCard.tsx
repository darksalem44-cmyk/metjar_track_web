'use client';

import { useState } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import { AttributeFields } from '@/components/trendsy/AttributeFields';
import { ReferenceRetry } from '@/components/trendsy/FieldParts';
import { SelectField, TextField } from '@/components/ui/fields';
import { currencyLabels } from '@/lib/constants';
import { formatPrice, normalizeDigits, parseNumber } from '@/lib/format';
import { draftToOption, NAME_MAX, type OptionDraft } from '@/lib/trendsy/draft';
import { optionTitle } from '@/lib/trendsy/options';
import { useTrendsyReference } from '@/lib/useTrendsyReference';
import { cn } from '@/lib/utils';
import { AmountField, FieldPair, PriceField, ToggleTile } from './ProductFields';
import type { ProductFormState } from './useProductDraft';

/** صنف واحد من «الأصناف والأسعار». صنف وحيد يظهر بلا عنوان ولا إطار. */
export default function OptionCard({
  form,
  option,
  position,
}: {
  form: ProductFormState;
  option: OptionDraft;
  position: number;
}) {
  const { index, labels } = useTrendsyReference();
  const [named, setNamed] = useState(option.name !== '');
  const { category, draft } = form;
  const errors = form.errors?.options[option.key];
  const [collapsed, setCollapsed] = useState(false);
  // حفظ مرفوض يفتح البطاقة التي فيها خطأ: لا يُمنع الحفظ بسبب لا يراه المستخدم. وتبقى مفتوحة بعد
  // زوال الخطأ، فإغلاقها عندها يقطع الكتابة في منتصف الرقم
  const [seenRejections, setSeenRejections] = useState(form.rejectedSaves);
  if (seenRejections !== form.rejectedSaves) {
    setSeenRejections(form.rejectedSaves);
    if (errors) setCollapsed(false);
  }
  const many = draft.options.length > 1;
  const open = !many || !collapsed;
  // اسم مكتوب لا يختفي حقله حين يصير للتصنيف حقول صنف، ولا أثناء إعادة كتابته
  const showName = many || named || !index?.formFields(category, 'variant').length;
  const change = (patch: Partial<OptionDraft>) => form.changeOption(option.key, patch);

  return (
    <div
      className={cn(
        many && 'rounded-[14px] border border-[var(--border-light)] p-3.5',
        (errors?.option || (errors && !open)) && 'border-[var(--error)]',
      )}
    >
      {many && (
        <OptionHeader form={form} option={option} open={open} onToggle={() => setCollapsed(!collapsed)}>
          {optionTitle(draftToOption(option), position, labels)}
        </OptionHeader>
      )}
      {errors?.option && (
        <p data-invalid className="mt-2 text-[11px] font-medium text-[var(--error)]">
          {errors.option}
        </p>
      )}
      {open && (
        <div className={cn('space-y-4', many && 'mt-3.5')}>
          <AttributeFields category={category} level="variant" values={option.values} onChange={(values) => change({ values })} />
          {showName && (
            <TextField
              label="اسم الصنف"
              value={option.name}
              onChange={(e) => {
                setNamed(true);
                change({ name: e.target.value });
              }}
              maxLength={NAME_MAX}
            />
          )}
          <FieldPair>
            <PriceField form={form} option={option} />
            <ComparePriceField form={form} option={option} />
          </FieldPair>
          <StockFields form={form} option={option} />
          <TextField
            label="الباركود / رمز المنتج"
            value={option.sku}
            onChange={(e) => change({ sku: normalizeDigits(e.target.value) })}
            error={errors?.sku}
            dir="ltr"
          />
          <UnitFields form={form} option={option} />
        </div>
      )}
    </div>
  );
}

interface OptionProps {
  form: ProductFormState;
  option: OptionDraft;
}

function OptionHeader({
  form,
  option,
  open,
  onToggle,
  children,
}: OptionProps & { open: boolean; onToggle: () => void; children: string }) {
  const price = parseNumber(option.price);
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-start">
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-[var(--text-muted)]', !open && 'rotate-90')} aria-hidden="true" />
        <bdi className="min-w-0 flex-1 break-words text-[13px] font-bold text-[var(--text)]">{children}</bdi>
        {!open && (
          <span className={cn('shrink-0 text-[12px] font-semibold', price ? 'text-[var(--primary)]' : 'text-[var(--warning)]')}>
            {price ? formatPrice(price, form.draft.currency) : 'بلا سعر'}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={() => form.removeOption(option.key)}
        aria-label={`حذف ${children}`}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--error-surface)] hover:text-[var(--error)] active:scale-95"
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function ComparePriceField({ form, option }: OptionProps) {
  return (
    <AmountField
      label="السعر قبل الخصم"
      value={option.compareAt}
      onChange={(compareAt) => form.changeOption(option.key, { compareAt })}
      error={form.errors?.options[option.key]?.compareAt}
      suffix={currencyLabels[form.draft.currency]}
    />
  );
}

function StockFields({ form, option }: OptionProps) {
  return (
    <div className="@container">
      <div className="grid grid-cols-1 items-end gap-3 @sm:grid-cols-2">
        {option.trackQuantity && (
          <AmountField
            label="الكمية"
            value={option.stockQty}
            onChange={(stockQty) => form.changeOption(option.key, { stockQty })}
            error={form.errors?.options[option.key]?.stockQty}
            decimals={false}
          />
        )}
        <ToggleTile
          title="متوفر دائماً"
          checked={!option.trackQuantity}
          onChange={(always) => form.changeOption(option.key, { trackQuantity: !always })}
          className="py-2"
        />
      </div>
    </div>
  );
}

function UnitFields({ form, option }: OptionProps) {
  const { index, labels, error, retry } = useTrendsyReference();
  const errors = form.errors?.options[option.key];
  const { unit } = option;
  return (
    <div>
      <FieldPair>
        <SelectField
          label="وحدة البيع"
          value={unit}
          onChange={(e) => form.changeOption(option.key, { unit: e.target.value })}
          error={errors?.unit}
        >
          <option value="">بلا وحدة</option>
          {index?.unitChoices(unit).map((u) => (
            <option key={u.code} value={u.code}>
              {u.nameAr}
            </option>
          ))}
          {!index && unit && <option value={unit}>{labels.unitSymbol(unit)}</option>}
        </SelectField>
        <AmountField
          label="الكمية في الوحدة"
          value={option.unitValue}
          onChange={(unitValue) => form.changeOption(option.key, { unitValue })}
          error={errors?.unitValue}
          suffix={unit ? labels.unitSymbol(unit) : undefined}
        />
      </FieldPair>
      {error && <ReferenceRetry error={error} onRetry={retry} />}
    </div>
  );
}
