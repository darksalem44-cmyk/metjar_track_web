'use client';

import { useMemo } from 'react';
import { useKeptState } from '@/components/keptState';
import { useRouter } from '@/components/RouterContext';
import { fetchAllAccounts } from '@/lib/data/accounts';
import { eventsText, getActorSummariesForActors, zeroSummary } from '@/lib/data/activities';
import { cacheKey, cachedLoad } from '@/lib/cache';
import type { AccountFilter, ActorSummary, ActorWithProfile } from '@/lib/types';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { BarChart3, CalendarRange, TrendingUp, Users } from 'lucide-react';
import { CenteredSpinner, EmptyState } from '@/components/ui/controls';
import { SearchField } from '@/components/ui/fields';
import { filterAccounts, inScope, scopeOptions, statusOptions, type AccountScope } from '@/components/accounts/accountFilters';
import { AccountIdentity, LoadError, RoleChip, StatusChip } from '@/components/accounts/AccountParts';
import FilterPills from '@/components/accounts/FilterPills';
import { useLoad } from '@/components/accounts/useLoad';
import { buildActivityTrendSeries, sumActions } from '@/lib/trends';
import ActivityWeeklyChart from './ActivityWeeklyChart';
import { ActionTotals, SectionTitle } from './ActivityParts';
import PeriodFilter, { usePeriod } from './PeriodFilter';
import { TREND_WEEKS, useTrendEvents } from './useTrendEvents';

const titles: Record<AccountScope, string> = {
  all: 'النشاطات',
  merchants: 'نشاطات التجار',
  employees: 'نشاطات الموظفين',
  managers: 'نشاطات المديرين',
};

const scopeFilters = [...scopeOptions, { value: 'managers' as const, label: 'المديرون' }];

interface ActivityBundle {
  accounts: ActorWithProfile[];
  summaries: Record<string, ActorSummary>;
}

/** type يأتي من بطاقتي «نشاطات التجار» و«نشاطات الموظفين»؛ غيابه يعرض كل الحسابات. */
export default function ActivitiesList({ type }: { type?: 'merchants' | 'employees' }) {
  // المفتاح يعيد المرشحات إلى دور البطاقة عند الانتقال بينها والشاشة مفتوحة
  return <AccountActivities key={type ?? 'all'} initialScope={type ?? 'all'} />;
}

