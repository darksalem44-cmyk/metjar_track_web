import { localDate, normalizeNumberText } from '@/lib/format';
import type { AttributeValue, CurrencyCode, ProductOption, TrendsyCategory } from '@/lib/types';
import { optionLabel } from './options';
import type { TrendsyIndex, TrendsyLabels } from './reference';
import { findValue } from './values';

/** حدود ملف الاستيراد الواحد في ترندسي: 2000 صف و5 ميغابايت (بهامش أمان). */
export const CSV_MAX_ROWS = 2000;
export const CSV_MAX_BYTES = 5_000_000;
export const DEFAULT_STOCK = 10;
/** أعلى سعر صرف معقول بالليرة الجديدة لكل عملة؛ ما فوقه كُتب غالباً بالليرة القديمة (13,250 و312.5). */
const MAX_LIKELY_RATE = { USD: 1000, TRY: 100 };
/** أقل سعر يقبله ترندسي لعملة محوَّلة: 10 ليرات. */
const MIN_CONVERTED_MINOR = BigInt(1000);
/** كمية الصنف «المتوفر دائماً»: ملف الاستيراد لا يعرف إلا الأعداد. */
const ALWAYS_AVAILABLE_STOCK = 9999;
const SKU_MAX = 50;
const VARIANT_NAME_MAX = 200;

const BASE_COLUMNS = [
  'name_ar', 'name_en', 'description_ar', 'description_en', 'variant_name_ar', 'variant_name_en',
  'sku', 'price_minor', 'compare_at_minor', 'stock_qty',
];

export interface ExportProduct {
  id: string;
  name: string;
  nameEn?: string;
  description?: string;
  descriptionEn?: string;
  currency: CurrencyCode;
  trendsyCategoryId?: string;
  extraCategoryIds?: string[];
  attributes: AttributeValue[];
  /** الأصناف الفعلية (effectiveOptions). */
  options: ProductOption[];
  missing: string[];
}

export interface ExportParams {
  /** سعر الصرف بالليرة كما كُتب، أو فارغ إن لم يُدخل. */
  usdRate?: string;
  tryRate?: string;
  /** كمية الأصناف التي بلا كمية. */
  defaultStock: number;
}

// ─────────────── أسعار بحساب عشري دقيق ───────────────

interface Decimal {
  digits: bigint;
  scale: number;
}

function toDecimal(value: string | number): Decimal | null {
  // toFixed يزيل الصيغة الأسية (1e-7)، والأصفار الزائدة لا تؤثر على القيمة
  const text = normalizeNumberText(typeof value === 'number' && /e/i.test(String(value)) ? value.toFixed(10) : String(value));
  if (text === null) return null;
  const [whole, fraction = ''] = text.split('.');
  return { digits: BigInt(whole + fraction), scale: fraction.length };
}

/** قسمة أعداد موجبة مع التقريب للأقرب (النصف للأعلى). */
function divideRounded(value: bigint, by: bigint): bigint {
  return (value * BigInt(2) + by) / (by * BigInt(2));
}

const pow10 = (n: number) => BigInt(`1${'0'.repeat(n)}`);

function currencyRate(currency: CurrencyCode, params: ExportParams): Decimal | null {
  const typed = currency === 'USD' ? params.usdRate : params.tryRate;
  const rate = typed ? toDecimal(typed) : null;
  return rate && rate.digits > BigInt(0) ? rate : null;
}

/** هل كُتب أحد سعري الصرف بالليرة القديمة على ما يبدو (13,250 بدل 132.5). */
export function hasUnlikelyRate(params: ExportParams): boolean {
  return (['USD', 'TRY'] as const).some((currency) => {
    const rate = currencyRate(currency, params);
    return !!rate && rate.digits > BigInt(MAX_LIKELY_RATE[currency]) * pow10(rate.scale);
  });
}

/**
 * السعر بالقروش كعدد صحيح. الليرة ×100، والعملة الأجنبية تُحوَّل أولاً وتُقرَّب إلى أقرب 10 ليرات
 * (ولا تنزل عنها). null إن كان السعر غير موجود أو سعر الصرف ناقصاً.
 */
