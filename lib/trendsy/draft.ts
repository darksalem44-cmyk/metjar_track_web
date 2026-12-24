import { normalizeDigits, parseNumber } from '@/lib/format';
import type { ProductInput } from '@/lib/data/products';
import type {
  AttributeValue,
  CurrencyCode,
  Product,
  ProductOption,
  TrendsyCategory,
  TrendsyFieldLevel,
} from '@/lib/types';
import { effectiveOptions, newOption } from './options';
import { arrangeValues, serialiseValues, valueError } from './values';

export const NAME_MAX = 200;
export const DESCRIPTION_MAX = 5000;
export const MAX_IMAGES = 10;
export const MAX_EXTRA_CATEGORIES = 3;
export const MAX_STOCK = 1_000_000;
const SKU_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,49}$/;

/** صنف أثناء التعديل: الأرقام نصوص كما كُتبت. */
export interface OptionDraft {
  key: string;
  name: string;
  values: AttributeValue[];
  price: string;
  compareAt: string;
  stockQty: string;
  trackQuantity: boolean;
  sku: string;
  unit: string;
  unitValue: string;
  extra?: Record<string, unknown>;
}

/** حالة نموذج المنتج (الكامل والسريع معاً). */
export interface ProductDraft {
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  /** قسم المنتج عند التاجر (نص حر). */
  category: string;
  /** '' = المتجر الرئيسي. */
  branchId: string;
  isBestSeller: boolean;
  imageUrls: string[];
  currency: CurrencyCode;
  /** '' = بلا تصنيف. */
  trendsyCategoryId: string;
  extraCategoryIds: string[];
  attributes: AttributeValue[];
  options: OptionDraft[];
}

const numberText = (value: number | null) => (value === null ? '' : String(value));
/** باركود مكتوب بأرقام عربية هو نفسه بأرقام لاتينية. */
const cleanSku = (sku: string) => normalizeDigits(sku).trim();

export function optionToDraft(option: ProductOption): OptionDraft {
  return {
    key: option.key,
    name: option.name ?? '',
    values: option.values,
    price: numberText(option.price),
    compareAt: numberText(option.compareAt),
    stockQty: numberText(option.stockQty),
    trackQuantity: option.trackQuantity,
    sku: option.sku ?? '',
    unit: option.unit ?? '',
    unitValue: numberText(option.unitValue),
    ...(option.extra && { extra: option.extra }),
  };
}

export function draftToOption(draft: OptionDraft): ProductOption {
  return {
    key: draft.key,
    name: draft.name.trim() || null,
    values: draft.values,
    // السعر 0 يعني «بلا سعر»
    price: parseNumber(draft.price) || null,
    compareAt: parseNumber(draft.compareAt),
    stockQty: draft.trackQuantity ? parseNumber(draft.stockQty) : null,
    trackQuantity: draft.trackQuantity,
    sku: cleanSku(draft.sku) || null,
    unit: draft.unit || null,
    unitValue: parseNumber(draft.unitValue),
    ...(draft.extra && { extra: draft.extra }),
  };
}

export function newOptionDraft(): OptionDraft {
  return optionToDraft(newOption());
}

/** «+ إضافة صنف»: نسخة من آخر صنف بلا رمز ولا كمية ولا اسم. */
export function copyOptionDraft(last: OptionDraft): OptionDraft {
  return {
    ...newOptionDraft(),
    values: last.values,
    price: last.price,
    compareAt: last.compareAt,
    unit: last.unit,
    unitValue: last.unitValue,
  };
}

export function newProductDraft(initial: Partial<ProductDraft> = {}): ProductDraft {
  return {
    name: '',
    nameEn: '',
    description: '',
    descriptionEn: '',
    category: '',
    branchId: '',
    isBestSeller: false,
    imageUrls: [],
    currency: 'SYP',
    trendsyCategoryId: '',
    extraCategoryIds: [],
    attributes: [],
    options: [newOptionDraft()],
    ...initial,
  };
}

export function productToDraft(product: Product): ProductDraft {
  return {
    name: product.name,
    nameEn: product.nameEn ?? '',
    description: product.description ?? '',
    descriptionEn: product.descriptionEn ?? '',
    category: product.category ?? '',
    branchId: product.branchId ?? '',
    isBestSeller: product.isBestSeller,
    imageUrls: product.imageUrls,
    currency: product.currency,
    trendsyCategoryId: product.trendsyCategoryId ?? '',
    extraCategoryIds: product.extraCategoryIds,
    attributes: product.attributes,
    options: effectiveOptions(product).map(optionToDraft),
  };
}

/** ما يحدّد أي القيم تُحفظ: التصنيف المختار من المراجع، وتصنيف المنتج المحفوظ. */
export interface DraftCategories {
  category?: TrendsyCategory;
  previousCategoryId?: string;
}

/**
 * قيم المسودة التي ستُحفظ من مستوى واحد: عند تغيير التصنيف تسقط القيم التي لا يملك الجديد
 * حقلها. وما بقي من خارج حقوله لا يظهر في النموذج، فغير الصحيح منه (كُتب تحت تصنيف جُرّب
 * ثم تُرك) يسقط أيضاً بدل أن يمنع الحفظ بخطأ لا يراه المستخدم.
 */
function savedValues(
  values: AttributeValue[],
  level: TrendsyFieldLevel,
  { category, previousCategoryId }: DraftCategories,
): AttributeValue[] {
  const drop = !!category && category.id !== previousCategoryId;
  const shown = new Set(category?.fields.filter((f) => f.level === level).map((f) => f.code));
  return arrangeValues(values, category, level, { drop }).filter((v) => shown.has(v.code) || !valueError(v));
}

