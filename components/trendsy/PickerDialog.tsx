'use client';

import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/controls';
import { SearchField } from '@/components/ui/fields';
import { Modal } from '@/components/ui/modals';
import { cn } from '@/lib/utils';
import { Swatch } from './FieldParts';

export interface PickerRow {
  id: string;
  label: string;
  detail?: string;
  /** «#RRGGBB» */
  color?: string;
}

export interface PickerGroup {
  id: string;
  title?: string;
  rows: PickerRow[];
}

/**
 * نافذة اختيار من قائمة طويلة مع بحث (تصنيف، ماركة، لون...).
 * لوحة المفاتيح: الأسهم تنقل بين البحث والصفوف، وEnter يختار.
 * تُركَّب عند الفتح وتُزال عند الإغلاق، فيبدأ البحث فارغاً كل مرة.
 */
export function PickerDialog({
  title,
  note,
  searchLabel,
  groups,
  selected,
  onChange,
  onClose,
  multiple = false,
  max,
  status,
}: {
  title: string;
  note?: string;
  searchLabel: string;
  /** الصفوف المطابقة لنص البحث. */
  groups: (search: string) => PickerGroup[];
  selected: string[];
  /** الاختيار الواحد يصل فور النقر، والمتعدد عند «تم» وحده؛ الإغلاق بغيره لا يغيّر شيئاً. */
  onChange: (ids: string[]) => void;
  onClose: () => void;
  multiple?: boolean;
  max?: number;
  /** يحلّ محل القائمة (تحميل أو خطأ). */
  status?: React.ReactNode;
}) {
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState(selected);
  const bodyRef = useRef<HTMLDivElement>(null);
  const idPrefix = useId();

  const moveFocus = (e: React.KeyboardEvent) => {
    const input = bodyRef.current?.querySelector('input');
    const fromSearch = e.target === input;
    const step = e.key === 'ArrowDown' || (fromSearch && e.key === 'Enter') ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const rows = [...(bodyRef.current?.querySelectorAll<HTMLElement>('[data-row]:not(:disabled)') ?? [])];
    const from = rows.indexOf(e.target as HTMLElement);
    if (from === 0 && step === -1) input?.focus();
    else rows[from + step]?.focus();
  };

  const finish = (ids: string[]) => {
    onChange(ids);
    onClose();
  };
  const pick = (id: string) => {
    if (!multiple) finish([id]);
    else setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
  };

  const full = max !== undefined && picked.length >= max;
  const shown = status ? [] : groups(search);

  // في body لا مكانها: حركة البطاقات (transform) تحبس النوافذ الثابتة داخلها
  return createPortal(
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        multiple && (
          <Button type="button" onClick={() => finish(picked)} className="w-full sm:w-auto">
            {max === undefined ? `تم (${picked.length})` : `تم (${picked.length} / ${max})`}
          </Button>
        )
      }
    >
      <div ref={bodyRef} onKeyDown={moveFocus}>
        <div className="sticky -top-4 z-10 -mx-5 -mt-4 bg-[var(--surface-raised)] px-5 pb-3 pt-4">
          <SearchField value={search} onChange={setSearch} placeholder={searchLabel} />
          {note && <p className="mt-2 text-[11px] text-[var(--text-secondary)]">{note}</p>}
        </div>
        {/* ارتفاع ثابت حتى لا تقفز النافذة مع كل حرف */}
        <div className="min-h-[45vh] space-y-4">
          {status}
          {!status && shown.length === 0 && (
            <p className="py-10 text-center text-[13px] text-[var(--text-secondary)]">لا توجد نتائج مطابقة</p>
          )}
          {shown.map((group) => (
            <div
              key={group.id}
              role="group"
              aria-labelledby={group.title ? `${idPrefix}${group.id}` : undefined}
              aria-label={group.title ? undefined : title}
            >
              {group.title && (
                <h4 id={`${idPrefix}${group.id}`} className="mb-1 px-3 text-[12px] font-bold text-[var(--text-secondary)]">
                  {group.title}
                </h4>
              )}
              {group.rows.map((row) => {
                const on = picked.includes(row.id);
                return (
                  <button
                    key={row.id}
                    type="button"
                    data-row
                    aria-pressed={on}
                    disabled={multiple && full && !on}
                    onClick={() => pick(row.id)}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-start text-[var(--text)] hover:bg-[var(--surface-variant)] disabled:pointer-events-none disabled:opacity-45',
                      on && 'bg-[var(--primary-surface-light)] text-[var(--primary)] hover:bg-[var(--primary-surface-light)]',
                    )}
                  >
                    {row.color && <Swatch color={row.color} />}
                    <span className="min-w-0 flex-1 break-words">
                      <bdi className="block text-[13px] font-semibold">{row.label}</bdi>
                      {row.detail && <span className="mt-0.5 block text-[11px] text-[var(--text-secondary)]">{row.detail}</span>}
                    </span>
                    {on && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </Modal>,
    document.body,
  );
}
