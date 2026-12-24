'use client';

import { useId, useState } from 'react';
import { Button, Toggle } from '@/components/ui/controls';
import { TextField } from '@/components/ui/fields';
import { numericInput } from '@/lib/format';
import { matchesSearch, type FormField } from '@/lib/trendsy/reference';
import { findValue, setValue, valueError, valueText } from '@/lib/trendsy/values';
import type { AttributeValue, TrendsyAttribute, TrendsyAttributeOption, TrendsyCategory, TrendsyFieldLevel } from '@/lib/types';
import { useTrendsyReference } from '@/lib/useTrendsyReference';
import { cn } from '@/lib/utils';
import { FieldBlock, PickerField, Swatch } from './FieldParts';
import { PickerDialog } from './PickerDialog';

/** حتى هذا العدد تظهر الخيارات أزراراً، وفوقه نافذة مع بحث. */
const PLAIN_CHOICES = 8;
/** حقول المنتج التي تظهر قبل «عرض كل التفاصيل». */
const FIRST_FIELDS = 6;

/** خيارات الخاصية، تسبقها الرموز المحفوظة التي ليست منها: تظهر برمزها ويمكن إبقاؤها أو إزالتها. */
export function attributeChoices(attribute: TrendsyAttribute, selected: string[]): TrendsyAttributeOption[] {
  const unknown = selected.filter((code) => !attribute.options.some((o) => o.code === code));
  return [...unknown.map((code) => ({ code, label: code })), ...attribute.options];
}

/** كم حقلاً يظهر قبل التوسيع: الستة الأولى، وكل الإلزامية، وكل ما فيه خطأ يمنع الحفظ. */
export function visibleFieldCount(fields: FormField[], values: AttributeValue[]): number {
  const needed = fields.map((field) => {
    const value = findValue(values, field.code);
    return field.required || (!!value && !!valueError(value));
  });
  return Math.min(fields.length, Math.max(FIRST_FIELDS, needed.lastIndexOf(true) + 1));
}

/** رقم أثناء الكتابة. الإشارة السالبة تبقى: حذفها بصمت يغيّر القيمة. */
export function attributeNumberInput(text: string): string {
  return (text.trim().startsWith('-') ? '-' : '') + numericInput(text);
}

/**
 * حقول التصنيف في مستوى واحد: خصائص المنتج، أو قيم صنف واحد. لا يعرض شيئاً لتصنيف بلا حقول.
 * القيم التي ليست من حقول التصنيف تبقى في القائمة كما هي، وأخطاء القيم تظهر على حقولها مباشرة.
 */
export function AttributeFields({
  category,
  level,
  values,
  onChange,
}: {
  category?: TrendsyCategory;
  level: TrendsyFieldLevel;
  values: AttributeValue[];
  onChange: (values: AttributeValue[]) => void;
}) {
  const { index } = useTrendsyReference();
  /** التصنيف الذي وُسّعت حقوله: تغيير التصنيف يعيد القائمة مطوية. */
  const [expandedId, setExpandedId] = useState<string>();
  const fields = index?.formFields(category, level) ?? [];
  if (fields.length === 0) return null;

  const expanded = expandedId === category?.id || level === 'variant';
  const visible = expanded ? fields.length : visibleFieldCount(fields, values);
  // حقل كشفه خطأ يبقى ظاهراً بعد إصلاحه: إخفاؤه يقطع الكتابة فيه
  if (!expanded && visible > visibleFieldCount(fields, [])) setExpandedId(category?.id);
  return (
    // عمودان بحسب عرض البطاقة لا الشاشة: النموذج قد يكون داخل نافذة ضيقة
    <div className="@container">
      <div className="grid grid-cols-1 items-start gap-4 @lg:grid-cols-2">
        {fields.slice(0, visible).map((field) => (
          <AttributeField
            key={field.code}
            field={field}
            value={findValue(values, field.code)}
            onChange={(value) => onChange(setValue(values, value))}
          />
        ))}
      </div>
      {visible < fields.length && (
        <Button type="button" variant="outline" size="sm" className="mt-4 w-full" onClick={() => setExpandedId(category?.id)}>
          عرض كل التفاصيل ({fields.length})
        </Button>
      )}
    </div>
  );
}

/** نص القيمة المكتوبة، حتى لو تغيّر نوع الخاصية في ترندسي بعد حفظها. */
const typedText = (value?: AttributeValue) => value?.number ?? value?.text ?? '';