export function priceMinor(price: number | null, currency: CurrencyCode, params: ExportParams): bigint | null {
  const amount = price === null ? null : toDecimal(price);
  if (!amount) return null;
  if (currency === 'SYP') return divideRounded(amount.digits * BigInt(100), pow10(amount.scale));
  const rate = currencyRate(currency, params);
  if (!rate) return null;
  const minor = divideRounded(amount.digits * rate.digits, pow10(amount.scale + rate.scale + 1)) * BigInt(1000);
  return minor < MIN_CONVERTED_MINOR ? MIN_CONVERTED_MINOR : minor;
}

// ─────────────── الرموز ───────────────

const hexId = (id: string, length: number) => id.replace(/-/g, '').toUpperCase().slice(0, length);

/**
 * رمز كل منتج في ملفات الاستيراد. ترندسي يعرف المنتج برمزه داخل المتجر كله، ويعدّل المنتج الذي يحمل
 * الرمز بدل أن يضيف غيره؛ لذلك يُحسب على كل منتجات المتجر لا على ملف واحد، ولا يتغيّر بين تصدير وآخر:
 * الرمز الذي يتكرر بين منتجين يأخذ أول 6 خانات من معرّف كل منهما. «ab-12» و«AB-12» رمز واحد في ترندسي.
 */
export function trendsySkus(storeProducts: Pick<ExportProduct, 'id' | 'options'>[]): Map<string, string> {
  const owners = new Map<string, Set<string>>();
  for (const { id, options } of storeProducts) {
    for (const { sku } of options) {
      const code = sku?.toLowerCase();
      if (code) owners.set(code, (owners.get(code) ?? new Set()).add(id));
    }
  }
  return new Map(
    storeProducts.map(({ id, options: [{ sku }] }) => {
      if (!sku) return [id, `MT-${hexId(id, 12)}`];
      return [id, owners.get(sku.toLowerCase())!.size > 1 ? `${sku.slice(0, SKU_MAX - 7)}-${hexId(id, 6)}` : sku];
    }),
  );
}

// ─────────────── الملف ───────────────

/** بلا تعطيل صيغ Excel (csvRow): الملف يقرؤه ترندسي، وأي علامة زائدة تدخل في الاسم. */
function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function valueCell(value: AttributeValue | undefined): string {
  if (!value) return '';
  if (value.optionCodes) return value.optionCodes.join('|');
  if (value.boolean !== undefined) return String(value.boolean);
  return value.number ?? value.text ?? '';
}

/**
 * عنوان الصنف أو اسم المنتج، ومعه السعة إن لم يذكرها: ليس في الملف عمود لوحدة البيع، والاسم مكانها الوحيد.
 */
function variantName(product: ExportProduct, option: ProductOption, labels: TrendsyLabels): string {
  const label = optionLabel(option, labels);
  if (!label) return product.name;
  const capacity = optionLabel({ ...option, name: null, values: [] }, labels);
  const full = `${label} · ${capacity}`;
  return !capacity || label.includes(capacity) || full.length > VARIANT_NAME_MAX ? label : full;
}

interface CsvInput {
  category: Pick<TrendsyCategory, 'fields' | 'slug'>;
  /** منتجات بصنف واحد لكل منها؛ الملف يحمل الصنف الأول فقط. */
  products: ExportProduct[];
  /** من trendsySkus لكل منتجات المتجر. */
  skus: Map<string, string>;
  params: ExportParams;
  labels: TrendsyLabels;
}

const csvLine = (cells: string[]) => `${cells.map(csvCell).join(',')}\r\n`;

function productLine(product: ExportProduct, { category, skus, params, labels }: CsvInput): string {
  const [option] = product.options;
  const price = priceMinor(option.price, product.currency, params);
  const compareAt = priceMinor(option.compareAt, product.currency, params);
  return csvLine([
    product.name,
    product.nameEn ?? '',
    product.description ?? '',
    // ترندسي يرفض الصف إن وصل وصف إنجليزي بلا اسم إنجليزي
    product.nameEn ? product.descriptionEn ?? '' : '',
    variantName(product, option, labels),
    '',
    skus.get(product.id)!,
    price === null ? '' : String(price),
    price !== null && compareAt !== null && compareAt > price ? String(compareAt) : '',
    String(option.trackQuantity ? option.stockQty ?? params.defaultStock : ALWAYS_AVAILABLE_STOCK),
    ...category.fields.map((f) => valueCell(findValue(f.level === 'variant' ? option.values : product.attributes, f.code))),
  ]);
}

