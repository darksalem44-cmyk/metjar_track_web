import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { formatNumber, normalizePhone } from './format';
import type { PeriodKey } from './types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ─────────────── Formatters ───────────────

export function formatDistanceText(distance?: number): string {
  if (distance === null || distance === undefined) return '';
  if (distance < 1000) return `${distance.toFixed(0)} م`;
  return `${(distance / 1000).toFixed(1)} كم`;
}

/** وقت الساعة بنظام 12 ساعة: «10:05 ص»، «8:30 م». */
function clock12(date: Date): string {
  const hour = date.getHours();
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${hour % 12 || 12}:${minute} ${hour < 12 ? 'ص' : 'م'}`;
}

export function formatDateTime(value: string | Date): string {
  const date = new Date(value);
  return `${formatDateLocal(date)} عند ${clock12(date)}`;
}

export function formatDateLocal(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
}

/**
 * «دقيقتين»، «3 دقائق»، «11 دقيقة»: صيغة المعدود بحسب عدده (arabic_count.dart في الموبايل).
 * بعد المئة تحكم آخر خانتين: «103 أحداث»، «111 حدثاً». hundred صيغة المئة وأخواتها والصفر
 * («100 حدث»)، وتغيب حين تطابق many.
 */
export function countText(
  count: number,
  one: string,
  two: string,
  few: string,
  many: string,
  hundred: string = many,
): string {
  if (count === 1) return one;
  if (count === 2) return two;
  const rest = count % 100;
  return `${formatNumber(count)} ${rest < 3 ? hundred : rest <= 10 ? few : many}`;
}

/** مدة بعد «منذ» أو «خلال». */
export const hoursText = (n: number) => countText(n, 'ساعة واحدة', 'ساعتين', 'ساعات', 'ساعة');
export const daysText = (n: number) => countText(n, 'يوم واحد', 'يومين', 'أيام', 'يوماً', 'يوم');

export function relativeTime(value: string | Date, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(value).getTime()) / 60_000);
  if (minutes < 1) return 'الآن';
  if (minutes < 60) return `منذ ${countText(minutes, 'دقيقة واحدة', 'دقيقتين', 'دقائق', 'دقيقة')}`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `منذ ${hoursText(hours)}`;

  const days = Math.floor(hours / 24);
  if (days === 1) return 'أمس';
  if (days < 7) return `منذ ${daysText(days)}`;

  return formatDateTime(value);
}

// ─────────────── Validators (تعيد سبب الخطأ أو null) ───────────────

export function nameValidator(value?: string | null, fieldName = 'الاسم'): string | null {
  const name = value?.trim() ?? '';
  if (!name) return `${fieldName} مطلوب`;
  if (name.length < 2) return `${fieldName} قصير جداً`;
  return null;
}

/** أطول اسم لحساب. */
export const ACCOUNT_NAME_MAX = 120;

export function emailValidator(value?: string | null): string | null {
  const email = value?.trim() ?? '';
  if (!email) return 'البريد الإلكتروني مطلوب';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return 'صيغة البريد الإلكتروني غير صحيحة';
  return null;
}

export function addressValidator(value?: string | null): string | null {
  const address = value?.trim() ?? '';
  if (!address) return 'العنوان مطلوب';
  if (address.length < 3) return 'العنوان قصير جداً';
  return null;
}

/** الهاتف اختياري، لكن المكتوب منه يجب أن يكون رقماً صالحاً (نفس قاعدة الموبايل). */
export function phoneValidator(value?: string | null): string | null {
  const phone = normalizePhone(value ?? '');
  if (!phone) return null;
  if (!/^\+?\d{7,15}$/.test(phone)) return 'رقم الهاتف غير صحيح';
  return null;
}

// ─────────────── Misc helpers ───────────────

function randomInt(max: number): number {
  const limit = Math.floor(0xffffffff / max) * max;
  const buf = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % max;
}

function pickFrom(list: string): string {
  return list[randomInt(list.length)];
}

export function generatePassword(length = 12): string {
  const lowercase = 'abcdefghjkmnpqrstuvwxyz';
  const uppercase = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  const digits = '23456789';
  const special = '!@#$%&*';
  const all = lowercase + uppercase + digits + special;
  const chars = [pickFrom(uppercase), pickFrom(lowercase), pickFrom(digits), pickFrom(special)];
  while (chars.length < length) {
    chars.push(pickFrom(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function getPeriodRange(
  period: PeriodKey,
  now: Date = new Date(),
): { from: Date; to: Date } {
  const from = new Date(now);
  const to = new Date(now);
  switch (period) {
    case 'today':
      from.setHours(0, 0, 0, 0);
      break;
    case 'yesterday': {
      from.setDate(from.getDate() - 1);
      from.setHours(0, 0, 0, 0);
      to.setDate(to.getDate() - 1);
      to.setHours(23, 59, 59, 999);
      break;
    }
    case 'last7':
      from.setDate(from.getDate() - 6);
      from.setHours(0, 0, 0, 0);
      break;
    case 'last30':
      from.setDate(from.getDate() - 29);
      from.setHours(0, 0, 0, 0);
      break;
    case 'custom':
      from.setHours(0, 0, 0, 0);
      break;
  }
  return { from, to };
}

