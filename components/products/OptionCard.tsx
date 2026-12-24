'use client';

import { memo, useState } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
import { AttributeFields } from '@/components/trendsy/AttributeFields';
import { ReferenceRetry } from '@/components/trendsy/FieldParts';
import { SelectField, TextField } from '@/components/ui/fields';
import { currencyLabels } from '@/lib/constants';
import { formatPrice, normalizeDigits, parseNumber } from '@/lib/format';
import { draftToOption, NAME_MAX, type OptionDraft } from '@/lib/trendsy/draft';
import type { CurrencyCode, TrendsyCategory } from '@/lib/types';
import { optionTitle } from '@/lib/trendsy/options';
import { useTrendsyReference } from '@/lib/useTrendsyReference';
import { cn } from '@/lib/utils';
import { AmountField, FieldPair, PriceField, ToggleTile, type OptionFieldProps } from './ProductFields';

interface OptionCardProps extends Omit<OptionFieldProps, 'onChange'> {
  position: number;
  /** معه أصناف أخرى. */
  many: boolean;
  category?: TrendsyCategory;
  /** محاولات حفظ أوقفتها أخطاء. */
  rejectedSaves: number;
  onChange: (key: string, patch: Partial<OptionDraft>) => void;
  onRemove: (key: string) => void;
}

/** أخطاء الأصناف كائنات جديدة مع كل حرف، فتُقارن بمحتواها. */
const unchanged = ({ errors: before, ...previous }: OptionCardProps, { errors, ...next }: OptionCardProps) =>
  (Object.keys(next) as (keyof typeof next)[]).every((name) => previous[name] === next[name]) &&
  JSON.stringify(before) === JSON.stringify(errors);

/** صنف واحد من «الأصناف والأسعار». صنف وحيد يظهر بلا عنوان ولا إطار. منتج بمئة صنف لا تُرسم بطاقاته كلها مع كل حرف. */
export default memo(function OptionCard({
  option,
  position,
  many,
  category,
  currency,
  errors,
  rejectedSaves,
  onChange,
  onRemove,
}: OptionCardProps) {
  const { index, labels } = useTrendsyReference();
  const [named, setNamed] = useState(option.name !== '');
  const [collapsed, setCollapsed] = useState(false);
  // حفظ مرفوض يفتح البطاقة التي فيها خطأ: لا يُمنع الحفظ بسبب لا يراه المستخدم. وتبقى مفتوحة بعد
  // زوال الخطأ، فإغلاقها عندها يقطع الكتابة في منتصف الرقم
  const [seenRejections, setSeenRejections] = useState(rejectedSaves);
  if (seenRejections !== rejectedSaves) {
    setSeenRejections(rejectedSaves);
    if (errors) setCollapsed(false);
  }
  const open = !many || !collapsed;
  // اسم مكتوب لا يختفي حقله حين يصير للتصنيف حقول صنف، ولا أثناء إعادة كتابته
  const showName = many || named || !index?.formFields(category, 'variant').length;
  const change = (patch: Partial<OptionDraft>) => onChange(option.key, patch);
  const fields: OptionFieldProps = { option, currency, errors, onChange: change };

  return (
    <div
      className={cn(
        many && 'rounded-[14px] border border-[var(--border-light)] p-3.5',
        (errors?.option || (errors && !open)) && 'border-[var(--error)]',
      )}
    >
      {many && (
        <OptionHeader
          title={optionTitle(draftToOption(option), position, labels)}
          price={option.price}
          currency={currency}
          open={open}
          onToggle={() => setCollapsed(!collapsed)}
          onRemove={() => onRemove(option.key)}
        />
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
            <PriceField {...fields} />
            <ComparePriceField {...fields} />
          </FieldPair>
          <StockFields {...fields} />
          <TextField
            label="الباركود / رمز المنتج"
            value={option.sku}
            onChange={(e) => change({ sku: normalizeDigits(e.target.value) })}
            error={errors?.sku}
            dir="ltr"
          />
          <UnitFields {...fields} />
        </div>
      )}
    </div>
  );
}, unchanged);

function OptionHeader({
  title,
  price: typedPrice,
  currency,
  open,
  onToggle,
  onRemove,
}: {
  title: string;
  price: string;
  currency: CurrencyCode;
  open: boolean;
  onToggle: () => void;
  onRemove: () => void;
}) {
  const price = parseNumber(typedPrice);
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-start">
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-[var(--text-muted)]', !open && 'rotate-90')} aria-hidden="true" />
        <bdi className="min-w-0 flex-1 break-words text-[13px] font-bold text-[var(--text)]">{title}</bdi>
        {!open && (
          <span className={cn('shrink-0 text-[12px] font-semibold', price ? 'text-[var(--primary)]' : 'text-[var(--warning)]')}>
            {price ? formatPrice(price, currency) : 'بلا سعر'}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`حذف ${title}`}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--error-surface)] hover:text-[var(--error)] active:scale-95"
      >
        <Trash2 className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function ComparePriceField({ option, currency, errors, onChange }: OptionFieldProps) {
  return (
    <AmountField
      label="السعر قبل الخصم"
      value={option.compareAt}
      onChange={(compareAt) => onChange({ compareAt })}
      error={errors?.compareAt}
      suffix={currencyLabels[currency]}
    />
  );
}

function StockFields({ option, errors, onChange }: OptionFieldProps) {
  return (
    <div className="@container">
      <div className="grid grid-cols-1 items-end gap-3 @sm:grid-cols-2">
        {option.trackQuantity && (
          <AmountField
            label="الكمية"
            value={option.stockQty}
            onChange={(stockQty) => onChange({ stockQty })}
            error={errors?.stockQty}
            decimals={false}
          />
        )}
        <ToggleTile
          title="متوفر دائماً"
          checked={!option.trackQuantity}
          onChange={(always) => onChange({ trackQuantity: !always })}
          className="py-2"
        />
      </div>
    </div>
  );
}

function UnitFields({ option, errors, onChange }: OptionFieldProps) {
  const { index, labels, error, retry } = useTrendsyReference();
  const { unit } = option;
  return (
    <div>
      <FieldPair>
        <SelectField
          label="وحدة البيع"
          value={unit}
          onChange={(e) => onChange({ unit: e.target.value })}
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
          onChange={(unitValue) => onChange({ unitValue })}
          error={errors?.unitValue}
          suffix={unit ? labels.unitSymbol(unit) : undefined}
        />
      </FieldPair>
      {error && <ReferenceRetry error={error} onRetry={retry} />}
    </div>
  );
}