/** اسم المتجر داخل اسم الملف: بلا محارف تمنعها أنظمة الملفات، والفراغات شرطات. */
export function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().replace(/\s+/g, '-') || 'store';
}

export interface CsvFile {
  name: string;
  content: string;
  rows: number;
}

const encoder = new TextEncoder();
const byteLength = (text: string) => encoder.encode(text).length;

/**
 * ملفات التصنيف: UTF-8 مع BOM وأسطر CRLF. ملف واحد، أو عدة ملفات بلاحقة -1 و-2 عند تجاوز حدود ترندسي.
 */
export function buildTrendsyFiles(input: CsvInput & { storeName: string; date?: Date }): CsvFile[] {
  const { category, products, storeName, date = new Date() } = input;
  const header = `\ufeff${csvLine([...BASE_COLUMNS, ...category.fields.map((f) => `attr_${f.code}`)])}`;
  const parts: string[][] = [];
  let bytes = 0;
  for (const product of products) {
    const line = productLine(product, input);
    const lineBytes = byteLength(line);
    if (parts.length === 0 || parts[parts.length - 1].length === CSV_MAX_ROWS || bytes + lineBytes > CSV_MAX_BYTES) {
      parts.push([]);
      bytes = byteLength(header);
    }
    parts[parts.length - 1].push(line);
    bytes += lineBytes;
  }

  const name = `trendsy_${category.slug}_${sanitizeFileName(storeName)}_${localDate(date)}`;
  return parts.map((lines, i) => ({
    name: `${name}${parts.length > 1 ? `-${i + 1}` : ''}.csv`,
    content: header + lines.join(''),
    rows: lines.length,
  }));
}

// ─────────────── ما يمكن تصديره ───────────────

/** ترندسي يستورد تصنيفاً نهائياً واحداً في كل ملف. */
export interface ExportGroup {
  category: TrendsyCategory;
  products: ExportProduct[];
}

export interface ExportPlan {
  /** بترتيب التصنيفات في ترندسي. */
  groups: ExportGroup[];
  exportable: number;
  /** منتجات ينقصها شيء غير العملة. */
  notReady: number;
  /** جاهزة لكنها بأكثر من صنف، فلا يحملها ملف الاستيراد. */
  multiOption: number;
  /** جاهزة لكن سعر صرف عملتها لم يُدخل. */
  missingRate: number;
  /** رمز كل منتج في المتجر، من trendsySkus. */
  skus: Map<string, string>;
  /** قابلة للتصدير ورمزها مكتوب على منتج آخر في المتجر، فأُضيفت إليه لاحقة. */
  repeatedSkus: number;
  /** ما لا يحمله الملف ويُضبط في ترندسي بعد الاستيراد: وحدة البيع، والتصنيفات الإضافية، و«متوفر دائماً». */
  withUnit: number;
  withExtraCategories: number;
  alwaysAvailable: number;
}

export function planExport(products: ExportProduct[], params: ExportParams, index: TrendsyIndex): ExportPlan {
  const byCategory = new Map<TrendsyCategory, ExportProduct[]>();
  const skus = trendsySkus(products);
  const plan: ExportPlan = {
    groups: [], exportable: 0, notReady: 0, multiOption: 0, missingRate: 0,
    skus, repeatedSkus: 0, withUnit: 0, withExtraCategories: 0, alwaysAvailable: 0,
  };
  for (const product of products) {
    const category = index.category(product.trendsyCategoryId);
    if (!category || product.missing.some((code) => code !== 'currency')) plan.notReady += 1;
    else if (product.options.length !== 1) plan.multiOption += 1;
    else if (product.currency !== 'SYP' && !currencyRate(product.currency, params)) plan.missingRate += 1;
    else {
      const [option] = product.options;
      plan.exportable += 1;
      if (option.sku && option.sku !== skus.get(product.id)) plan.repeatedSkus += 1;
      if (option.unit) plan.withUnit += 1;
      if (product.extraCategoryIds?.length) plan.withExtraCategories += 1;
      if (!option.trackQuantity) plan.alwaysAvailable += 1;
      byCategory.set(category, [...(byCategory.get(category) ?? []), product]);
    }
  }
  plan.groups = [...byCategory]
    .map(([category, list]) => ({ category, products: list }))
    .sort((a, b) => a.category.sort - b.category.sort);
  return plan;
}
