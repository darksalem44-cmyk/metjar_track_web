'use client';

import { useMemo, useState } from 'react';
import { useRouter } from '@/components/RouterContext';
import {
  eventDetailFields,
  eventName,
  eventPhrase,
  eventsText,
  getActorDaily,
  getTimeline,
  type ActorDay,
} from '@/lib/data/activities';
import type { ActivityEvent, UserRole } from '@/lib/types';
import { formatNumber } from '@/lib/format';
import { sumActions } from '@/lib/trends';
import { formatDateTime } from '@/lib/utils';
import { Box, CalendarDays, Clock, History, Split, Store as StoreIcon } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { CenteredSpinner, PageHeader } from '@/components/ui/controls';
import { Modal } from '@/components/ui/modals';
import { accountRoleLabels } from '@/components/accounts/accountFilters';
import { LoadError } from '@/components/accounts/AccountParts';
import { useLoad } from '@/components/accounts/useLoad';
import { ActionTotals, EventRow, SectionTitle } from './ActivityParts';
import ActivityTimeline from './ActivityTimeline';
import { AXIS_LINE, AXIS_TICK, CHART_MARGIN, TOOLTIP_CURSOR, TOOLTIP_STYLE } from './chartStyle';
import type { PeriodSelection } from './period';
import PeriodFilter, { usePeriod } from './PeriodFilter';

const BARS = [
  { key: 'created', name: 'إضافة', color: 'var(--green)' },
  { key: 'updated', name: 'تعديل', color: 'var(--primary)' },
  { key: 'deleted', name: 'حذف', color: 'var(--error)' },
] as const;

export default function UserReport({
  actorId,
  role,
  actorName,
  actorEmail,
  openingPeriod,
}: {
  actorId: string;
  role: UserRole | string;
  actorName: string;
  actorEmail: string;
  /** فترة القائمة التي فُتح منها التقرير: العدد فيها هو ما يشرحه. */
  openingPeriod?: PeriodSelection;
}) {
  const router = useRouter();
  const period = usePeriod(openingPeriod);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [detailEvent, setDetailEvent] = useState<ActivityEvent | null>(null);

  const report = useLoad<{ daily: ActorDay[]; lastEvent?: ActivityEvent }>(
    [actorId, period.id].join('|'),
    async (apply) => {
      // ملخص الحساب لا يصلح هنا: يعدّ أحداث دوره الحالي وحده، فتنقص أعداد من تغيّر دوره
      const [daily, [lastEvent]] = await Promise.all([
        getActorDaily({ actorId, ...period.range }),
        getTimeline({ actorId, ...period.range, limit: 1 }),
      ]);
      apply({ daily, lastEvent });
    },
    'تعذّر تحميل التقرير',
  );
  const daily = report.data?.daily;
  const lastEvent = report.data?.lastEvent;
  const totals = sumActions(daily ?? []);
  const countOf = (entity: 'stores' | 'branches' | 'products') =>
    (daily ?? []).reduce((sum, day) => sum + day[entity], 0);

  const roleLabel = accountRoleLabels[role as UserRole];

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={actorName || actorEmail || 'بدون اسم'}
        subtitle={[actorEmail, roleLabel].filter(Boolean).join(' • ')}
        onBack={() => router.pop()}
      />

      <div className="mb-4">
        <PeriodFilter period={period} />
      </div>

      {report.error ? (
        <LoadError message={report.error} onRetry={report.reload} />
      ) : report.loading || !daily ? (
        <CenteredSpinner label="جارٍ تحميل التقرير..." />
      ) : (
        <>
          {totals.total === 0 ? (
            <p className="card p-3.5 mb-5 flex items-center gap-2.5 text-[12.5px] text-[var(--text-secondary)]">
              <History className="w-4 h-4 shrink-0 text-[var(--primary)]" />
              لا يوجد نشاط لهذا الحساب في الفترة المحددة
            </p>
          ) : (
            <>
              <ActionTotals counts={totals} className="mb-2.5" />
              {lastEvent && (
                <p className="flex items-center gap-1 text-[11px] text-[var(--text-muted)] mb-2.5">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  آخر نشاط: {formatDateTime(lastEvent.eventAt)}
                </p>
              )}
              <div className="grid grid-cols-3 gap-2.5 mb-5">
                <EntityCount icon={<StoreIcon className="w-4 h-4" />} label="متاجر" value={countOf('stores')} />
                <EntityCount icon={<Split className="w-4 h-4" />} label="فروع" value={countOf('branches')} />
                <EntityCount icon={<Box className="w-4 h-4" />} label="منتجات" value={countOf('products')} />
              </div>
            </>
          )}
          <div className="card p-4 mb-6">
            <SectionTitle icon={<CalendarDays className="w-4 h-4 text-[var(--primary)]" />} title="النشاط اليومي" />
            {daily.length === 0 ? (
              <p className="text-[12px] text-[var(--text-muted)] py-6 text-center">لا توجد بيانات في هذه الفترة</p>
            ) : (
              <DailyChart daily={daily} onOpenDay={setSelectedDay} />
            )}
          </div>
        </>
      )}

      <ActivityTimeline actorId={actorId} period={period} onOpen={setDetailEvent} />

      {selectedDay && (
        <DayEvents
          key={selectedDay}
          actorId={actorId}
          day={selectedDay}
          onClose={() => setSelectedDay(null)}
          onOpen={setDetailEvent}
        />
      )}
      <Modal open={!!detailEvent} onClose={() => setDetailEvent(null)} title="تفاصيل النشاط">
        {detailEvent && <EventDetails event={detailEvent} />}
      </Modal>
    </div>
  );
}