interface AttributeFieldProps {
  field: FormField;
  value?: AttributeValue;
  onChange: (value: AttributeValue) => void;
}

function AttributeField(props: AttributeFieldProps) {
  const { field, value, onChange } = props;
  const { code, labelAr, type } = field.attribute;
  switch (type) {
    case 'select':
    case 'multi_select':
      return <ChoiceField {...props} />;
    case 'number':
      return <NumberField {...props} />;
    case 'text':
      return (
        <TextField
          label={labelAr}
          required={field.required}
          value={typedText(value)}
          onChange={(e) => onChange({ code, text: e.target.value })}
          error={value && valueError(value)}
        />
      );
    case 'boolean':
      return (
        <label className="card flex cursor-pointer items-center justify-between gap-3 rounded-[12px] px-3.5 py-3 text-[13px] font-semibold text-[var(--text)]">
          <span>
            {labelAr}
            {field.required && <span className="ms-0.5 text-[var(--error)]">*</span>}
          </span>
          <Toggle checked={value?.boolean ?? false} onChange={(boolean) => onChange({ code, boolean })} />
        </label>
      );
  }
}

function ChoiceField({ field, value, onChange }: AttributeFieldProps) {
  const { labels } = useTrendsyReference();
  const [open, setOpen] = useState(false);
  const { attribute, required } = field;
  const multiple = attribute.type === 'multi_select';
  const selected = value?.optionCodes ?? [];
  const choices = attributeChoices(attribute, selected);
  const select = (optionCodes: string[]) => onChange({ code: attribute.code, optionCodes });

  if (attribute.options.length <= PLAIN_CHOICES) {
    const toggle = (code: string) =>
      select(selected.includes(code) ? selected.filter((c) => c !== code) : multiple ? [...selected, code] : [code]);
    return (
      <FieldBlock label={attribute.labelAr} required={required}>
        <div className="flex flex-wrap gap-1.5">
          {choices.map((option) => {
            const on = selected.includes(option.code);
            return (
              <button
                key={option.code}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(option.code)}
                className={cn('pill max-w-full whitespace-normal', on && 'pill-on')}
              >
                {option.color && <Swatch color={option.color} />}
                <bdi>{option.label}</bdi>
              </button>
            );
          })}
        </div>
      </FieldBlock>
    );
  }

  return (
    <>
      <PickerField
        label={attribute.labelAr}
        required={required}
        text={value ? valueText(value, labels) : ''}
        placeholder="اختر"
        color={selected.length === 1 ? choices.find((o) => o.code === selected[0])?.color : undefined}
        onOpen={() => setOpen(true)}
        onClear={() => select([])}
      />
      {open && (
        <PickerDialog
          title={attribute.labelAr}
          searchLabel="ابحث في الخيارات"
          // الرمز مع الاسم: «zara» يجد «زارا»
          groups={(search) => {
            const rows = choices
              .filter((o) => matchesSearch(search, o.label, o.code))
              .map((o) => ({ id: o.code, label: o.label, color: o.color }));
            return rows.length > 0 ? [{ id: attribute.code, rows }] : [];
          }}
          selected={selected}
          onChange={select}
          onClose={() => setOpen(false)}
          multiple={multiple}
        />
      )}
    </>
  );
}

function NumberField({ field, value, onChange }: AttributeFieldProps) {
  const { labels } = useTrendsyReference();
  const id = useId();
  const { code, labelAr, unit } = field.attribute;
  const error = value && valueError(value);
  return (
    <FieldBlock label={labelAr} htmlFor={id} required={field.required} error={error}>
      <div className={cn('field flex items-center rounded-[12px]', error && 'border-[var(--error)]')} dir="ltr">
        <input
          id={id}
          inputMode="decimal"
          value={typedText(value)}
          onChange={(e) => onChange({ code, number: attributeNumberInput(e.target.value) })}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-msg` : undefined}
          className="min-w-0 flex-1 rounded-[12px] bg-transparent px-3 py-2.5 text-[13px] text-[var(--text)] focus-visible:shadow-none"
        />
        {unit && (
          <span className="shrink-0 pe-3 text-[12px] text-[var(--text-secondary)]">
            <bdi>{labels.unitSymbol(unit)}</bdi>
          </span>
        )}
      </div>
    </FieldBlock>
  );
}