function AccountActivities({ initialScope }: { initialScope: AccountScope }) {
  const router = useRouter();
  const period = usePeriod();
  const [scope, setScope] = useKeptState<AccountScope>('scope', initialScope);
  const [status, setStatus] = useKeptState<AccountFilter>('status', 'all');
  const [search, setSearch] = useKeptState('search', '');

  const { data, loading, error, reload } = useLoad<ActivityBundle>(
    period.id,
    (apply) =>
      cachedLoad(
        cacheKey('activities', `list:${period.id}`),
        async () => {
          const accounts = await fetchAllAccounts();
          return { accounts, summaries: await getActorSummariesForActors(accounts, period.range) };
        },
        apply,
      ),
    'تعذّر تحميل النشاطات',
  );
  // المخطط العام اختياري: فشله لا يمنع القائمة
  const trend = useTrendEvents().data;
  const trendSeries = useMemo(
    () => buildActivityTrendSeries(trend?.alerts ?? [], { weeks: TREND_WEEKS }),
    [trend],
  );
  const activeActors = new Set(trend?.alerts.map((event) => event.actorId).filter(Boolean)).size;

  const summaryOf = (account: ActorWithProfile) => data?.summaries[account.id] ?? zeroSummary(account.id);
  const totals = sumActions((data?.accounts ?? []).filter((a) => inScope(a, scope)).map(summaryOf));
  const rows = filterAccounts(data?.accounts ?? [], { scope, status, search })
    .map((account) => ({ account, summary: summaryOf(account) }))
    .sort((a, b) => b.summary.total - a.summary.total);
  const narrowed = search.trim() !== '' || status !== 'all' || scope !== 'all';

  const openReport = (a: ActorWithProfile) => {
    router.push({ name: 'user-report', actorId: a.id, role: a.role, actorName: a.fullName, actorEmail: a.email ?? '', period: period.selection });
  };

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-3">
        <h1 className="text-[18px] font-bold text-[var(--text)]">{titles[scope]}</h1>
        <p className="text-[12px] text-[var(--text-secondary)]">
          {period.label}
          {!loading && !error && ` • ${eventsText(totals.total)} إجمالاً`}
        </p>
      </div>

      <div className="mb-4">
        <PeriodFilter period={period} />
      </div>

      {!loading && !error && <ActionTotals counts={totals} className="mb-4" />}

      {trend && trend.alerts.length > 0 && (
        <div className="card p-4 mb-4">
          <SectionTitle
            icon={<CalendarRange className="w-4 h-4 text-[var(--primary)]" />}
            title="النشاط الأسبوعي (الكل)"
            hint={
              <button
                type="button"
                onClick={() => router.reset({ name: 'activity-trends' })}
                className="flex items-center gap-1 text-[11.5px] font-semibold text-[var(--primary)] hover:underline"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                اتجاهات النشاط
              </button>
            }
          />
          <ActivityWeeklyChart series={trendSeries} height={200} />
          <p className="flex items-center justify-center gap-1.5 text-[10.5px] text-[var(--text-muted)] mt-2">
            <Users className="w-3.5 h-3.5" />
            المستخدمون النشطون في آخر {TREND_WEEKS} أسابيع: {activeActors}
            {trend.truncated && ' • المخطط يحسب أحدث 500 حدث فقط'}
          </p>
        </div>
      )}

      <SearchField value={search} onChange={setSearch} placeholder="ابحث بالاسم أو البريد الإلكتروني" className="max-w-md mb-3" />
      <FilterPills label="نوع الحساب" options={scopeFilters} value={scope} onChange={setScope} className="overflow-x-auto pb-1 mb-2" />
      <FilterPills label="حالة الحساب" options={statusOptions} value={status} onChange={setStatus} className="overflow-x-auto pb-1 mb-4" />

      {error ? (
        <LoadError message={error} onRetry={reload} />
      ) : loading ? (
        <CenteredSpinner label="جارٍ تحميل النشاطات..." />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="w-6 h-6" />}
          title={narrowed ? 'لا نتائج مطابقة' : 'لا يوجد نشاط بعد'}
          subtitle={narrowed ? 'جرّب تعديل كلمة البحث أو الفلتر' : 'سيظهر النشاط عند حدوث إضافات أو تعديلات'}
        />
      ) : (
        <div className="space-y-2.5">
          <p className="text-[11px] text-[var(--text-muted)]">اضغط على أي حساب لعرض تقريره</p>
          {rows.map(({ account, summary }) => (
            <button
              key={account.id}
              type="button"
              onClick={() => openReport(account)}
              className="w-full text-start card p-4 hover:border-[var(--border-light)] transition-colors"
            >
              <div className="flex items-center gap-3">
                <AccountIdentity account={account}>
                  <RoleChip role={account.role} />
                  {!account.isActive && <StatusChip active={false} />}
                </AccountIdentity>
                <div className="flex items-center gap-4 sm:gap-6 shrink-0">
                  <Count label="إجمالي" value={summary.total} primary />
                  <Count label="متاجر" value={summary.stores} className="hidden xs:block" />
                  <Count label="فروع" value={summary.branches} className="hidden sm:block" />
                  <Count label="منتجات" value={summary.products} className="hidden sm:block" />
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Count({ label, value, primary, className }: { label: string; value: number; primary?: boolean; className?: string }) {
  return (
    <div className={cn('text-center', className)}>
      <p className={cn('text-[18px] font-bold leading-none tnum', primary ? 'text-[var(--primary)]' : 'text-[var(--text)]')}>{formatNumber(value)}</p>
      <p className="text-[10px] text-[var(--text-secondary)] mt-1">{label}</p>
    </div>
  );
}
