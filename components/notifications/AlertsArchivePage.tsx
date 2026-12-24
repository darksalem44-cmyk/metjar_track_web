'use client';

import { useMemo, useState } from 'react';
import { Bell, CalendarRange, ChevronDown, FileSpreadsheet, MailCheck, Printer, Users } from 'lucide-react';
import { LoadError } from '@/components/accounts/AccountParts';
import { useLoad } from '@/components/accounts/useLoad';
import { useProfile } from '@/components/ProfileContext';
import { useRouter } from '@/components/RouterContext';
import AlertRow from '@/components/notifications/AlertRow';
import { useAlerts } from '@/components/notifications/AlertsProvider';
import {
  alertsToCsv,
  applySettingsToArchive,
  archiveFileName,
  buildArchiveReportHtml,
  buildWeeklyArchive,
  fetchAdminAlertsResult,
  fetchWeeklyReports,
  severityLabels,
  type AdminAlert,
  type AlertsFetchResult,
  type WeeklyArchive,
  type WeeklyReport,
} from '@/lib/notifications';
import { eventsText } from '@/lib/data/activities';
import { downloadTextFile, openPrintDocument } from '@/lib/export';
import { cn, relativeTime } from '@/lib/utils';
import { toast, toastError } from '@/lib/toast';
import { Button, CenteredSpinner, Chip, EmptyState, PageHeader, Toggle } from '@/components/ui/controls';

const ARCHIVE_WEEKS = 8;
/** نافذة الجلب أوسع من عدد الأسابيع لضمان تغطية كامل الأسبوع الأقدم. */
const ARCHIVE_DAYS = ARCHIVE_WEEKS * 7 + 7;

const NO_ALERTS: AdminAlert[] = [];

const reportsSeenKey = (userId: string) => `mt_reports_seen_${userId}`;

/** وقت آخر عرض للتقارير على هذا الجهاز؛ ما أُنشئ بعده «جديد». */
function readReportsSeenAt(userId: string): number {
  try {
    return Date.parse(window.localStorage.getItem(reportsSeenKey(userId)) ?? '') || 0;
  } catch {
    return 0;
  }
}

function markReportsSeen(userId: string): void {
  try {
    window.localStorage.setItem(reportsSeenKey(userId), new Date().toISOString());
  } catch {
    // التخزين المحلي غير متاح — تبقى علامة «جديد» في الزيارة القادمة
  }
}

