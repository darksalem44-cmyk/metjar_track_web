'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, Download, FileUp, ImageOff, Info, Package } from 'lucide-react';
import { LoadError } from '@/components/accounts/AccountParts';
import { useLoad } from '@/components/accounts/useLoad';
import { useProfile } from '@/components/ProfileContext';
import { useRouter, type ExportInputs, type View } from '@/components/RouterContext';
import { Button, CenteredSpinner, EmptyState, PageHeader, StatCard } from '@/components/ui/controls';
import { TextField } from '@/components/ui/fields';
import StorePickerDialog, { type PickedStore } from '@/components/ui/StorePickerDialog';
import { canEditStore, fetchStoreById } from '@/lib/data/stores';
import { fetchExportProducts, loadTrendsyReference } from '@/lib/data/trendsy';
import { downloadTextFile } from '@/lib/export';
import { formatNumber, numericInput, parseNumber } from '@/lib/format';
import {
  buildTrendsyFiles,
  DEFAULT_STOCK,
  hasUnlikelyRate,
  planExport,
  type ExportGroup,
  type ExportParams,
  type ExportPlan,
  type ExportProduct,
} from '@/lib/trendsy/csv';
import { MAX_STOCK } from '@/lib/trendsy/draft';
import { indexReference, type TrendsyIndex } from '@/lib/trendsy/reference';
import { productsText } from '@/lib/trendsy/storeStats';
import type { Store } from '@/lib/types';
import { cn } from '@/lib/utils';
import { PickerField } from './FieldParts';

/** المتصفح يتجاهل تنزيلات متتالية في اللحظة نفسها. */
const DOWNLOAD_GAP_MS = 400;

const NEW_INPUTS: ExportInputs = { usdRate: '', tryRate: '', stock: String(DEFAULT_STOCK) };

interface StoreExport {
  store: PickedStore & Pick<Store, 'trendsyCategoryIds'>;
  products: ExportProduct[];
  index: TrendsyIndex;
}

async function loadStoreExport(storeId: string): Promise<StoreExport> {
  const [store, products, reference] = await Promise.all([
    fetchStoreById(storeId),
    fetchExportProducts(storeId),
    // أعمدة الملف هي حقول التصنيف في ترندسي، فتُطلب أحدث نسخة منها
    loadTrendsyReference({ fresh: true }),
  ]);
  if (!store) throw 'المتجر غير موجود';
  return { store, products, index: indexReference(reference) };
}

/** الكمية الافتراضية المكتوبة، أو null إن لم تصلح. */
export function stockQuantity(text: string): number | null {
  const value = parseNumber(text);
  return value !== null && Number.isInteger(value) && value >= 0 && value <= MAX_STOCK ? value : null;
}

