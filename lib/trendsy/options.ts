import { formatPrice, formatUnit } from '@/lib/format';
import type { Product, ProductOption } from '@/lib/types';
import { emptyLabels, type TrendsyLabels } from './reference';
import { parseValues, serialiseValues, unknownKeys, valueText } from './values';

export const MAX_OPTIONS = 100;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const KNOWN_KEYS = new Set([
  'key', 'name', 'values', 'price', 'compare_at', 'stock_qty', 'track_quantity', 'sku', 'unit', 'unit_value',
]);

const numberOrNull = (raw: unknown): number | null =>
  raw === null || raw === undefined || !Number.isFinite(Number(raw)) ? null : Number(raw);

const textOrNull = (raw: unknown): string | null => (typeof raw === 'string' && raw.trim() ? raw : null);

// ─────────────── التخزين ───────────────

/** يقرأ عمود products.options كما هو مخزّن. */
export function parseOptions(raw: unknown): ProductOption[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Record<string, unknown>[])
    .filter((o) => o && typeof o === 'object')
    .map((o) => {
      const extra = unknownKeys(o, KNOWN_KEYS);
      return {
        key: String(o.key ?? ''),
        name: textOrNull(o.name),
        values: parseValues(o.values),
        price: numberOrNull(o.price),
        compareAt: numberOrNull(o.compare_at),
        stockQty: numberOrNull(o.stock_qty),
        trackQuantity: o.track_quantity !== false,
        sku: textOrNull(o.sku),
        unit: textOrNull(o.unit),
        unitValue: numberOrNull(o.unit_value),
        ...(extra && { extra }),
      };
    });
}

function serialiseOption(o: ProductOption): Record<string, unknown> {
  // قيد قاعدة البيانات: الوحدة وكميتها معاً أو لا شيء
  const hasUnit = !!o.unit && o.unitValue !== null && o.unitValue > 0;
  return {
    ...o.extra,
    key: o.key,
    name: o.name?.trim() || null,
    values: serialiseValues(o.values),
    price: o.price,
    compare_at: o.compareAt,
    stock_qty: o.trackQuantity ? o.stockQty : null,
    track_quantity: o.trackQuantity,
    sku: o.sku?.trim() || null,
    unit: hasUnit ? o.unit : null,
    unit_value: hasUnit ? o.unitValue : null,
  };
}

/** الأصناف بصيغة التخزين. المفاتيح المولّدة من الأعمدة القديمة تُستبدل بمعرّفات جديدة. */
export function serialiseOptions(options: ProductOption[], productId?: string): Record<string, unknown>[] {
  return options.map((o) => ({
    ...serialiseOption(o),
    key: UUID.test(o.key) && o.key !== productId ? o.key : crypto.randomUUID(),
  }));
}

/** هل تُخزَّن القائمتان بالصورة نفسها؟ */
export function sameOptions(a: ProductOption[], b: ProductOption[]): boolean {
  return JSON.stringify(a.map(serialiseOption)) === JSON.stringify(b.map(serialiseOption));
}

// ─────────────── القراءة ───────────────

export function newOption(): ProductOption {
  return {
    key: crypto.randomUUID(),
    name: null,
    values: [],
    price: null,
    compareAt: null,
    stockQty: null,
    trackQuantity: true,
    sku: null,
    unit: null,
    unitValue: null,
  };
}

type OptionSource = Pick<Product, 'id' | 'price' | 'unit' | 'unitValue' | 'variants' | 'priceOptions' | 'options'>;