function EntityCount({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="flex items-center gap-2 card p-3">
      <span className="text-[var(--primary)] shrink-0">{icon}</span>
      <div>
        <p className="text-[14px] font-bold text-[var(--text)] leading-none tnum">{formatNumber(value)}</p>
        <p className="text-[10px] text-[var(--text-secondary)] mt-1">{label}</p>
      </div>
    </div>
  );
}

function DailyChart({ daily, onOpenDay }: { daily: ActorDay[]; onOpenDay: (day: string) => void }) {
  const data = useMemo(
    () =>
      daily.map((d) => {
        const [, month, date] = d.day.split('-');
        return { ...d, label: `${date}/${month}` };
      }),
    [daily],
  );
  return (
    <>
      <p className="text-[11px] text-[var(--text-muted)] mb-3">اضغط على أحد الأعمدة لعرض أحداث ذلك اليوم</p>
      <ResponsiveContainer width="100%" height={230} dir="ltr">
        <BarChart data={data} margin={CHART_MARGIN} barGap={2}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
          <XAxis dataKey="label" tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} />
          <YAxis allowDecimals={false} tick={AXIS_TICK} axisLine={false} tickLine={false} />
          <Tooltip
            cursor={TOOLTIP_CURSOR}
            formatter={(value, name) => [eventsText(Number(value)), name]}
            labelFormatter={(label) => `التاريخ: ${label}`}
            contentStyle={TOOLTIP_STYLE}
          />
          {BARS.map((bar) => (
            <Bar
              key={bar.key}
              dataKey={bar.key}
              name={bar.name}
              fill={bar.color}
              radius={[4, 4, 0, 0]}
              maxBarSize={16}
              className="cursor-pointer"
              onClick={(d) => {
                if (d?.payload?.day) onOpenDay(d.payload.day);
              }}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
      <div className="flex items-center justify-center gap-5 mt-3">
        {BARS.map((bar) => (
          <span key={bar.key} className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ background: bar.color }} />
            {bar.name}
          </span>
        ))}
      </div>
    </>
  );
}

/** أحداث يوم واحد بعد الضغط على عموده. */
function DayEvents({
  actorId,
  day,
  onClose,
  onOpen,
}: {
  actorId: string;
  day: string;
  onClose: () => void;
  onOpen: (event: ActivityEvent) => void;
}) {
  const { data, error, reload } = useLoad<ActivityEvent[]>(
    day,
    (apply) => {
      const from = new Date(`${day}T00:00:00`);
      const to = new Date(from);
      to.setDate(to.getDate() + 1);
      return getTimeline({ actorId, from, to, fromRow: 0, limit: 100 }).then(apply);
    },
    'تعذّر تحميل تفاصيل اليوم',
  );
  return (
    <Modal open onClose={onClose} title={`أحداث يوم ${day.split('-').reverse().join('/')}`}>
      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : !data ? (
        <CenteredSpinner />
      ) : data.length === 0 ? (
        <p className="text-[12px] text-[var(--text-muted)] py-6 text-center">لا توجد أحداث في هذا اليوم</p>
      ) : (
        <div className="space-y-2">
          {data.map((event) => (
            <EventRow key={event.id} event={event} onOpen={onOpen} />
          ))}
        </div>
      )}
    </Modal>
  );
}

/** ورقة «تفاصيل النشاط»: النشاط والوقت والاسم وكل حقول details المعروضة. */
function EventDetails({ event }: { event: ActivityEvent }) {
  const fields = eventDetailFields(event.details, event.entityType);
  const name = eventName(event);
  return (
    <div className="space-y-2.5">
      <DetailRow label="النشاط" value={eventPhrase(event)} />
      <DetailRow label="الوقت" value={formatDateTime(event.eventAt)} />
      {name && <DetailRow label="الاسم" value={name} />}
      <div>
        <p className="text-[11px] font-bold text-[var(--text-secondary)] mb-1.5">البيانات</p>
        {fields.length === 0 ? (
          <p className="text-[12px] text-[var(--text-muted)] rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] p-3">
            لا توجد بيانات مسجّلة لهذا الحدث
          </p>
        ) : (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] p-3 space-y-1.5 max-h-[45vh] overflow-y-auto">
            {fields.map((field) => (
              <DetailRow key={field.label} {...field} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-[11px] text-[var(--text-secondary)] shrink-0">{label}</span>
      <span className="text-[12.5px] font-semibold text-[var(--text)] text-end break-words min-w-0">{value}</span>
    </div>
  );
}