export default function AlertsArchivePage() {
  const profile = useProfile();
  const router = useRouter();
  const { settings } = useAlerts();
  const isManager = profile.role === 'manager';
  const [grouping, setGrouping] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  // الزيارة السابقة تُقرأ مرة، فإعادة المحاولة لا تُسقط علامة «جديد»
  const [reportsSeenAt] = useState(() => readReportsSeenAt(profile.id));

  // الأحداث والتقارير قسمان مستقلان: تعذّر أحدهما لا يخفي الآخر
  const archive = useLoad<AlertsFetchResult>(
    'archive',
    async (apply) => {
      if (isManager) apply(await fetchAdminAlertsResult({ days: ARCHIVE_DAYS, limit: 500 }));
    },
    'تعذّر تحميل الأرشيف',
  );
  const reports = useLoad<WeeklyReport[]>(
    'reports',
    async (apply) => {
      if (!isManager) return;
      apply(await fetchWeeklyReports());
      markReportsSeen(profile.id);
    },
    'تعذّر تحميل التقارير',
  );
  const alerts = archive.data?.alerts ?? NO_ALERTS;
  const truncated = archive.data?.truncated ?? false;

  // نطبّق نفس قواعد التنبيهات والكتم حتى يكون الأرشيف والتقرير متطابقين مع ما يراه المدير
  const weeks = useMemo(
    () => applySettingsToArchive(buildWeeklyArchive(alerts, { weeks: ARCHIVE_WEEKS }), settings),
    [alerts, settings],
  );
  const busiest = useMemo(
    () => [...weeks].sort((a, b) => b.total - a.total)[0],
    [weeks],
  );

  const toggle = (key: string) => setExpanded((current) => (current === key ? null : key));

  const exportCsv = (rows: AdminAlert[], name: string) => {
    if (rows.length === 0) {
      toast('لا توجد أحداث للتصدير', 'info');
      return;
    }
    downloadTextFile(name, alertsToCsv(rows));
  };

  const exportAllCsv = () => exportCsv(alerts, archiveFileName('csv'));

  const printWeeks = (target: WeeklyArchive[], filenameHint: string) => {
    const opened = openPrintDocument(buildArchiveReportHtml(target, { title: filenameHint }));
    if (!opened) toastError('منع المتصفح فتح نافذة الطباعة — اسمح بالنوافذ المنبثقة');
  };

  const printAll = () => printWeeks(weeks, 'تقرير التنبيهات الأسبوعي');

  if (!isManager) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="الأرشيف الأسبوعي" onBack={() => router.pop()} />
        <EmptyState
          icon={<CalendarRange className="w-6 h-6" />}
          title="غير متاح"
          subtitle="أرشيف التنبيهات متاح للمدير فقط"
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="الأرشيف الأسبوعي"
        subtitle={
          archive.data
            ? `ملخص آخر ${ARCHIVE_WEEKS} أسابيع • إجمالي ${eventsText(alerts.length)}${
                truncated ? ' • تُعرض الأحداث الأحدث فقط' : ''
              }`
            : undefined
        }
        onBack={() => router.pop()}
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => router.push({ name: 'alerts' })}>
              <Bell className="w-4 h-4" />
              التنبيهات الحية
            </Button>
            {/* الملف سجل كامل، ولو أخفت القواعد أو الكتم كل الأحداث عن العرض وعن الطباعة */}
            {alerts.length > 0 && (
              <Button variant="outline" size="sm" onClick={exportAllCsv}>
                <FileSpreadsheet className="w-4 h-4" />
                CSV
              </Button>
            )}
            {weeks.some((week) => week.total > 0) && (
              <Button variant="outline" size="sm" onClick={printAll}>
                <Printer className="w-4 h-4" />
                طباعة / PDF
              </Button>
            )}
          </div>
        }
      />

      <div className="flex items-center justify-between gap-3 card px-3.5 py-2.5 mb-4">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-[var(--text)]">دمج الأحداث المتقاربة</p>
          <p className="text-[10.5px] text-[var(--text-secondary)]">
            يجعل قائمة كل أسبوع أقصر وأسهل للمراجعة
          </p>
        </div>
        <Toggle label="دمج الأحداث المتقاربة" checked={grouping} onChange={setGrouping} size="sm" />
      </div>

      {(reports.error || !!reports.data?.length) && (
        <div className="mb-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[13px] font-bold text-[var(--text)] flex items-center gap-1.5">
              <MailCheck className="w-4 h-4 text-[var(--primary)]" />
              تقارير أُرسلت تلقائياً
            </h3>
            <span className="text-[10.5px] text-[var(--text-muted)]">تُنشأ كل أحد صباحاً</span>
          </div>
          {reports.error && (
            <p className="flex flex-wrap items-center gap-x-2 text-[11.5px] text-[var(--error)]">
              {reports.error}
              <button type="button" onClick={reports.reload} className="font-semibold underline">
                إعادة المحاولة
              </button>
            </p>
          )}
          <div className="space-y-2">
            {reports.data?.map((report) => (
              <div
                key={report.id}
                className="card p-3.5 flex items-start gap-3"
              >
                <span className="w-9 h-9 rounded-xl bg-[var(--primary-surface-light)] text-[var(--primary)] grid place-items-center shrink-0">
                  <FileSpreadsheet className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-[13px] font-bold text-[var(--text)] flex-1">
                      تقرير أسبوع {report.label}
                    </p>
                    {Date.parse(report.generatedAt) > reportsSeenAt && <Chip tone="error" label="جديد" />}
                  </div>
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    <Chip tone="neutral" label={eventsText(report.total)} />
                    {report.critical > 0 && <Chip tone="error" label={`${report.critical} حرج`} />}
                    {report.warning > 0 && <Chip tone="warning" label={`${report.warning} تحذير`} />}
                    {report.info > 0 && <Chip tone="neutral" label={`${report.info} ${severityLabels.info}`} />}
                  </div>
                  <p className="text-[10.5px] text-[var(--text-muted)] mt-1">
                    أُنشئ {relativeTime(report.generatedAt)}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const opened = openPrintDocument(report.html);
                    if (!opened) toastError('منع المتصفح فتح نافذة الطباعة — اسمح بالنوافذ المنبثقة');
                  }}
                >
                  <Printer className="w-4 h-4" />
                  PDF
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {archive.error ? (
        <LoadError message={archive.error} onRetry={archive.reload} />
      ) : archive.loading ? (
        <CenteredSpinner label="جارٍ تحميل الأرشيف..." />
      ) : alerts.length === 0 ? (
        <EmptyState
          icon={<CalendarRange className="w-6 h-6" />}
          title="لا يوجد أرشيف بعد"
          subtitle={`لم تُسجَّل أحداث حساسة في آخر ${ARCHIVE_WEEKS} أسابيع`}
        />
      ) : (
        <div className="space-y-2.5">
          {busiest && busiest.total > 0 && (
            <p className="text-[11px] text-[var(--text-secondary)] mb-1">
              الأسبوع الأكثر نشاطاً: <span className="font-semibold text-[var(--text)]">{busiest.label}</span> ({eventsText(busiest.total)})
            </p>
          )}

          {weeks.map((week) => {
            const rows = grouping ? week.groupedAlerts : week.alerts;
            const isOpen = expanded === week.key;
            return (
              <div
                key={week.key}
                className="card overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggle(week.key)}
                  className="w-full text-start px-3.5 py-3 flex items-center gap-3 hover:bg-[var(--surface-variant)] transition-[background-color]"
                >
                  <span
                    className={cn(
                      'w-9 h-9 rounded-[12px] grid place-items-center shrink-0 border',
                      week.critical > 0
                        ? 'bg-[var(--error)]/10 text-[var(--error)] border-[var(--error)]/22'
                        : 'bg-[var(--primary-surface)] text-[var(--primary-dark)] dark:text-[var(--brand-700)] border-[var(--primary)]/18',
                    )}
                  >
                    <CalendarRange className="w-4 h-4" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-bold text-[var(--text)]">{week.label}</p>
                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                      <Chip tone="neutral" label={eventsText(week.total)} />
                      {week.critical > 0 && <Chip tone="error" label={`${week.critical} حرج`} />}
                      {week.warning > 0 && <Chip tone="warning" label={`${week.warning} تحذير`} />}
                      {week.info > 0 && <Chip tone="neutral" label={`${week.info} ${severityLabels.info}`} />}
                      {week.entityCount > 0 && <Chip tone="primary" label={`العناصر المتأثرة: ${week.entityCount}`} />}
                    </div>
                    {week.topActors.length > 0 && (
                      <p className="flex items-center gap-1 text-[10.5px] text-[var(--text-muted)] mt-1.5">
                        <Users className="w-3.5 h-3.5" />
                        {week.topActors
                          .map((actor) => `${actor.name} (${actor.count})`)
                          .join(' • ')}
                      </p>
                    )}
                  </div>

                  <ChevronDown
                    className={cn(
                      'w-4 h-4 text-[var(--text-secondary)] shrink-0 transition-transform',
                      isOpen && 'rotate-180',
                    )}
                  />
                </button>

                {isOpen && (
                  <div className="border-t border-[var(--border)] p-3 space-y-2 bg-[var(--surface-main)]">
                    {rows.length === 0 ? (
                      <p className="text-[12px] text-[var(--text-muted)] py-3 text-center">
                        لا أحداث في هذا الأسبوع
                      </p>
                    ) : (
                      <>
                        <div className="flex items-center justify-end gap-2 pb-1">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => exportCsv(week.alerts, archiveFileName('csv'))}
                          >
                            <FileSpreadsheet className="w-4 h-4" />
                            CSV
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => printWeeks([week], `تقرير أسبوع ${week.label}`)}
                          >
                            <Printer className="w-4 h-4" />
                            طباعة
                          </Button>
                        </div>

                        {rows.map((alert) => (
                          <AlertRow key={alert.id} alert={alert} />
                        ))}
                        {grouping && week.alerts.length !== rows.length && (
                          <p className="text-[10.5px] text-[var(--text-muted)] text-center pt-1">
                            دُمجت الأحداث ({week.alerts.length}) في التنبيهات ({rows.length})
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {grouping && (
            <p className="text-[10.5px] text-[var(--text-muted)] text-center pt-1">
              عدد الأحداث الأصلية في الأرشيف: {alerts.length} — أوقف الدمج لمراجعة كل حدث على حدة
            </p>
          )}
        </div>
      )}
    </div>
  );
}
