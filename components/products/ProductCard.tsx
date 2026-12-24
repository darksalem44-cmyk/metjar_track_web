import { MissingDot } from '@/components/trendsy/Readiness';
import { Chip } from '@/components/ui/controls';
import { ResolvedImage } from '@/components/ui/images';
import { formatUnit } from '@/lib/format';
import { effectiveOptions, productPrice } from '@/lib/trendsy/options';
import type { TrendsyLabels } from '@/lib/trendsy/reference';
import type { Product } from '@/lib/types';
import { cn, countText } from '@/lib/utils';

/** «صنفان»، «3 أصناف»، «11 صنفاً». */
export const optionsCountText = (count: number) => countText(count, 'صنف واحد', 'صنفان', 'أصناف', 'صنفاً', 'صنف');

/** بطاقة المنتج في القوائم. */
export function ProductCard({
  product,
  labels,
  showStore = false,
  onOpen,
}: {
  product: Product;
  labels: TrendsyLabels;
  /** للقوائم التي تجمع متاجر عدة. */
  showStore?: boolean;
  onOpen: () => void;
}) {
  const price = productPrice(product);
  const options = effectiveOptions(product);
  const [{ unit, unitValue }] = options;
  // سعة الصنف الوحيد؛ ومع أصناف عدة عددها، فسعة أولها ليست سعة المنتج
  const sold =
    options.length > 1
      ? optionsCountText(options.length)
      : unit && formatUnit(unitValue, unit, { [unit]: labels.unitSymbol(unit) });
  const storeName = showStore ? product.storeName : undefined;
  return (
    <button type="button" onClick={onOpen} className="flex flex-col text-start card card-hover overflow-hidden">
      <div className="h-32 w-full shrink-0 bg-[var(--surface-variant)] relative">
        <ResolvedImage src={product.imageUrls[0]} alt={product.name} className="w-full h-full" />
        {product.isBestSeller && (
          <span className="absolute top-2 start-2">
            <Chip tone="orange" label="الأكثر مبيعاً" />
          </span>
        )}
      </div>
      <div className="w-full p-3.5">
        <p className="text-[13px] font-bold text-[var(--text)] truncate">{product.name}</p>
        {(storeName || sold) && (
          <p className="mt-0.5 truncate text-[11px] text-[var(--text-secondary)]">
            {storeName && <bdi>{storeName}</bdi>}
            {storeName && sold && ' · '}
            {sold}
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <span className="min-w-0">
            {/* bdi: كل سعر معزول، فلا تختلط رموز العملات بين السعرين */}
            <bdi className={cn('text-[13px] font-bold', price.priced ? 'text-[var(--primary)]' : 'text-[var(--warning)]')}>
              {price.text}
            </bdi>
            {price.compareAt && (
              <s className="ms-1.5 inline-block text-[11px] text-[var(--text-muted)]">
                <bdi>{price.compareAt}</bdi>
              </s>
            )}
          </span>
          <MissingDot missing={product.trendsyMissing} />
        </div>
      </div>
    </button>
  );
}
