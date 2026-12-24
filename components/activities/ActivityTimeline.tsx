'use client';

import { Fragment, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { eventsText, getTimeline } from '@/lib/data/activities';
import { toastError } from '@/lib/toast';
import type { ActivityAction, ActivityEntityType, ActivityEvent } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Button, CenteredSpinner, EmptyState } from '@/components/ui/controls';
import { LoadError } from '@/components/accounts/AccountParts';
import FilterPills from '@/components/accounts/FilterPills';
import { useLoad } from '@/components/accounts/useLoad';
import { EventRow } from './ActivityParts';
import { dayLabel } from './period';
import type { PeriodState } from './PeriodFilter';

const PAGE = 20;

const ENTITY_FILTERS: { value: ActivityEntityType | 'all'; label: string }[] = [
  { value: 'all', label: 'الكل' },
  { value: 'store', label: 'متاجر' },
  { value: 'branch', label: 'فروع' },
  { value: 'product', label: 'منتجات' },
];

const ACTION_FILTERS: { value: ActivityAction | 'all'; label: string }[] = [
  { value: 'all', label: 'الكل' },
  { value: 'created', label: 'إضافة' },
  { value: 'updated', label: 'تعديل' },
  { value: 'deleted', label: 'حذف' },
];

interface OlderEvents {
  /** نتيجة الصفحة الأولى التي تتبعها؛ تتغيّر مع كل فترة أو مرشح فتسقط هذه الصفحات. */
  first: ActivityEvent[];
  events: ActivityEvent[];
  hasMore: boolean;
  loading: boolean;
}

/** سجل النشاط: مرشحا النوع والإجراء يعملان معاً، ويبقيان عند تغيير الفترة. */
export default function ActivityTimeline({
  actorId,
  period,
  onOpen,
}: {
  actorId: string;
  period: PeriodState;
  onOpen: (event: ActivityEvent) => void;
}) {
  const [entity, setEntity] = useState<ActivityEntityType | 'all'>('all');
  const [action, setAction] = useState<ActivityAction | 'all'>('all');

  const fetchPage = (fromRow: number) =>
    getTimeline({
      actorId,
      ...period.range,
      filter: {
        entityType: entity === 'all' ? undefined : entity,
        action: action === 'all' ? undefined : action,
      },
      fromRow,
      limit: PAGE,
    });

  const { data: first, loading, error, reload } = useLoad<ActivityEvent[]>(
    [actorId, period.id, entity, action].join('|'),
    (apply) => fetchPage(0).then(apply),
    'تعذّر تحميل سجل النشاطات',
  );
  const [olderState, setOlder] = useState<OlderEvents | null>(null);
  const older = olderState?.first === first ? olderState : null;
  const events = [...(first ?? []), ...(older?.events ?? [])];
  const hasMore = older ? older.hasMore : first?.length === PAGE;
  const filtered = entity !== 'all' || action !== 'all';

  const loadMore = async () => {
    if (!first) return;
    const pages = { first, events: older?.events ?? [], hasMore: true };
    // الرد يُضاف فقط إن بقي السجل على الفترة والمرشحين نفسيهما
    const settle = (next: Omit<OlderEvents, 'first'>) =>
      setOlder((current) => (current?.first === first ? { ...next, first } : current));
    setOlder({ ...pages, loading: true });
    try {
      const more = await fetchPage(events.length);
      settle({ events: [...pages.events, ...more], hasMore: more.length === PAGE, loading: false });
    } catch (e) {
      settle({ ...pages, loading: false });
      toastError(typeof e === 'string' ? e : 'تعذّر تحميل المزيد');
    }
  };

  return (
    <section>
      <div className="flex items-center justify-between gap-2 mb-2">
        <h3 className="text-[13px] font-bold text-[var(--text)]">سجل النشاطات</h3>
        <span className="text-[11px] text-[var(--text-muted)]">
          {!loading && !error && `المعروض: ${eventsText(events.length)} • `}اضغط على الحدث لتفاصيله
        </span>
      </div>
      <div className="space-y-2 mb-3">
        <LabelledPills label="النوع" options={ENTITY_FILTERS} value={entity} onChange={setEntity} />
        <LabelledPills label="الإجراء" options={ACTION_FILTERS} value={action} onChange={setAction} />
      </div>

      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : loading && events.length === 0 ? (
        <CenteredSpinner />
      ) : events.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="w-6 h-6" />}
          title={filtered ? 'لا نتائج مطابقة' : 'لا توجد نشاطات'}
          subtitle={
            filtered ? 'لا توجد نشاطات مطابقة للفلاتر المحددة' : 'لم يسجل المستخدم أي أحداث في هذه الفترة'
          }
        />
      ) : (
        <div aria-busy={loading} className={cn('space-y-2 transition-opacity', loading && 'opacity-60')}>
          {events.map((event, i) => {
            const day = dayLabel(event.eventAt);
            return (
              <Fragment key={event.id}>
                {(i === 0 || day !== dayLabel(events[i - 1].eventAt)) && (
                  <h4 className="pt-1.5 text-[12px] font-bold text-[var(--text-secondary)]">{day}</h4>
                )}
                <EventRow event={event} onOpen={onOpen} />
              </Fragment>
            );
          })}
          {hasMore && (
            <div className="text-center pt-1">
              <Button variant="outline" size="sm" onClick={loadMore} loading={older?.loading} disabled={loading}>
                تحميل المزيد
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function LabelledPills<T extends string>(props: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-semibold text-[var(--text-secondary)] me-1">{props.label}:</span>
      <FilterPills {...props} small className="flex-wrap" />
    </div>
  );
}