/** «تصدير إلى ترندسي»: ملفات الاستيراد الجماعي لمنتجات متجر واحد، ملف لكل تصنيف. */
export default function TrendsyExportPage({ storeId, inputs: saved }: { storeId?: string; inputs?: ExportInputs }) {
  const router = useRouter();
  const profile = useProfile();
  const [picking, setPicking] = useState(false);
  /** المتجر المختار من القائمة: اسمه يظهر قبل وصول منتجاته. */
  const [picked, setPicked] = useState<PickedStore | null>(null);
  const [inputs, setInputs] = useState(saved ?? NEW_INPUTS);
  const { usdRate, tryRate, stock } = inputs;

  const { data, loading, error, reload } = useLoad<StoreExport | null>(
    storeId ?? '',
    async (apply) => apply(storeId ? await loadStoreExport(storeId) : null),
    'تعذّر تحميل منتجات المتجر',
  );
  // أثناء تحميل متجر جديد، وبعد فشله، تبقى نتيجة السابق في data
  const current = loading || error ? null : data;
  const storeName = [data?.store, picked].find((store) => store?.id === storeId)?.name;

  const select = (store: PickedStore | null) => {
    setPicked(store);
    router.replace({ name: 'trendsy-export', ...(store && { storeId: store.id }) });
  };

  /** تصحيح المنتجات أو المتجر ثم الرجوع يجد أسعار الصرف والكمية كما كُتبت. */
  const goFix = (view: View) => {
    router.replace({ name: 'trendsy-export', storeId, inputs });
    router.push(view);
  };

  const sells = (currency: string) => !!current?.products.some((p) => p.currency === currency);
  const [sellsUsd, sellsTry] = [sells('USD'), sells('TRY')];
  const defaultStock = stockQuantity(stock);
  const params: ExportParams = useMemo(
    // سعر كُتب لمتجر سابق وحقله لا يظهر الآن لا يُحسب
    () => ({ usdRate: sellsUsd ? usdRate : '', tryRate: sellsTry ? tryRate : '', defaultStock: defaultStock ?? DEFAULT_STOCK }),
    [sellsUsd, usdRate, sellsTry, tryRate, defaultStock],
  );
  const unlikelyRate = hasUnlikelyRate(params);
  const plan = useMemo(() => current && planExport(current.products, params, current.index), [current, params]);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="تصدير إلى ترندسي"
        subtitle="ملفات CSV للاستيراد الجماعي في ترندسي"
        onBack={storeId || router.canPop ? () => router.pop() : undefined}
      />

      <div className="card mb-4 space-y-4 p-4">
        <PickerField
          label="المتجر"
          text={storeName ?? (!storeId ? '' : error ? '—' : '...')}
          placeholder="اختر المتجر"
          onOpen={() => setPicking(true)}
          onClear={() => select(null)}
        />
        {current && current.products.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {sellsUsd && (
              <TextField
                label="سعر صرف الدولار بالليرة"
                hint="بالليرة السورية الجديدة، مثلاً 122"
                inputMode="decimal"
                value={usdRate}
                onChange={(e) => setInputs({ ...inputs, usdRate: numericInput(e.target.value) })}
              />
            )}
            {sellsTry && (
              <TextField
                label="سعر صرف الليرة التركية"
                hint="بالليرة السورية الجديدة، مثلاً 2.9"
                inputMode="decimal"
                value={tryRate}
                onChange={(e) => setInputs({ ...inputs, tryRate: numericInput(e.target.value) })}
              />
            )}
            <TextField
              label="كمية افتراضية للأصناف بلا كمية"
              inputMode="numeric"
              value={stock}
              onChange={(e) => setInputs({ ...inputs, stock: numericInput(e.target.value) })}
              error={defaultStock === null ? 'الكمية عدد صحيح من 0 إلى 1,000,000' : null}
            />
          </div>
        )}
        {unlikelyRate && (
          <Warning>يبدو أن سعر الصرف بالليرة القديمة. اكتبه بالليرة الجديدة (مثلاً 122 للدولار)</Warning>
        )}
      </div>

      {!storeId ? (
        <EmptyState icon={<FileUp />} title="اختر متجراً لتصدير منتجاته" />
      ) : error ? (
        <LoadError message={error} onRetry={reload} />
      ) : !current || !plan ? (
        <CenteredSpinner label="جارٍ تحميل المنتجات..." />
      ) : current.products.length === 0 ? (
        <EmptyState icon={<Package />} title="لا توجد منتجات في هذا المتجر" />
      ) : (
        <>
          {current.store.trendsyCategoryIds.length === 0 && (
            // عمود trendsy_missing لا يذكر ذلك على المنتجات، فتبدو جاهزة
            <Warning className="mb-4">
              <p>لم تُحدَّد التصنيفات الرئيسية للمتجر. ترندسي يرفض الملف إن لم تكن تصنيفات المنتجات ضمن تصنيفات المتجر.</p>
              {canEditStore(profile) && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2"
                  onClick={() => goFix({ name: 'store-form', storeId: current.store.id })}
                >
                  تعديل المتجر
                </Button>
              )}
            </Warning>
          )}
          <ExportSummary
            plan={plan}
            onShowNotReady={() =>
              goFix({ name: 'products', scope: { type: 'store', storeId: current.store.id }, status: 'unexportable' })
            }
          />
          <ExportFiles plan={plan} params={params} data={current} disabled={defaultStock === null || unlikelyRate} />
        </>
      )}

      {picking && <StorePickerDialog selectedId={storeId} onPick={select} onClose={() => setPicking(false)} />}
    </div>
  );
}

