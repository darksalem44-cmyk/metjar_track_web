import { weekDayLabels } from '@/lib/constants';
import { normalizeDigits } from '@/lib/format';
import type { WeekDay } from '@/lib/types';

const SYRIA = '963';

/**
 * الرقم كما يتوقعه واتساب: دولي بلا «+» ولا «00». الرقم المحلي بلا رمز دولة سوري
 * (نفس قواعد PhoneUtils في الموبايل). null = ليس رقم هاتف.
 */
export function whatsappNumber(raw?: string): string | null {
  const text = normalizeDigits(raw ?? '');
  const digits = text.replace(/\D/g, '');
  if (digits.length < 7) return null;

  let number = digits;
  if (digits.startsWith('00')) number = digits.slice(2);
  else if (!text.includes('+') && (digits.startsWith('0') || digits.length <= 9)) {
    number = SYRIA + digits.replace(/^0+/, '');
  }
  // «+963 0944…»: صفر النداء المحلي لا يُكتب بعد رمز الدولة
  if (number.startsWith(SYRIA)) number = SYRIA + number.slice(SYRIA.length).replace(/^0+/, '');
  return number.length >= 9 && number.length <= 15 ? number : null;
}

export function whatsappUrl(raw?: string): string | null {
  const number = whatsappNumber(raw);
  return number && `https://wa.me/${number}`;
}

/** «08:00:00» ← «8:00 ص»؛ نص غير متوقع يعود كما هو. */
export function formatClock(value: string): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return value;
  const hour = Number(match[1]) % 24;
  return `${hour % 12 || 12}:${match[2]} ${hour < 12 ? 'ص' : 'م'}`;
}

/** «8:00 ص - 8:30 م»، أو الطرف المعروف وحده، أو نص فارغ. */
export function formatHours(openAt?: string, closeAt?: string): string {
  if (openAt && closeAt) return `${formatClock(openAt)} - ${formatClock(closeAt)}`;
  if (openAt) return `يفتح ${formatClock(openAt)}`;
  return closeAt ? `يغلق ${formatClock(closeAt)}` : '';
}

export const weekDays = Object.keys(weekDayLabels) as WeekDay[];

/** «الخميس، الجمعة» بترتيب الأسبوع. */
export function closedDaysText(days: WeekDay[]): string {
  return weekDays.filter((day) => days.includes(day)).map((day) => weekDayLabels[day]).join('، ');
}
