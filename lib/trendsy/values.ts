import { normalizeNumberText } from '@/lib/format';
import type { AttributeValue, TrendsyCategory, TrendsyFieldLevel } from '@/lib/types';
import type { TrendsyLabels } from './reference';

/** شكل الرقم الذي يقبله ترندسي وقيد قاعدة البيانات. */
export const NUMBER_PATTERN = /^-?\d{1,12}(\.\d{1,3})?$/;
export const TEXT_MAX = 200;

const KNOWN_KEYS = new Set(['code', 'option_codes', 'text', 'number', 'boolean']);

/** المفاتيح التي لا تعرفها هذه النسخة، أو undefined إن لم توجد. */
export function unknownKeys(raw: Record<string, unknown>, known: Set<string>): Record<string, unknown> | undefined {
  const entries = Object.entries(raw).filter(([key]) => !known.has(key));
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

/** يقرأ عمود attributes أو values كما هو مخزّن. رموز لا نعرفها تبقى كما هي. */
export function parseValues(raw: unknown): AttributeValue[] {
  if (!Array.isArray(raw)) return [];
  const values: AttributeValue[] = [];
  for (const item of raw as Record<string, unknown>[]) {
    if (!item || typeof item !== 'object' || typeof item.code !== 'string' || !item.code) continue;
    const value: AttributeValue = { code: item.code };
    if (Array.isArray(item.option_codes)) value.optionCodes = item.option_codes.map(String);
    else if (typeof item.text === 'string') value.text = item.text;
    else if (item.number !== undefined && item.number !== null) value.number = String(item.number);
    else if (typeof item.boolean === 'boolean') value.boolean = item.boolean;
    const extra = unknownKeys(item, KNOWN_KEYS);
    if (extra) value.extra = extra;
    values.push(value);
  }
  return values;
}

/** القيمة بصيغة التخزين، أو null إن كانت فارغة (قاعدة البيانات ترفض القيم الفارغة). */
function serialiseValue(value: AttributeValue): Record<string, unknown> | null {
  const base = { ...value.extra, code: value.code };
  if (value.optionCodes) {
    const codes = [...new Set(value.optionCodes.filter(Boolean))];
    return codes.length > 0 ? { ...base, option_codes: codes } : null;
  }
  if (value.text !== undefined) {
    const text = value.text.trim();
    return text ? { ...base, text } : null;
  }
  if (value.number !== undefined) {
    const number = value.number.trim() ? normalizeNumberText(value.number) ?? value.number.trim() : '';
    return number ? { ...base, number } : null;
  }
  if (value.boolean !== undefined) return { ...base, boolean: value.boolean };
  // نوع قيمة أحدث من هذه النسخة: يُعاد كما قُرئ
  return value.extra ? base : null;
}

export function isEmptyValue(value: AttributeValue): boolean {
  return serialiseValue(value) === null;
}

/** بصيغة التخزين بعد إسقاط القيم الفارغة. */
export function serialiseValues(values: AttributeValue[]): Record<string, unknown>[] {
  return values.map(serialiseValue).filter((v) => v !== null);
}

export function findValue(values: AttributeValue[], code: string): AttributeValue | undefined {
  return values.find((v) => v.code === code);
}

/** يضع قيمة مكان سابقتها (أو يضيفها)، ويحذفها إن أصبحت فارغة. */
export function setValue(values: AttributeValue[], value: AttributeValue): AttributeValue[] {
  if (isEmptyValue(value)) return values.filter((v) => v.code !== value.code);
  const previous = findValue(values, value.code);
  if (!previous) return [...values, value];
  const next = previous.extra && !value.extra ? { ...value, extra: previous.extra } : value;
  return values.map((v) => (v.code === value.code ? next : v));
}

/** خطأ قيمة واحدة، أو null. الفارغة صحيحة لأنها لا تُحفظ. */
export function valueError(value: AttributeValue): string | null {
  if (isEmptyValue(value)) return null;
  if (value.number !== undefined && !NUMBER_PATTERN.test(normalizeNumberText(value.number) ?? '')) {
    return 'رقم غير صحيح (حتى 3 خانات عشرية)';
  }
  // الطول بالمحارف كما تعدّها قاعدة البيانات، لا بوحدات UTF-16 (الرمز التعبيري وحدتان)
  if (value.text !== undefined && [...value.text.trim()].length > TEXT_MAX) return `حتى ${TEXT_MAX} حرف`;
  return null;
}

/**
 * القيم مرتّبة بترتيب حقول التصنيف، وما ليس من حقوله في آخرها.
 * مع drop تُحذف القيم التي لا يملك التصنيف حقلها في المستوى نفسه (عند تغيير التصنيف).
 */
export function arrangeValues(
  values: AttributeValue[],
  category: TrendsyCategory | undefined,
  level: TrendsyFieldLevel,
  { drop = false }: { drop?: boolean } = {},
): AttributeValue[] {
  if (!category) return values;
  const codes = category.fields.filter((f) => f.level === level).map((f) => f.code);
  const known = codes.flatMap((code) => values.filter((v) => v.code === code));
  return drop ? known : [...known, ...values.filter((v) => !codes.includes(v.code))];
}

/** نص القيمة للعرض: أسماء الخيارات، أو الرقم مع وحدته، أو النص، أو نعم/لا. */
export function valueText(value: AttributeValue, labels: TrendsyLabels): string {
  const attribute = labels.attribute(value.code);
  if (value.optionCodes) {
    return value.optionCodes
      .map((code) => attribute?.options.find((o) => o.code === code)?.label ?? code)
      .join('، ');
  }
  if (value.number !== undefined) {
    return attribute?.unit ? `${value.number} ${labels.unitSymbol(attribute.unit)}` : value.number;
  }
  if (value.text !== undefined) return value.text;
  if (value.boolean !== undefined) return value.boolean ? 'نعم' : 'لا';
  return '';
}

/** صفوف «الخاصية: قيمتها» لصفحة التفاصيل. */
export function valueRows(
  values: AttributeValue[],
  labels: TrendsyLabels,
): { code: string; label: string; text: string }[] {
  return values
    .map((v) => ({ code: v.code, label: labels.attribute(v.code)?.labelAr ?? v.code, text: valueText(v, labels) }))
    .filter((row) => row.text);
}
