/** ما ينقص المنتج أو المتجر ليقبله ترندسي: الرموز من العمود المحسوب trendsy_missing. */

export const productMissingLabels = {
  name: 'اسم المنتج (حتى 200 حرف)',
  description: 'الوصف بالعربي',
  category: 'تصنيف ترندسي',
  store_category: 'التصنيف خارج تصنيفات المتجر',
  attributes: 'خصائص إلزامية لهذا التصنيف',
  images: 'صورة واحدة على الأقل',
  price: 'سعر لكل صنف، بلا كسور بالليرة',
  currency: 'السعر بالليرة السورية',
  unit: 'وحدة بيع يقبلها ترندسي',
} as const;

export const storeMissingLabels = {
  contact_name: 'اسم الشخص المسؤول',
  phone: 'رقم الهاتف',
  categories: 'التصنيفات الرئيسية في ترندسي',
  place: 'السوق أو العنوان',
} as const;

export type ProductMissingCode = keyof typeof productMissingLabels;
export type StoreMissingCode = keyof typeof storeMissingLabels;

/** نص الرمز؛ رمز أحدث من هذه النسخة يظهر كما هو. */
export function missingLabel(code: string): string {
  return { ...productMissingLabels, ...storeMissingLabels }[code as ProductMissingCode | StoreMissingCode] ?? code;
}

/** فلتر «الحالة» في قائمة المنتجات. */
export type ReadinessFilter = 'ready' | 'incomplete' | ProductMissingCode;

export const readinessFilterOptions: { value: ReadinessFilter | ''; label: string }[] = [
  { value: '', label: 'الكل' },
  { value: 'ready', label: 'جاهز لترندسي' },
  { value: 'incomplete', label: 'ينقصه شيء' },
  ...(Object.entries(productMissingLabels) as [ProductMissingCode, string][]).map(([value, label]) => ({ value, label })),
];

export function isReadinessFilter(value: unknown): value is ReadinessFilter {
  return !!value && readinessFilterOptions.some((o) => o.value === value);
}

/** شارة البطاقة: «جاهز» أو «ينقصه n»، أو null إن لم تصل الحالة مع الصف. */
export function readinessBadge(missing?: string[]): { ready: boolean; label: string } | null {
  if (!missing) return null;
  return missing.length === 0 ? { ready: true, label: 'جاهز' } : { ready: false, label: `ينقصه ${missing.length}` };
}
