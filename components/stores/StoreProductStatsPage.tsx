'use client';

import { useMemo } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BadgeDollarSign,
  CalendarRange,
  CheckCircle2,
  CircleOff,
  FileSpreadsheet,
  FileUp,
  Link2,
  RefreshCw,
  ShoppingBag,
  Store as StoreIcon,
  X,
} from 'lucide-react';
import { LoadError } from '@/components/accounts/AccountParts';
import { useLoad } from '@/components/accounts/useLoad';
import { useKeptState } from '@/components/keptState';
import { useRouter } from '@/components/RouterContext';
import { Button, CenteredSpinner, EmptyState, PageHeader, StatCard } from '@/components/ui/controls';
import { SearchField } from '@/components/ui/fields';
import {
  fetchStoreIdsWithProductActivity,
  fetchStoreProductStats,
  type StoreProductStats,
} from '@/lib/data/storeProductStats';
import { downloadTextFile } from '@/lib/export';
import { formatNumber, localDate } from '@/lib/format';
import type { ReadinessFilter } from '@/lib/trendsy/missing';
import {
  arrangeStats,
  buildStatsCsv,
  percentOf,
  statsColumns,
  sumStats,
  type StatsColumn,
  type StatsSort,
} from '@/lib/trendsy/storeStats';
import { cn, getPeriodRange } from '@/lib/utils';