/** ما يُرسل للحفظ. يُستدعى بعد validateDraft وبالتصنيفين نفسيهما. */
export function draftToInput(
  draft: ProductDraft,
  { storeId, ...categories }: DraftCategories & { storeId: string },
): ProductInput {
  return {
    storeId,
    branchId: draft.branchId || undefined,
    name: draft.name.trim(),
    nameEn: draft.nameEn.trim() || null,
    description: draft.description.trim() || undefined,
    descriptionEn: draft.descriptionEn.trim() || null,
    category: draft.category.trim() || undefined,
    isBestSeller: draft.isBestSeller,
    imageUrls: draft.imageUrls,
    currency: draft.currency,
    trendsyCategoryId: draft.trendsyCategoryId || null,
    extraCategoryIds: [...new Set(draft.extraCategoryIds)]
      .filter((id) => id !== draft.trendsyCategoryId)
      .slice(0, MAX_EXTRA_CATEGORIES),
    attributes: savedValues(draft.attributes, 'product', categories),
    options: draft.options.map((o) => draftToOption({ ...o, values: savedValues(o.values, 'variant', categories) })),
  };
}

// ─────────────── التحقق ───────────────

export interface OptionErrors {
  price?: string;
  compareAt?: string;
  stockQty?: string;
  sku?: string;
  unit?: string;
  unitValue?: string;
  /** خطأ على الصنف كله (صنف مكرر). */
  option?: string;
  /** أخطاء قيم الخصائص برمز الخاصية. */
  values?: Record<string, string>;
}

export interface ProductDraftErrors {
  name?: string;
  attributes: Record<string, string>;
  /** بمفتاح الصنف (OptionDraft.key). */
  options: Record<string, OptionErrors>;
}

function valueErrors(values: AttributeValue[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const value of values) {
    const error = valueError(value);
    if (error) errors[value.code] = error;
  }
  return errors;
}

/** بصمة الصنف: صنفان بنفس القيم والوحدة والاسم صنف واحد مكرر. */
function optionIdentity(draft: OptionDraft): string {
  const values = serialiseValues(draft.values)
    .map((v) => JSON.stringify([v.code, Array.isArray(v.option_codes) ? [...v.option_codes].sort() : v.text ?? v.number ?? v.boolean]))
    .sort();
  return JSON.stringify([values, draft.unit, parseNumber(draft.unitValue), draft.name.trim()]);
}

function optionErrors(draft: OptionDraft): OptionErrors {
  const errors: OptionErrors = {};
  const price = parseNumber(draft.price);
  if (draft.price.trim() && (price === null || price < 0)) errors.price = 'السعر غير صحيح';

  if (draft.compareAt.trim()) {
    const compareAt = parseNumber(draft.compareAt);
    if (compareAt === null) errors.compareAt = 'السعر غير صحيح';
    else if (compareAt <= (price ?? 0)) errors.compareAt = 'السعر قبل الخصم يجب أن يكون أعلى من السعر';
  }

  if (draft.trackQuantity && draft.stockQty.trim()) {
    const stock = parseNumber(draft.stockQty);
    if (stock === null || !Number.isInteger(stock) || stock < 0 || stock > MAX_STOCK) {
      errors.stockQty = 'الكمية عدد صحيح من 0 إلى 1,000,000';
    }
  }

  if (cleanSku(draft.sku) && !SKU_PATTERN.test(cleanSku(draft.sku))) errors.sku = 'أحرف إنجليزية وأرقام فقط';

  const unitValue = parseNumber(draft.unitValue);
  if (draft.unitValue.trim() && (unitValue === null || unitValue <= 0)) errors.unitValue = 'الكمية غير صحيحة';
  else if (draft.unit && unitValue === null) errors.unitValue = 'أدخل الكمية في الوحدة';
  else if (!draft.unit && unitValue !== null) errors.unit = 'اختر وحدة البيع';

  const values = valueErrors(draft.values);
  if (Object.keys(values).length > 0) errors.values = values;
  return errors;
}

/**
 * أخطاء تمنع الحفظ، أو null. ما ينقص ترندسي ليس خطأ: يُعرض ولا يمنع.
 * يُفحص ما سيُحفظ لا ما في المسودة: تغيير التصنيف قد يُسقط القيم التي تميّز صنفين.
 */
export function validateDraft(draft: ProductDraft, categories: DraftCategories): ProductDraftErrors | null {
  const errors: ProductDraftErrors = {
    attributes: valueErrors(savedValues(draft.attributes, 'product', categories)),
    options: {},
  };
  const name = draft.name.trim();
  if (!name) errors.name = 'اسم المنتج مطلوب';
  else if (name.length > NAME_MAX) errors.name = `حتى ${NAME_MAX} حرف`;

  const seen = new Set<string>();
  const skus = new Set<string>();
  for (const typed of draft.options) {
    const option = { ...typed, values: savedValues(typed.values, 'variant', categories) };
    const found = optionErrors(option);
    const identity = optionIdentity(option);
    if (seen.has(identity)) found.option = 'هذا الصنف مكرر';
    seen.add(identity);
    // ترندسي يرفض المنتج إن تكرر رمز بين أصنافه، ولا يفرّق بين الأحرف الكبيرة والصغيرة
    const sku = cleanSku(option.sku).toLowerCase();
    if (sku && skus.has(sku)) found.sku ??= 'هذا الرمز مستخدم في صنف آخر';
    skus.add(sku);
    if (Object.keys(found).length > 0) errors.options[option.key] = found;
  }

  const valid = !errors.name && Object.keys(errors.attributes).length === 0 && Object.keys(errors.options).length === 0;
  return valid ? null : errors;
}
