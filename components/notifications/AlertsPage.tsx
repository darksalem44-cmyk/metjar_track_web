'use client';

import { useEffect, useMemo, useState } from 'react';
import { BellOff, CalendarRange, CheckCheck, ShieldAlert, SlidersHorizontal } from 'lucide-react';
import { LoadError } from '@/components/accounts/AccountParts';
import { useProfile } from '@/components/ProfileContext';
import { useRouter } from '@/components/RouterContext';
import { useAlerts } from '@/components/notifications/AlertsProvider';
import AlertRow from '@/components/notifications/AlertRow';
import AlertSettingsModal from '@/components/notifications/AlertSettingsModal';
import { eventsText } from '@/lib/data/activities';
import { groupNearbyAlerts, severityLabels, type AlertSeverity } from '@/lib/notifications';
import { cn } from '@/lib/utils';
import { Button, CenteredSpinner, EmptyState, PageHeader, Toggle } from '@/components/ui/controls';
import { useNowTick } from '@/components/ui/useNowTick';

const SEVERITY_FILTERS: [AlertSeverity | 'all', string][] = [
  ['all', 'الكل'],
  ['critical', severityLabels.critical],
  ['warning', severityLabels.warning],
  ['info', severityLabels.info],
];

export default function AlertsPage() {
  const profile = useProfile();
  const router = useRouter();
  const { alerts, loading, error, unread, hiddenByRules, mutedCount, truncated, markAllSeen, refresh } = useAlerts();
  const [severity, setSeverity] = useState<AlertSeverity | 'all'>('all');
  const [grouping, setGrouping] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useNowTick();

  const isManager = profile.role === 'manager';

  // فتح الصفحة يعني أن التنبيهات قد رُئيت — نؤجّلها لما بعد الرسم لتفادي تحديث متزامن داخل effect
  useEffect(() => {
    if (!isManager || loading || error) return;
    const frame = requestAnimationFrame(() => markAllSeen());
    return () => cancelAnimationFrame(frame);
  }, [isManager, loading, error, markAllSeen]);

  const rows = useMemo(() => (grouping ? groupNearbyAlerts(alerts) : alerts), [alerts, grouping]);

  const filtered = useMemo(
    () => (severity === 'all' ? rows : rows.filter((a) => a.severity === severity)),
    [rows, severity],
  );

  const criticalCount = alerts.filter((a) => a.severity === 'critical').length;
  // كم حدثاً اختفى من العرض بسبب الدمج
  const mergedCount = alerts.length - rows.length;
  // الفلتر يخفي التنبيهات التي ما زالت على الجرس — بلا تنبيه يبدو للمستخدم خاطئ
  const hiddenByFilter = severity !== 'all' && filtered.length === 0 && rows.length > 0;

  if (!isManager) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="التنبيهات" onBack={() => router.pop()} />
        <EmptyState
          icon={<ShieldAlert className="w-6 h-6" />}
          title="غير متاح"
          subtitle="تنبيهات الأحداث الحساسة متاحة للمدير فقط"
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="التنبيهات"
        subtitle={
          loading || error
            ? undefined
            : alerts.length === 0
              ? 'لا توجد أحداث حساسة مسجّلة'
              : `${eventsText(alerts.length)} • ${criticalCount} حرج${unread > 0 ? ` • ${unread} غير مقروء` : ''}${
                  truncated ? ' • تُعرض الأحداث الأحدث فقط' : ''
                }`
        }
        onBack={() => router.pop()}
        action={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setSettingsOpen(true)}>
              <SlidersHorizontal className="w-4 h-4" />
              قواعد التنبيهات
            </Button>
            <Button variant="outline" size="sm" onClick={() => router.push({ name: 'alerts-archive' })}>
              <CalendarRange className="w-4 h-4" />
              الأرشيف الأسبوعي
            </Button>
            {alerts.length > 0 && (
              <Button variant="outline" size="sm" onClick={markAllSeen}>
                <CheckCheck className="w-4 h-4" />
                تحديد الكل كمقروء
              </Button>
            )}
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        {SEVERITY_FILTERS.map(([value, label]) => (
          <button
            key={value}
            onClick={() => setSeverity(value)}
            className={cn(
              'pill',
              severity === value
                ? 'pill-on'
                : '',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3 card px-3.5 py-2.5 mb-4">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-[var(--text)]">دمج الأحداث المتقاربة</p>
          <p className="text-[10.5px] text-[var(--text-secondary)]">
            تعديلات العنصر نفسه خلال ساعة تُجمع في تنبيه واحد
          </p>
        </div>
        <Toggle label="دمج الأحداث المتقاربة" checked={grouping} onChange={setGrouping} size="sm" />
      </div>

      {hiddenByFilter && (
        <button
          type="button"
          onClick={() => setSeverity('all')}
          className="w-full mb-3 rounded-[12px] border border-[var(--primary)]/30 bg-[var(--primary-surface)] px-3.5 py-2.5 flex items-center justify-between gap-3 text-start hover:bg-[var(--primary-surface-light)] transition-colors"
        >
          <span className="text-[12px] font-semibold text-[var(--primary)]">
            تنبيهات أخرى لا تظهر مع «{SEVERITY_FILTERS.find(([v]) => v === severity)?.[1]}»: {rows.length}
          </span>
          <span className="text-[11px] font-bold text-[var(--primary)] shrink-0">عرض الكل</span>
        </button>
      )}

      {error ? (
        <LoadError message={error} onRetry={() => void refresh()} />
      ) : loading ? (
        <CenteredSpinner label="جارٍ تحميل التنبيهات..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<BellOff className="w-6 h-6" />}
          title={severity === 'all' ? 'لا توجد تنبيهات' : 'لا توجد تنبيهات بهذه الدرجة'}
          subtitle={
            severity === 'all'
              ? 'لم تُسجَّل أحداث في آخر 30 يوماً — تُحدَّث القائمة لحظياً عند أي حدث جديد'
              : 'جرّب درجة أخرى'
          }
        />
      ) : (
        <div className="space-y-2">
          {filtered.map((alert) => (
            <AlertRow key={alert.id} alert={alert} />
          ))}
        </div>
      )}

      {grouping && mergedCount > 0 && (
        <p className="text-[10.5px] text-[var(--text-muted)] text-center mt-3">
          أحداث متقاربة مدموجة: {mergedCount} — أوقف الدمج لعرض كل حدث على حدة
        </p>
      )}

      {(hiddenByRules > 0 || mutedCount > 0) && (
        <p className="text-[10.5px] text-[var(--text-muted)] text-center mt-2">
          مخفي بقواعد التنبيهات: {hiddenByRules} • مكتوم: {mutedCount} •{' '}
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="underline hover:text-[var(--text)]"
          >
            إدارة الكتم والقواعد
          </button>
        </p>
      )}

      <AlertSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
