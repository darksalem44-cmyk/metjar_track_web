import { PenLine, PlusCircle, Trash2 } from 'lucide-react';
import { Chip } from '@/components/ui/controls';
import { actionLabel, entityLabel, eventBriefDetail, eventName, eventVerb } from '@/lib/data/activities';
import { formatNumber } from '@/lib/format';
import type { ActionSums } from '@/lib/trends';
import type { ActivityAction, ActivityEvent } from '@/lib/types';
import { cn, relativeTime } from '@/lib/utils';

const actionTones = { created: 'success', updated: 'primary', deleted: 'error' } as const;
const actionIcons = { created: PlusCircle, updated: PenLine, deleted: Trash2 } as const;

const statTones = {
  total: 'text-[var(--primary)]',
  created: 'text-[var(--green)]',
  updated: 'text-[var(--text)]',
  deleted: 'text-[var(--error)]',
} as const;

/** أربع بطاقات: الإجمالي ثم الإضافات والتعديلات والحذف. */
export function ActionTotals({
  counts,
  className,
}: {
  counts: ActionSums;
  className?: string;
}) {
  const tiles: [keyof ActionSums, string][] = [
    ['total', 'إجمالي الأحداث'],
    ['created', 'إضافات'],
    ['updated', 'تعديلات'],
    ['deleted', 'حذف'],
  ];
  return (
    <div className={cn('grid grid-cols-2 sm:grid-cols-4 gap-2.5', className)}>
      {tiles.map(([key, label]) => (
        <div key={key} className="card p-3 text-center">
          <p className={cn('text-[20px] font-bold leading-none tnum', statTones[key])}>{formatNumber(counts[key])}</p>
          <p className="text-[10.5px] text-[var(--text-secondary)] mt-1.5">{label}</p>
        </div>
      ))}
    </div>
  );
}

/** الشارات المختصرة +إضافة ~تعديل ✕حذف. علامة الاتجاه تُبقي الإشارة قبل رقمها في النص العربي. */
export function ActionCounts({ counts }: { counts: Record<ActivityAction, number> }) {
  return (
    <div className="flex items-center gap-1 flex-wrap">
      <Chip tone="success" label={`\u200e+${counts.created}`} />
      <Chip tone="primary" label={`\u200e~${counts.updated}`} />
      {counts.deleted > 0 && <Chip tone="error" label={`\u200e✕${counts.deleted}`} />}
    </div>
  );
}

/** حدث واحد في سجل النشاط: ما حصل، وأهم تفصيل فيه، ومتى. */
export function EventRow({ event, onOpen }: { event: ActivityEvent; onOpen: (event: ActivityEvent) => void }) {
  const Icon = actionIcons[event.action] ?? PenLine;
  const brief = eventBriefDetail(event.details, event.entityType);
  const name = eventName(event);
  return (
    <button
      type="button"
      onClick={() => onOpen(event)}
      className="w-full text-start flex items-start gap-3 card card-hover p-3.5"
    >
      <span className="w-9 h-9 rounded-xl bg-[var(--primary-surface-light)] text-[var(--primary)] grid place-items-center shrink-0">
        <Icon className="w-4 h-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold text-[var(--text)] break-words">
          {eventVerb(event)}{' '}
          <span className="font-normal text-[var(--text-secondary)]">{entityLabel(event.entityType)}</span>
          {name && ` «${name}»`}
        </span>
        {brief && <span className="block text-[11px] text-[var(--text-secondary)] mt-0.5 break-words">{brief}</span>}
        <span className="block text-[11px] text-[var(--text-muted)] mt-0.5">{relativeTime(event.eventAt)}</span>
      </span>
      <Chip tone={actionTones[event.action]} label={actionLabel(event.action)} />
    </button>
  );
}

/** رأس قسم مع أيقونة وتلميح. */
export function SectionTitle({ icon, title, hint }: { icon: React.ReactNode; title: string; hint?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2 mb-2">
      <h3 className="text-[13px] font-bold text-[var(--text)] flex items-center gap-1.5">
        {icon}
        {title}
      </h3>
      {hint && <span className="text-[10.5px] text-[var(--text-muted)]">{hint}</span>}
    </div>
  );
}
