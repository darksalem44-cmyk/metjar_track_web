import { currencyLabels, unitLabels } from './constants';

// ─────────────── قراءة الأرقام المكتوبة ───────────────

/** يحوّل الأرقام العربية (٠-٩) والفارسية (۰-۹) إلى أرقام لاتينية، ويترك ما سواها. */
export function normalizeDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, (d) => {
    const code = d.charCodeAt(0);
    return String(code - (code >= 0x06f0 ? 0x06f0 : 0x0660));
  });
}

/**
 * نص رقمي نظيف للعرض داخل الحقل أثناء الكتابة: أرقام لاتينية وفاصلة عشرية واحدة.
 * فواصل الآلاف تُزال فوراً، فيرى المستخدم الرقم الذي سيُحفظ تماماً. والفاصلة العشرية تبقى ولو كان
 * الحقل للأعداد الصحيحة، ويرفضها التحقق: حذفها أثناء الكتابة يجعل «10.5» «105» بصمت.
 */
export function numericInput(text: string): string {
  const cleaned = normalizeDigits(text).replace(/٫/g, '.').replace(/[^\d.]/g, '');
  const [whole, ...rest] = cleaned.split('.');
  return rest.length > 0 ? `${whole}.${rest.join('')}` : whole;
}

/**
 * النص الرقمي بصيغة ASCII («٨٥٬٠٠٠٫٥» ← «85000.5»)، أو null إن لم يكن رقماً.
 * يبقى نصاً حتى لا تدخل أخطاء الفاصلة العائمة في القيم التي تُحفظ أو تُصدَّر كما هي.
 */
export function normalizeNumberText(text: string): string | null {
  const cleaned = normalizeDigits(text)
    .trim()
    .replace(/٫/g, '.')
    .replace(/[,٬\s]/g, '');
  const match = /^(-?)(\d*)(?:\.(\d*))?$/.exec(cleaned);
  if (!match || (!match[2] && !match[3])) return null;
  const whole = match[2].replace(/^0+(?=\d)/, '') || '0';
  return `${match[1]}${whole}${match[3] ? `.${match[3]}` : ''}`;
}

/** قيمة الرقم المكتوب، أو null إن كان فارغاً أو غير صحيح. */
export function parseNumber(text: string): number | null {
  const normalized = normalizeNumberText(text);
  return normalized === null ? null : Number(normalized);
}

/** نص الهاتف أثناء الكتابة: أرقام لاتينية، و«+» والمسافات والشرطات والأقواس كما تُلصق من جهات الاتصال. */
export function phoneInput(text: string): string {
  return normalizeDigits(text).replace(/[^\d+\s\-().]/g, '');
}

/**
 * رقم الهاتف كما يُحفظ: أرقام لاتينية بلا مسافات ولا شرطات، مع «+» اختيارية في أوله.
 * النص الذي ليس رقم هاتف (بيانات قديمة) يعود كما هو بلا حذف شيء منه.
 */
export function normalizePhone(text: string): string {
  const trimmed = normalizeDigits(text).trim();
  const compact = trimmed.replace(/[\s\-().]/g, '');
  return /^\+?\d+$/.test(compact) ? compact : trimmed;
}

// ─────────────── التواريخ ───────────────

/** تاريخ محلي YYYY-MM-DD كما يكتبه حقل date (toISOString ينجرف إلى اليوم السابق شرق غرينتش). */
export function localDate(date: Date): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
}

// ─────────────── العرض ───────────────

/** رقم بفواصل الآلاف وبخانتين عشريتين على الأكثر («85,000»، «3.75»). */
export function formatNumber(value: number): string {
  const [whole, fraction] = String(Number(value.toFixed(2))).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction ? `${grouped}.${fraction}` : grouped;
}

/** المبلغ ثم رمز العملة («85,000 ل.س»). يقبل رمز العملة المخزَّن أو نصاً جاهزاً للعرض. */
export function formatPrice(price: number, currency: string = 'SYP'): string {
  return `${formatNumber(price)} ${(currencyLabels as Record<string, string>)[currency] ?? currency}`;
}

/** السعة مع وحدتها للعرض («500 غ»)، أو نص فارغ إن لم تُحدَّد. */
export function formatUnit(
  value?: number | null,
  unit?: string | null,
  labels: Record<string, string> = unitLabels,
): string {
  if (value === undefined || value === null || !unit) return '';
  return `${Number(value.toFixed(3))} ${labels[unit] ?? unit}`;
}