/** ما يُباع من المنتج: options إن وُجدت، وإلا أصناف مكافئة للأعمدة القديمة. */
export function effectiveOptions(product: OptionSource): ProductOption[] {
  if (product.options.length > 0) return product.options;

  const legacy = (suffix: string, price: number, unit?: string, unitValue?: number): ProductOption => ({
    ...newOption(),
    key: `${product.id}${suffix}`,
    price: price > 0 ? price : null,
    unit: unit ?? null,
    unitValue: unitValue ?? null,
  });

  const base = legacy('', product.price, product.unit, product.unitValue);
  const capacities = product.priceOptions.map((o, i) => legacy(`:p${i}`, o.price, o.unit, o.unitValue));
  if (product.variants.length < 2) {
    return [{ ...base, name: product.variants[0] ?? null }, ...capacities];
  }
  const variants = product.variants.map((name, i) => ({ ...base, key: `${product.id}:v${i}`, name }));
  return capacities.length > 0 ? [base, ...capacities, ...variants] : variants;
}

/** عنوان الصنف: اسمه، أو قيم خصائصه، أو سعته، أو نص فارغ. */
export function optionLabel(option: ProductOption, labels: TrendsyLabels): string {
  if (option.name?.trim()) return option.name.trim();
  const fromValues = option.values
    .filter((v) => v.boolean === undefined)
    .map((v) => valueText(v, labels))
    .filter(Boolean)
    .join(' · ');
  if (fromValues) return fromValues;
  return option.unit ? formatUnit(option.unitValue, option.unit, { [option.unit]: labels.unitSymbol(option.unit) }) : '';
}

/** عنوان بطاقة الصنف في النموذج والتفاصيل: «صنف 2» لصنف لا عنوان له. */
export function optionTitle(option: ProductOption, index: number, labels: TrendsyLabels): string {
  return optionLabel(option, labels) || `صنف ${index + 1}`;
}

// ─────────────── الأعمدة القديمة ───────────────

/**
 * الأعمدة التي تقرؤها النسخ الأقدم من التطبيقين، مشتقة من الأصناف. labels: null حين لا تتوفر المراجع:
 * رموز القيم ليست أسماء أصناف، فيغيب عندها variants ويبقى المخزّن كما هو.
 */
export function legacyColumns(options: ProductOption[], labels: TrendsyLabels | null) {
  const prices = options.map((o) => o.price ?? 0);
  const [first] = options;
  const hasUnit = !!first?.unit && first.unitValue !== null && first.unitValue > 0;
  const named = options.length > 1 || !!first?.name?.trim();
  const variants = named ? [...new Set(options.map((o) => optionLabel(o, labels ?? emptyLabels)).filter(Boolean))] : [];
  const readable = !!labels || !named || options.every((o) => o.name?.trim());
  return {
    price: prices.length > 0 && prices.every((p) => p > 0) ? Math.min(...prices) : 0,
    unit_value: hasUnit ? first.unitValue : null,
    unit: hasUnit ? first.unit : null,
    ...(readable && { variants }),
    price_options: [] as { unit_value: number; unit: string; price: number }[],
  };
}

// ─────────────── السعر للعرض ───────────────

type PriceSource = OptionSource & { currency: string };

export interface ProductPrice {
  /** «85,000 ل.س» أو «من 85,000 ل.س» أو «بلا سعر». */
  text: string;
  /** false: يُعرض النص بلون التحذير. */
  priced: boolean;
  /** السعر قبل الخصم لأرخص صنف (يُعرض مشطوباً)، إن وُجد. */
  compareAt?: string;
}

export function productPrice(product: PriceSource): ProductPrice {
  const priced = effectiveOptions(product)
    .filter((o) => (o.price ?? 0) > 0)
    .sort((a, b) => a.price! - b.price!);
  if (priced.length === 0) return { text: 'بلا سعر', priced: false };
  const [cheapest] = priced;
  const text = formatPrice(cheapest.price!, product.currency);
  return {
    text: priced[priced.length - 1].price !== cheapest.price ? `من ${text}` : text,
    priced: true,
    ...(cheapest.compareAt !== null && { compareAt: formatPrice(cheapest.compareAt, product.currency) }),
  };
}

export function formatProductPrice(product: PriceSource): string {
  return productPrice(product).text;
}
