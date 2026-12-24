import type { CustomFields } from './types';

/**
 * الحقول المخصّصة (custom_fields) بين قاعدة البيانات ونماذج الإدخال. القيم نصوص مشذّبة
 * دائماً: تحويلها إلى أرقام كان يُسقط الصفر من «0933123456».
 */

export interface CustomFieldEntry {
  label: string;
  value: string;
}

/** نص القيمة للعرض والتعديل؛ الفارغة (null) نص فارغ لا كلمة «null». */
export function customFieldText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** صفوف النموذج من القيم المخزّنة. */
export function customFieldEntries(fields: CustomFields): CustomFieldEntry[] {
  return Object.entries(fields).map(([label, value]) => ({ label, value: customFieldText(value) }));
}

/**
 * القيم الجاهزة للحفظ من صفوف النموذج؛ الصف بلا عنوان يُهمَل. قيمة مركّبة (كائن أو قائمة)
 * في original لم يغيّرها المستخدم تُعاد كما كانت بدل حفظ نصّها.
 */
export function buildCustomFields(entries: CustomFieldEntry[], original: CustomFields = {}): CustomFields {
  const result: CustomFields = {};
  for (const entry of entries) {
    const label = entry.label.trim();
    if (!label) continue;
    const value = entry.value.trim();
    const stored: unknown = original[label];
    const untouched = typeof stored === 'object' && stored !== null && customFieldText(stored) === value;
    result[label] = untouched ? original[label] : value;
  }
  return result;
}
