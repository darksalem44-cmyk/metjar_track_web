'use client';

import { useMemo } from 'react';
import {
  CalendarRange,
  FileSpreadsheet,
  Printer,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useRouter } from '@/components/RouterContext';
import ActivityWeeklyChart from '@/components/activities/ActivityWeeklyChart';
import {
  buildActivityTrendSeries,
  buildTopEntities,
  formatDelta,
  sumActions,
  trendToCsv,
  weekDelta,
  type ActionSums,
  type TopActor,
  type TrendPoint,
} from '@/lib/trends';
import { eventsText } from '@/lib/data/activities';
import { downloadTextFile, openPrintDocument } from '@/lib/export';
import { cn } from '@/lib/utils';
import { toastError } from '@/lib/toast';
import {
  Button,
  CenteredSpinner,
  Chip,
  EmptyState,
  PageHeader,
} from '@/components/ui/controls';
import { LoadError } from '@/components/accounts/AccountParts';
import { ActionCounts, SectionTitle } from './ActivityParts';
import { TREND_WEEKS, useTrendEvents } from './useTrendEvents';

const entityTone = { store: 'primary', branch: 'purple', product: 'orange' } as const;
const entityLabels = { store: 'متجر', branch: 'فرع', product: 'منتج' } as const;

/** بطاقة مقارنة أسبوعية: إجمالي + فرق عن السابق + تصنيفات صغيرة. */
function WeekCompareCard({ point, series }: { point: TrendPoint; series: TrendPoint[] }) {
  const delta = weekDelta(point, series);
  const up = delta !== null && delta > 0;
  return (
    <div className="card p-3.5 min-w-[150px] flex-1">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] font-bold text-[var(--text)]">{point.label}</p>
        {delta !== null && delta !== 0 && (
          <span
            className={cn(
              'flex items-center gap-0.5 text-[10.5px] font-semibold',
              up ? 'text-[var(--error)]' : 'text-[var(--green)]',
            )}
          >
            {up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            {up ? `\u200e+${delta}` : `\u200e−${Math.abs(delta)}`}
          </span>
        )}
      </div>
      <p className="text-[22px] font-bold text-[var(--primary)] leading-none mt-2">{point.total}</p>
      <div className="mt-2">
        <ActionCounts counts={point} />
      </div>
    </div>
  );
}