function Warning({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div
      role="alert"
      className={cn(
        'flex items-start gap-2 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-surface)] p-3 text-[12px] font-semibold leading-relaxed text-[var(--warning)]',
        className,
      )}
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** ما يدخل الملفات وما لا يدخلها ولماذا، وما يُكمَل في ترندسي بعد الاستيراد. */
export function ExportSummary({ plan, onShowNotReady }: { plan: ExportPlan; onShowNotReady: () => void }) {
  const notes = [
    plan.missingRate > 0 && `منتجات تنتظر سعر الصرف: ${formatNumber(plan.missingRate)}`,
    plan.multiOption > 0 &&
      `منتجات بأكثر من صنف: ${formatNumber(plan.multiOption)} — أدخلها من معالج المنتج في ترندسي لأن ملف الاستيراد يحمل صنفاً واحداً`,
  ].filter((note) => note !== false);
  const afterImport = [
    [plan.withUnit, 'بوحدة بيع', 'اختر الوحدة في ترندسي بعد الاستيراد'],
    [plan.withExtraCategories, 'بتصنيفات إضافية', 'أضفها في ترندسي'],
    [plan.alwaysAvailable, '«متوفر دائماً»', 'كميتها في الملف 9999'],
    [plan.repeatedSkus, 'برمز مكرر على منتج آخر', 'أُضيفت لاحقة إلى الرمز'],
  ] as const;
  return (
    <section className="mb-4 space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="قابلة للتصدير" value={formatNumber(plan.exportable)} tint="success" />
        <StatCard label="غير جاهزة" value={formatNumber(plan.notReady)} tint={plan.notReady > 0 ? 'warning' : 'neutral'} />
      </div>
      {plan.notReady > 0 && (
        <Button variant="outline" size="sm" onClick={onShowNotReady} className="w-full">
          عرض المنتجات غير الجاهزة
        </Button>
      )}
      <ul className="space-y-1.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
        {notes.map((note) => (
          <li key={note} className="flex items-start gap-1.5 text-[var(--warning)]">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {note}
          </li>
        ))}
        <li className="flex items-start gap-1.5">
          <ImageOff className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          الصور لا تدخل في الملف: أضفها في ترندسي بعد الاستيراد
        </li>
        {afterImport.map(
          ([count, group, note]) =>
            count > 0 && (
              <li key={group} className="flex items-start gap-1.5">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {`منتجات ${group}: ${formatNumber(count)} — ${note}`}
              </li>
            ),
        )}
      </ul>
    </section>
  );
}

/** ملف لكل تصنيف نهائي: ترندسي يستورد تصنيفاً واحداً في المرة. */
function ExportFiles({
  plan,
  params,
  data,
  disabled,
}: {
  plan: ExportPlan;
  params: ExportParams;
  data: StoreExport;
  disabled: boolean;
}) {
  const [downloading, setDownloading] = useState(false);

  const download = async (groups: ExportGroup[]) => {
    setDownloading(true);
    try {
      const files = groups.flatMap((group) =>
        buildTrendsyFiles({ ...group, skus: plan.skus, params, labels: data.index, storeName: data.store.name }),
      );
      for (const [i, file] of files.entries()) {
        if (i > 0) await new Promise((resolve) => setTimeout(resolve, DOWNLOAD_GAP_MS));
        downloadTextFile(file.name, file.content);
      }
    } finally {
      setDownloading(false);
    }
  };

  if (plan.groups.length === 0) return <EmptyState icon={<FileUp />} title="لا توجد منتجات قابلة للتصدير" />;
  return (
    <section className="card overflow-hidden">
      <div className="flex items-center gap-3 border-b border-[var(--border)] p-4">
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-bold text-[var(--text)]">ملفات الاستيراد</h2>
          <p className="text-[11px] text-[var(--text-secondary)]">ملف لكل تصنيف في ترندسي</p>
        </div>
        {plan.groups.length > 1 && (
          <Button size="sm" onClick={() => download(plan.groups)} disabled={disabled} loading={downloading} icon={<Download className="h-4 w-4" />}>
            تنزيل الكل
          </Button>
        )}
      </div>
      <ul className="divide-y divide-[var(--border)]">
        {plan.groups.map((group) => (
          <li key={group.category.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="break-words text-[13px] font-semibold text-[var(--text)]">{group.category.pathAr}</p>
              <p className="text-[11px] text-[var(--text-secondary)]">{productsText(group.products.length)}</p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => download([group])}
              disabled={disabled || downloading}
              aria-label={`تنزيل ${group.category.pathAr}`}
              icon={<Download className="h-4 w-4" />}
            >
              تنزيل
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
