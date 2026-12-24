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
export type ReadinessFilter = 'ready' | 'incomplete' | 'unexportable' | ProductMissingCode;

/** المنتجات التي ينقصها الرمز: الفلتر يعرض ما فيه النقص، فلا تصلح له نصوص «ينقصه لترندسي». */
const missingFilterLabels: Record<ProductMissingCode, string> = {
  name: 'بلا اسم أو اسمه أطول من 200 حرف',
  description: 'بلا وصف عربي',
  category: 'بلا تصنيف ترندسي',
  store_category: 'تصنيفه خارج تصنيفات المتجر',
  attributes: 'تنقصه تفاصيل إلزامية',
  images: 'بلا صور',
  price: 'بلا سعر أو في سعره كسور',
  currency: 'سعره ليس بالليرة السورية',
  unit: 'وحدة بيعه لا يقبلها ترندسي',
};

const filterOptions: { value: ReadinessFilter | ''; label: string }[] = [
  { value: '', label: 'الكل' },
  { value: 'ready', label: 'جاهز لترندسي' },
  { value: 'incomplete', label: 'ينقصه شيء' },
  // ينقصه شيء غير العملة: العملة الأجنبية تُحوَّل عند التصدير
  { value: 'unexportable', label: 'غير جاهز للتصدير' },
  ...(Object.entries(missingFilterLabels) as [ProductMissingCode, string][]).map(([value, label]) => ({ value, label })),
];

/** «غير جاهز للتصدير» يفتحه رابط شاشة التصدير، فلا يظهر بين الخيارات إلا وهو المختار. */
export function readinessFilterOptions(current?: ReadinessFilter) {
  return filterOptions.filter(({ value }) => value !== 'unexportable' || value === current);
}

export function isReadinessFilter(value: unknown): value is ReadinessFilter {
  return !!value && filterOptions.some((o) => o.value === value);
}

/** شارة البطاقة: «جاهز» أو «ينقصه n»، أو null إن لم تصل الحالة مع الصف. */
export function readinessBadge(missing?: string[]): { ready: boolean; label: string } | null {
  if (!missing) return null;
  return missing.length === 0 ? { ready: true, label: 'جاهز' } : { ready: false, label: `ينقصه ${missing.length}` };
}