export default function ActivityTrendsPage() {
  const router = useRouter();
  const { data, error, reload } = useTrendEvents();
  const alerts = useMemo(() => data?.alerts ?? [], [data]);

  const series = useMemo(
    () => buildActivityTrendSeries(alerts, { weeks: TREND_WEEKS }),
    [alerts],
  );
  const tops = useMemo(
    () => buildTopEntities(alerts, { weeks: TREND_WEEKS, limit: 5 }),
    [alerts],
  );
  const totals = sumActions(series);
  const latest = series[0];
  const latestDelta = latest ? weekDelta(latest, series) : null;

  const exportCsv = () => {
    if (totals.total === 0) {
      toastError('لا توجد بيانات للتصدير');
      return;
    }
    downloadTextFile('metjar-track-trends.csv', trendToCsv(series, tops));
  };

  const printReport = () => {
    const html = buildTrendsHtml(series, tops, totals);
    const opened = openPrintDocument(html);
    if (!opened) toastError('منع المتصفح فتح نافذة الطباعة — اسمح بالنوافذ المنبثقة');
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="اتجاهات النشاط"
        subtitle={
          data
            ? `مقارنة آخر ${TREND_WEEKS} أسابيع • إجمالي ${eventsText(totals.total)}${data.truncated ? ' • أحدث 500 حدث فقط' : ''}`
            : undefined
        }
        onBack={() => router.pop()}
        action={
          <div className="flex items-center gap-2">
            {totals.total > 0 && (
              <>
                <Button variant="outline" size="sm" onClick={exportCsv}>
                  <FileSpreadsheet className="w-4 h-4" />
                  CSV
                </Button>
                <Button variant="outline" size="sm" onClick={printReport}>
                  <Printer className="w-4 h-4" />
                  طباعة / PDF
                </Button>
              </>
            )}
          </div>
        }
      />

      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : !data ? (
        <CenteredSpinner label="جارٍ تحميل الاتجاهات..." />
      ) : totals.total === 0 ? (
        <EmptyState
          icon={<CalendarRange className="w-6 h-6" />}
          title="لا توجد بيانات كافية"
          subtitle={`لم تُسجَّل أحداث حساسة في آخر ${TREND_WEEKS} أسابيع`}
        />
      ) : (
        <div className="space-y-5">
          {/* المخطط الأسبوعي */}
          <div className="card p-4">
            <SectionTitle
              icon={<CalendarRange className="w-4 h-4 text-[var(--primary)]" />}
              title="حجم النشاط أسبوعياً"
              hint={`${totals.created} إضافة • ${totals.updated} تعديل • ${totals.deleted} حذف`}
            />
            <ActivityWeeklyChart series={series} />
            {latestDelta !== null && (
              <p className="text-[11.5px] text-[var(--text-secondary)] mt-2 text-center">
                الأسبوع الحالي: <span className="font-semibold text-[var(--text)]">{eventsText(latest.total)}</span> —{' '}
                {formatDelta(latestDelta)}
              </p>
            )}
          </div>

          {/* بطاقات المقارنة */}
          <div>
            <SectionTitle icon={<TrendingUp className="w-4 h-4 text-[var(--primary)]" />} title="مقارنة الأسابيع" />
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {series.slice(0, 4).map((point) => (
                <WeekCompareCard key={point.key} point={point} series={series} />
              ))}
            </div>
          </div>

          {/* الأكثر نشاطاً */}
          <div className="grid md:grid-cols-2 gap-4">
            <div className="card p-4">
              <SectionTitle
                icon={<Users className="w-4 h-4 text-[var(--primary)]" />}
                title="أكثر الموظفين نشاطاً"
                hint={`آخر ${TREND_WEEKS} أسابيع`}
              />
              {tops.actors.length === 0 ? (
                <p className="text-[12px] text-[var(--text-muted)] py-4 text-center">لا توجد بيانات</p>
              ) : (
                <TopActors actors={tops.actors} />
              )}
            </div>

            <div className="card p-4">
              <SectionTitle
                icon={<TrendingUp className="w-4 h-4 text-[var(--primary)]" />}
                title="أكثر المتاجر والمنتجات تغييراً"
                hint={`آخر ${TREND_WEEKS} أسابيع`}
              />
              {tops.entities.length === 0 ? (
                <p className="text-[12px] text-[var(--text-muted)] py-4 text-center">لا توجد بيانات</p>
              ) : (
                <div className="space-y-2">
                  {tops.entities.map((entity) => (
                    <div key={entity.key} className="flex items-center gap-2.5">
                      <Chip tone={entityTone[entity.entityType]} label={entityLabels[entity.entityType]} />
                      <p className="text-[12.5px] font-semibold text-[var(--text)] flex-1 truncate">
                        {entity.name}
                      </p>
                      <ActionCounts counts={entity} />
                      <span className="text-[13px] font-bold text-[var(--primary)] w-7 text-center shrink-0">
                        {entity.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TopActors({ actors }: { actors: TopActor[] }) {
  const max = Math.max(...actors.map((a) => a.count), 1);
  return (
    <div className="space-y-2.5">
      {actors.map((actor) => (
        <div key={actor.id}>
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className="text-[12.5px] font-semibold text-[var(--text)] truncate">{actor.name}</p>
            <span className="text-[12px] font-bold text-[var(--primary)] shrink-0">{actor.count}</span>
          </div>
          <div className="h-2 rounded-full bg-[var(--surface-variant)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[image:var(--primary-gradient)] transition-all"
              style={{ width: `${(actor.count / max) * 100}%` }}
            />
          </div>
          <div className="mt-1">
            <ActionCounts counts={actor} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** يبني تقرير طباعة HTML مستقلاً من سلسلة الاتجاهات. */
function buildTrendsHtml(
  series: TrendPoint[],
  tops: ReturnType<typeof buildTopEntities>,
  totals: ActionSums,
): string {
  const esc = (v: unknown) =>
    String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const now = new Date();

  const weekRows = [...series]
    .reverse()
    .map(
      (p) => `<tr>
        <td class="nowrap">${esc(p.label)}</td>
        <td>${p.total}</td>
        <td>${p.created}</td>
        <td>${p.updated}</td>
        <td>${p.deleted}</td>
        <td>${p.entityCount}</td>
        <td>${p.actorCount}</td>
        <td>${esc(formatDelta(weekDelta(p, series)) || '—')}</td>
      </tr>`,
    )
    .join('');

  const actorRows = tops.actors
    .map((a) => `<tr><td>${esc(a.name)}</td><td>${a.count}</td><td>${a.created}</td><td>${a.updated}</td><td>${a.deleted}</td></tr>`)
    .join('');
  const entityRows = tops.entities
    .map((e) => `<tr><td>${esc(e.name)}</td><td>${esc(entityLabels[e.entityType])}</td><td>${e.count}</td><td>${e.created}</td><td>${e.updated}</td><td>${e.deleted}</td></tr>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>تقرير اتجاهات النشاط</title>
<style>
  @page { size: A4; margin: 12mm; }
  body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; color: #1c1c1c; margin: 0; font-size: 12px; }
  header { border-bottom: 2px solid #984399; padding-bottom: 8px; margin-bottom: 14px; }
  header h1 { margin: 0; font-size: 18px; color: #984399; }
  header p { margin: 4px 0 0; color: #666; font-size: 11px; }
  .summary { display: flex; gap: 14px; flex-wrap: wrap; margin-bottom: 16px; font-size: 11.5px; }
  .summary span { background: #f4eef6; border: 1px solid #e2d3e7; border-radius: 6px; padding: 4px 9px; }
  h2 { font-size: 13.5px; margin: 0 0 6px; color: #4a2a52; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
  th, td { border: 1px solid #ddd; padding: 4px 6px; text-align: right; vertical-align: top; }
  th { background: #f7f4f8; font-size: 10.5px; }
  td { font-size: 10.5px; }
  .nowrap { white-space: nowrap; }
</style>
</head>
<body>
  <header>
    <h1>تقرير اتجاهات النشاط</h1>
    <p>متجر تراك • آخر ${series.length} أسابيع • أُنشئ في ${esc(`${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`)}</p>
  </header>
  <div class="summary">
    <span>إجمالي الأحداث: ${totals.total}</span>
    <span>إضافات: ${totals.created}</span>
    <span>تعديلات: ${totals.updated}</span>
    <span>حذف: ${totals.deleted}</span>
  </div>
  <h2>حجم النشاط أسبوعياً</h2>
  <table>
    <thead>
      <tr><th>الأسبوع</th><th>الإجمالي</th><th>إضافات</th><th>تعديلات</th><th>حذف</th><th>العناصر المتأثرة</th><th>فاعلون</th><th>الفرق عن السابق</th></tr>
    </thead>
    <tbody>${weekRows}</tbody>
  </table>
  <h2>أكثر الموظفين نشاطاً</h2>
  <table>
    <thead><tr><th>الاسم</th><th>الأحداث</th><th>إضافات</th><th>تعديلات</th><th>حذف</th></tr></thead>
    <tbody>${actorRows || '<tr><td colspan="5">—</td></tr>'}</tbody>
  </table>
  <h2>أكثر المتاجر والمنتجات تغييراً</h2>
  <table>
    <thead><tr><th>الاسم</th><th>النوع</th><th>الأحداث</th><th>إضافات</th><th>تعديلات</th><th>حذف</th></tr></thead>
    <tbody>${entityRows || '<tr><td colspan="6">—</td></tr>'}</tbody>
  </table>
</body>
</html>`;
}
