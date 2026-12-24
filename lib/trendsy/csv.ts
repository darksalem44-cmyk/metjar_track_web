import { normalizeNumberText } from '@/lib/format';
import type { AttributeValue, CurrencyCode, ProductOption, TrendsyCategory } from '@/lib/types';
import { optionLabel } from './options';
import type { TrendsyIndex, TrendsyLabels } from './reference';
import { findValue } from './values';

/** أقصى عدد صفوف يقبله استيراد ترندسي في الملف الواحد. */
export const CSV_MAX_ROWS = 2000;
export const DEFAULT_STOCK = 10;
/** كمية الصنف «المتوفر دائماً»: ملف الاستيراد لا يعرف إلا الأعداد. */
const ALWAYS_AVAILABLE_STOCK = 9999;
const SKU_MAX = 50;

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

/**
 * السعر بالقروش كعدد صحيح. الليرة ×100، والعملة الأجنبية تُحوَّل أولاً وتُقرَّب إلى أقرب 10 ليرات.
 * null إن كان السعر غير موجود أو سعر الصرف ناقصاً.
 */
export function priceMinor(price: number | null, currency: CurrencyCode, params: ExportParams): bigint | null {
  const amount = price === null ? null : toDecimal(price);
  if (!amount) return null;
  if (currency === 'SYP') return divideRounded(amount.digits * BigInt(100), pow10(amount.scale));
  const rate = currencyRate(currency, params);
  if (!rate) return null;
  const tens = divideRounded(amount.digits * rate.digits, pow10(amount.scale + rate.scale + 1));
  return tens * BigInt(1000);
}

// ─────────────── الملف ───────────────

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function valueCell(value: AttributeValue | undefined): string {
  if (!value) return '';
  if (value.optionCodes) return value.optionCodes.join('|');
  if (value.boolean !== undefined) return String(value.boolean);
  return value.number ?? value.text ?? '';
}

/** رمز الصنف، أو رمز مشتق من معرّف المنتج، مع لاحقة -2 وما بعدها إن تكرر. */
function uniqueSku(product: ExportProduct, option: ProductOption, used: Set<string>): string {
  const base = option.sku ?? `MT-${product.id.replace(/-/g, '').slice(0, 12).toUpperCase()}`;
  let sku = base;
  for (let n = 2; used.has(sku); n++) sku = `${base.slice(0, SKU_MAX - String(n).length - 1)}-${n}`;
  used.add(sku);
  return sku;
}

interface CsvInput {
  category: Pick<TrendsyCategory, 'fields'>;
  /** منتجات بصنف واحد لكل منها؛ الملف يحمل الصنف الأول فقط. */
  products: ExportProduct[];
  params: ExportParams;
  labels: TrendsyLabels;
}

function buildRows({ category, products, params, labels }: CsvInput): string[] {
  const skus = new Set<string>();
  return products.map((product) => {
    const [option] = product.options;
    const price = priceMinor(option.price, product.currency, params);
    const compareAt = priceMinor(option.compareAt, product.currency, params);
    return [
      product.name,
      product.nameEn ?? '',
      product.description ?? '',
      product.descriptionEn ?? '',
      optionLabel(option, labels) || product.name,
      '',
      uniqueSku(product, option, skus),
      price === null ? '' : String(price),
      price !== null && compareAt !== null && compareAt > price ? String(compareAt) : '',
      String(option.trackQuantity ? option.stockQty ?? params.defaultStock : ALWAYS_AVAILABLE_STOCK),
      ...category.fields.map((f) => valueCell(findValue(f.level === 'variant' ? option.values : product.attributes, f.code))),
    ]
      .map(csvCell)
      .join(',');
  });
}

function csvFile(category: CsvInput['category'], rows: string[]): string {
  const header = [...BASE_COLUMNS, ...category.fields.map((f) => `attr_${f.code}`)].map(csvCell).join(',');
  return `\ufeff${[header, ...rows].join('\r\n')}\r\n`;
}

/** ملف استيراد ترندسي لتصنيف واحد: UTF-8 مع BOM وأسطر CRLF. */
export function buildTrendsyCsv(input: CsvInput): string {
  return csvFile(input.category, buildRows(input));
}

/** اسم المتجر داخل اسم الملف: بلا محارف تمنعها أنظمة الملفات، والفراغات شرطات. */
export function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().replace(/\s+/g, '-') || 'store';
}

function localDate(date: Date): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

export interface CsvFile {
  name: string;
  content: string;
  rows: number;
}

/** ملفات التصنيف: ملف واحد، أو عدة ملفات بلاحقة -1 و-2 عند تجاوز 2000 صف. */
export function buildTrendsyFiles(
  input: CsvInput & { category: Pick<TrendsyCategory, 'fields' | 'slug'>; storeName: string; date?: Date },
): CsvFile[] {
  // الرموز فريدة على مستوى كل ملفات التصنيف، فلا يتكرر رمز بين الملف والذي يليه
  const rows = buildRows(input);
  const name = `trendsy_${input.category.slug}_${sanitizeFileName(input.storeName)}_${localDate(input.date ?? new Date())}`;
  const files: CsvFile[] = [];
  for (let start = 0; start < rows.length; start += CSV_MAX_ROWS) {
    const part = rows.slice(start, start + CSV_MAX_ROWS);
    const suffix = rows.length > CSV_MAX_ROWS ? `-${start / CSV_MAX_ROWS + 1}` : '';
    files.push({ name: `${name}${suffix}.csv`, content: csvFile(input.category, part), rows: part.length });
  }
  return files;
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
}

export function planExport(products: ExportProduct[], params: ExportParams, index: TrendsyIndex): ExportPlan {
  const byCategory = new Map<TrendsyCategory, ExportProduct[]>();
  const plan: ExportPlan = { groups: [], exportable: 0, notReady: 0, multiOption: 0, missingRate: 0 };
  for (const product of products) {
    const category = index.category(product.trendsyCategoryId);
    if (!category || product.missing.some((code) => code !== 'currency')) plan.notReady += 1;
    else if (product.options.length !== 1) plan.multiOption += 1;
    else if (product.currency !== 'SYP' && !currencyRate(product.currency, params)) plan.missingRate += 1;
    else {
      plan.exportable += 1;
      byCategory.set(category, [...(byCategory.get(category) ?? []), product]);
    }
  }
  plan.groups = [...byCategory]
    .map(([category, list]) => ({ category, products: list }))
    .sort((a, b) => a.category.sort - b.category.sort);
  return plan;
}
