'use client';

import { useId } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { Button, EmptyState, Spinner } from '@/components/ui/controls';
import { cn } from '@/lib/utils';

export function Swatch({ color }: { color: string }) {
  return (
    <span
      className="h-3.5 w-3.5 shrink-0 rounded-full border border-[var(--border-light)]"
      style={{ background: color }}
      aria-hidden="true"
    />
  );
}

/**
 * ملصق ورسالة بشكل حقول components/ui/fields، لحقل ليس عنصر إدخال وحيداً:
 * أزرار اختيار، أو زر يفتح نافذة، أو رقم مع وحدته.
 */
export function FieldBlock({
  label,
  htmlFor,
  required,
  error,
  warning,
  children,
}: {
  label: string;
  /** معرّف عنصر الإدخال إن وُجد؛ بدونه يصبح الملصق عنوان مجموعة. */
  htmlFor?: string;
  required?: boolean;
  error?: string | null;
  /** تنبيه لا يمنع الحفظ. */
  warning?: string | null;
  children: React.ReactNode;
}) {
  const id = useId();
  const Label = htmlFor ? 'label' : 'p';
  const message = error || warning;
  return (
    <div
      role={htmlFor ? undefined : 'group'}
      aria-labelledby={htmlFor ? undefined : id}
      className="min-w-0 space-y-1.5"
    >
      <Label id={id} htmlFor={htmlFor} className="block ps-0.5 text-[12px] font-semibold text-[var(--text-secondary)]">
        {label}
        {required && <span className="ms-0.5 text-[var(--error)]">*</span>}
      </Label>
      {children}
      {message && (
        <p
          id={htmlFor && `${htmlFor}-msg`}
          className={cn('text-[11px] font-medium', error ? 'text-[var(--error)]' : 'text-[var(--warning)]')}
        >
          {message}
        </p>
      )}
    </div>
  );
}

/** زر دائري صغير لإزالة قيمة. */
function ClearButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="me-1.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-variant)] hover:text-[var(--text)] active:scale-90"
    >
      <X className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

/** صندوق بشكل حقول الإدخال يفتح نافذة الاختيار، ومعه زر مسح ما دام فيه اختيار. */
function PickerBox({
  text,
  placeholder,
  color,
  onOpen,
  children,
}: {
  text?: string;
  placeholder: string;
  color?: string;
  onOpen: () => void;
  /** زر المسح. */
  children?: React.ReactNode;
}) {
  return (
    <div className="field flex items-center rounded-[12px]">
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        className="flex min-w-0 flex-1 items-center gap-2 rounded-[12px] px-3 py-2.5 text-start text-[13px] focus-visible:shadow-none"
      >
        {color && <Swatch color={color} />}
        <bdi className={cn('min-w-0 flex-1 break-words', text ? 'text-[var(--text)]' : 'text-[var(--text-muted)]')}>
          {text || placeholder}
        </bdi>
        {!text && <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />}
      </button>
      {children}
    </div>
  );
}

/** حقل اختيار واحد، أو اختيار متعدد قصير يُعرض في سطر («قطن، حرير»). */
export function PickerField({
  label,
  required,
  warning,
  text,
  placeholder,
  color,
  onOpen,
  onClear,
}: {
  label: string;
  required?: boolean;
  warning?: string | null;
  /** نص المختار؛ فارغ = لم يُختر شيء. */
  text: string;
  placeholder: string;
  color?: string;
  onOpen: () => void;
  onClear: () => void;
}) {
  return (
    <FieldBlock label={label} required={required} warning={warning}>
      <PickerBox text={text} placeholder={placeholder} color={color} onOpen={onOpen}>
        {text && <ClearButton label={`مسح ${label}`} onClick={onClear} />}
      </PickerBox>
    </FieldBlock>
  );
}

/** حقل اختيار متعدد يعرض كل مختار في سطر يمكن حذفه وحده. */
export function PickedListField({
  label,
  placeholder,
  items,
  onOpen,
  onRemove,
}: {
  label: string;
  placeholder: string;
  items: { id: string; text: string }[];
  onOpen: () => void;
  onRemove: (id: string) => void;
}) {
  return (
    <FieldBlock label={label}>
      <PickerBox placeholder={placeholder} onOpen={onOpen} />
      {items.map((item) => (
        <div
          key={item.id}
          className="flex items-center rounded-[12px] bg-[var(--primary-surface)] text-[var(--primary-dark)] dark:text-[var(--accent-text)]"
        >
          <span className="min-w-0 flex-1 break-words px-3 py-2 text-[12px] font-semibold">{item.text}</span>
          <ClearButton label={`إزالة ${item.text}`} onClick={() => onRemove(item.id)} />
        </div>
      ))}
    </FieldBlock>
  );
}

/** تحت حقل محفوظ لا يظهر اسمه لأن المراجع لم تصل: السبب وإعادة المحاولة. */
export function ReferenceRetry({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[11px] text-[var(--warning)]">
      {error}
      <button type="button" onClick={onRetry} className="font-semibold text-[var(--primary)] hover:underline">
        إعادة المحاولة
      </button>
    </p>
  );
}

/** مكان القائمة حين لا توجد مراجع ترندسي بعد: تحميل، أو خطأ مع إعادة المحاولة. */
export function ReferenceStatus({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  if (!error) {
    return (
      <div className="flex justify-center py-12">
        <Spinner size={26} />
      </div>
    );
  }
  return (
    <EmptyState
      title={error}
      action={
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          إعادة المحاولة
        </Button>
      }
    />
  );
}