/** شريط نسبة: أخضر للمكتمل تقريباً، برتقالي للمتوسط، أحمر للضعيف. */
function RatioBar({ part, total, label }: { part: number; total: number; label: string }) {
  const pct = percentOf(part, total);
  if (pct === null) return <span className="text-[var(--text-muted)]">—</span>;
  const tone = pct >= 80 ? 'var(--green)' : pct >= 40 ? 'var(--warning)' : 'var(--error)';
  return (
    <div className="flex items-center gap-2 min-w-[84px]">
      <div
        className="h-2 flex-1 rounded-full bg-[var(--surface-variant)] border border-[var(--border)] overflow-hidden"
        role="progressbar"
        aria-label={label}
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${pct}%`, background: tone }} />
      </div>
      <span className="w-9 text-[12px] font-bold tnum text-end" style={{ color: tone }}>
        {pct}%
      </span>
    </div>
  );
}

/** عدد يفتح قائمة المنتجات التي يعدّها. */
function CountLink({ count, title, tone, onOpen }: { count: number; title: string; tone: string; onOpen: () => void }) {
  if (count === 0) return <span className="font-semibold tnum text-[var(--text-muted)]">0</span>;
  return (
    <button
      type="button"
      onClick={onOpen}
      title={title}
      className={cn('font-semibold tnum underline decoration-dotted underline-offset-4 hover:decoration-solid', tone)}
    >
      {formatNumber(count)}
    </button>
  );
}

type PresetKey = 'today' | 'last7' | 'last30' | 'month';

const PRESETS: { key: PresetKey; label: string }[] = [
  { key: 'today', label: 'اليوم' },
  { key: 'last7', label: 'آخر 7 أيام' },
  { key: 'last30', label: 'آخر 30 يوماً' },
  { key: 'month', label: 'هذا الشهر' },
];

interface DateRange {
  from: string;
  to: string;
}
const NO_RANGE: DateRange = { from: '', to: '' };

/** مدى الفترة الجاهزة كتاريخي إدخال، ينتهي دائماً باليوم الحالي. */
function presetRange(key: PresetKey, now: Date = new Date()): DateRange {
  const to = localDate(now);
  if (key === 'month') return { from: localDate(new Date(now.getFullYear(), now.getMonth(), 1)), to };
  return { from: localDate(getPeriodRange(key, now).from), to };
}

const dateInputClass =
  'bg-[var(--input)] border border-[var(--border)] rounded-xl px-3 py-2 text-[13px] text-[var(--text)] min-w-0 flex-1';

export default function StoreProductStatsPage() {
  const router = useRouter();
  const [search, setSearch] = useKeptState('search', '');
  const [sort, setSort] = useKeptState<StatsSort>('sort', { key: 'total', ascending: false });
  const [range, setRange] = useKeptState('range', NO_RANGE);

  const rangeInvalid = !!range.from && !!range.to && range.from > range.to;
  const rangeKey = (range.from || range.to) && !rangeInvalid ? `${range.from}|${range.to}` : '';

  const stats = useLoad<StoreProductStats[]>(
    'stats',
    async (apply) => apply(await fetchStoreProductStats()),
    'تعذّر تحميل إحصائية المنتجات',
  );
  /** المتاجر التي أُضيفت أو عُدّلت منتجاتها خلال المدى، أو null بلا فلتر تاريخ. */
  const active = useLoad<{ ids: Set<string> | null }>(
    rangeKey,
    async (apply) =>
      apply({
        ids: rangeKey
          ? await fetchStoreIdsWithProductActivity({ from: range.from || undefined, to: range.to || undefined })
          : null,
      }),
    'تعذّر تطبيق فلتر التاريخ',
  );

  const refresh = () => {
    stats.reload();
    active.reload();
  };

  const rows = stats.data;
  const error = stats.error ?? (rangeKey ? active.error : null);
  const rangeLoading = !!rangeKey && active.loading;
  // أثناء تحميل مدى جديد، وبعد فشله، تبقى نتيجة المدى السابق في active.data
  const storeIds = active.loading || active.error ? null : (active.data?.ids ?? null);
  const visible = useMemo(() => arrangeStats(rows ?? [], { search, storeIds, sort }), [rows, search, storeIds, sort]);
  const totals = sumStats(visible);
  const filtered = !!search.trim() || !!rangeKey;
  /** قبل وصول الأرقام، أو بعد فشلها، لا تُعرض أصفار تبدو حقيقية. */
  const known = !!rows && !error && !rangeLoading;
  const statValue = (value: number) => (known ? formatNumber(value) : error ? '—' : '…');
  const readyPercent = known ? percentOf(totals.ready, totals.total) : null;

  // الفترة الجاهزة المطابقة للتاريخين الحاليين: أي تعديل يدوي يلغي تمييزها
  const activePreset = PRESETS.find((p) => {
    const r = presetRange(p.key);
    return r.from === range.from && r.to === range.to;
  })?.key;

  /** الضغط على العمود نفسه يعكس الترتيب؛ عمود جديد يبدأ بالأكبر، والاسم أبجدياً. */
  const sortBy = (key: StatsColumn) =>
    setSort({ key, ascending: sort.key === key ? !sort.ascending : key === 'storeName' });

  const openProducts = (storeId: string, status: ReadinessFilter) =>
    router.push({ name: 'products', scope: { type: 'store', storeId }, status });

  const exportCsv = () => {
    const suffix = rangeKey ? `_${range.from || 'start'}_${range.to || 'end'}` : '';
    downloadTextFile(`store-products-${localDate(new Date())}${suffix}.csv`, buildStatsCsv(visible));
  };

  return (
    <div>
      <PageHeader
        title="إحصائية المنتجات"
        subtitle="التسعير والجاهزية لترندسي في كل متجر"
        trailing={
          <Button variant="surface" size="sm" onClick={refresh} loading={stats.loading} icon={<RefreshCw className="w-4 h-4" />}>
            تحديث
          </Button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-5">
        <StatCard label={filtered ? 'المتاجر المعروضة' : 'المتاجر'} value={statValue(visible.length)} icon={<StoreIcon className="w-4.5 h-4.5" />} tint="primary" />
        <StatCard label="إجمالي المنتجات" value={statValue(totals.total)} icon={<ShoppingBag className="w-4.5 h-4.5" />} tint="purple" />
        <StatCard label="غير مسعّرة" value={statValue(totals.unpriced)} icon={<CircleOff className="w-4.5 h-4.5" />} tint="warning" />
        <StatCard label="مسعّرة" value={statValue(totals.priced)} icon={<BadgeDollarSign className="w-4.5 h-4.5" />} tint="success" />
        <div className="col-span-2 lg:col-span-1 [&>*]:h-full">
          <StatCard
            label={readyPercent === null ? 'جاهز لترندسي' : `جاهز لترندسي (${readyPercent}%)`}
            value={statValue(totals.ready)}
            icon={<CheckCircle2 className="w-4.5 h-4.5" />}
            tint="success"
          />
        </div>
      </div>

      <div className="card p-3.5 mb-4 flex flex-col lg:flex-row lg:items-end gap-3">
        <SearchField value={search} onChange={setSearch} placeholder="ابحث باسم المتجر" className="lg:max-w-xs lg:flex-1" />
        <div className="flex flex-col gap-1.5 lg:flex-1">
          <span className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--text-secondary)]">
            <CalendarRange className="w-3.5 h-3.5" />
            متاجر أُضيفت أو عُدّلت منتجاتها خلال الفترة
          </span>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setRange(presetRange(p.key))}
                aria-pressed={activePreset === p.key}
                className={cn('pill', activePreset === p.key && 'pill-on')}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label="من تاريخ"
              value={range.from}
              max={range.to || undefined}
              onChange={(e) => setRange({ ...range, from: e.target.value })}
              className={dateInputClass}
            />
            <span className="text-[12px] text-[var(--text-muted)]">إلى</span>
            <input
              type="date"
              aria-label="إلى تاريخ"
              value={range.to}
              min={range.from || undefined}
              onChange={(e) => setRange({ ...range, to: e.target.value })}
              className={dateInputClass}
            />
            {(range.from || range.to) && (
              <button
                type="button"
                onClick={() => setRange(NO_RANGE)}
                aria-label="مسح فلتر التاريخ"
                className="grid place-items-center w-9 h-9 shrink-0 rounded-xl btn-quiet active:scale-95"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {rangeInvalid && <p className="text-[11.5px] text-[var(--error)]">تاريخ البداية يجب أن يسبق تاريخ النهاية</p>}
        </div>
        <Button
          variant="secondary"
          onClick={exportCsv}
          disabled={!known || visible.length === 0}
          icon={<FileSpreadsheet className="w-4 h-4" />}
        >
          تصدير CSV
        </Button>
      </div>

      {error ? (
        <LoadError message={error} onRetry={refresh} />
      ) : !rows || rangeLoading ? (
        <CenteredSpinner label={rows ? 'جارٍ تطبيق فلتر التاريخ...' : 'جارٍ حساب الإحصائية...'} />
      ) : visible.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<StoreIcon />}
            title={filtered ? 'لا توجد نتائج مطابقة' : 'لا توجد متاجر بعد'}
            subtitle={storeIds ? 'لم تُضف أو تُعدّل منتجات في أي متجر خلال هذه الفترة' : undefined}
          />
        </div>
      ) : (
        <div className="card anim-enter overflow-x-auto">
          <table className="w-full min-w-[860px] text-[13px] [&_tr>*:first-child]:ps-4 [&_tr>*:last-child]:pe-4">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-variant)]">
                {statsColumns.map(({ key, label }) => {
                  const on = sort.key === key;
                  const SortIcon = on ? (sort.ascending ? ArrowUp : ArrowDown) : ArrowUpDown;
                  return (
                    <th
                      key={key}
                      scope="col"
                      aria-sort={on ? (sort.ascending ? 'ascending' : 'descending') : 'none'}
                      className={cn('px-2 py-3 font-semibold text-[12px] text-[var(--text-secondary)]', key === 'storeName' ? 'text-start' : 'text-center')}
                    >
                      <button
                        type="button"
                        onClick={() => sortBy(key)}
                        className={cn('inline-flex items-center gap-1 whitespace-nowrap hover:text-[var(--text)] transition-colors', on && 'text-[var(--text)]')}
                      >
                        {label}
                        <SortIcon className={cn('w-3.5 h-3.5', !on && 'opacity-40')} />
                      </button>
                    </th>
                  );
                })}
                <th scope="col" className="px-2 py-3">
                  <span className="sr-only">إجراءات</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.storeId} className="border-b border-[var(--border)] last:border-b-0 hover:bg-[var(--surface-variant)]/60 transition-colors">
                  <td className="px-2 py-3">
                    <button
                      type="button"
                      onClick={() => router.push({ name: 'store-details', storeId: r.storeId })}
                      className="font-semibold text-[var(--text)] hover:text-[var(--primary)] text-start transition-colors"
                    >
                      {r.storeName || '—'}
                    </button>
                  </td>
                  <td className="px-2 py-3 text-center font-bold tnum text-[var(--text)]">{formatNumber(r.total)}</td>
                  <td className="px-2 py-3 text-center">
                    <CountLink
                      count={r.unpriced}
                      title="عرض المنتجات غير المسعّرة"
                      tone="text-[var(--warning)]"
                      onOpen={() => openProducts(r.storeId, 'price')}
                    />
                  </td>
                  <td className={cn('px-2 py-3 text-center font-semibold tnum', r.priced > 0 ? 'text-[var(--green)]' : 'text-[var(--text-muted)]')}>
                    {formatNumber(r.priced)}
                  </td>
                  <td className="px-2 py-3">
                    <RatioBar part={r.priced} total={r.total} label="نسبة التسعير" />
                  </td>
                  <td className="px-2 py-3 text-center">
                    <CountLink
                      count={r.ready}
                      title="عرض المنتجات الجاهزة لترندسي"
                      tone="text-[var(--green)]"
                      onOpen={() => openProducts(r.storeId, 'ready')}
                    />
                  </td>
                  <td className="px-2 py-3">
                    <RatioBar part={r.ready} total={r.total} label="نسبة الجاهزية" />
                  </td>
                  <td className="px-2 py-2">
                    {r.total > 0 && (
                      <div className="flex items-center justify-end gap-1.5">
                        <RowAction
                          label="ربط التصنيفات"
                          icon={<Link2 className="w-4 h-4" />}
                          onClick={() => router.push({ name: 'category-map', storeId: r.storeId })}
                        />
                        <RowAction
                          label="تصدير إلى ترندسي"
                          icon={<FileUp className="w-4 h-4" />}
                          onClick={() => router.push({ name: 'trendsy-export', storeId: r.storeId })}
                        />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[var(--border)] bg-[var(--surface-variant)] font-bold">
                <td className="px-2 py-3 text-[var(--text)]">{filtered ? 'مجموع المعروض' : 'المجموع'}</td>
                <td className="px-2 py-3 text-center tnum text-[var(--text)]">{formatNumber(totals.total)}</td>
                <td className="px-2 py-3 text-center tnum text-[var(--warning)]">{formatNumber(totals.unpriced)}</td>
                <td className="px-2 py-3 text-center tnum text-[var(--green)]">{formatNumber(totals.priced)}</td>
                <td className="px-2 py-3">
                  <RatioBar part={totals.priced} total={totals.total} label="نسبة التسعير" />
                </td>
                <td className="px-2 py-3 text-center tnum text-[var(--green)]">{formatNumber(totals.ready)}</td>
                <td className="px-2 py-3">
                  <RatioBar part={totals.ready} total={totals.total} label="نسبة الجاهزية" />
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

function RowAction({ label, icon, onClick }: { label: string; icon: React.ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="grid place-items-center w-8 h-8 shrink-0 rounded-lg btn-quiet active:scale-95"
    >
      {icon}
    </button>
  );
}
