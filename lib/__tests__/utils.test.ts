import { describe, expect, it } from 'vitest';
import {
  countText,
  daysText,
  emailValidator,
  formatDateTime,
  formatDistanceText,
  generatePassword,
  getPeriodRange,
  hoursText,
  nameValidator,
  phoneValidator,
  relativeTime,
} from '@/lib/utils';
import { NOW } from './helpers/alerts';

describe('المدققات', () => {
  it.each([
    ['غير رقمي', '0999abc'],
    ['أقل من 7 أرقام', '123456'],
    ['علامة + في غير أوله', '0999+123456'],
  ])('phone %s مرفوض', (_name, value) => {
    expect(phoneValidator(value)).toBe('رقم الهاتف غير صحيح');
  });

  it.each([
    ['صحيح', '0999123456'],
    ['من 7 أرقام', '1234567'],
    ['بأرقام عربية', '٠٩٩٩١٢٣٤٥٦'],
    ['دولي يبدأ بـ +', '+963999123456'],
    ['بفواصل ومسافات', '0999 123-456'],
    ['فارغ لأنه اختياري', ''],
  ])('phone %s مقبول', (_name, value) => {
    expect(phoneValidator(value)).toBeNull();
  });

  it('اسم قصير', () => {
    expect(nameValidator(' م ')).toBe('الاسم قصير جداً');
  });

  it('صيغة البريد', () => {
    expect(emailValidator('  ')).toBe('البريد الإلكتروني مطلوب');
    for (const wrong of ['ali@', 'ali@site', 'a li@site.com', '@site.com']) {
      expect(emailValidator(wrong)).toBe('صيغة البريد الإلكتروني غير صحيحة');
    }
    expect(emailValidator(' ali_1@site.com ')).toBeNull();
  });
});

describe('التنسيقات', () => {
  it('formatDistance متر', () => {
    expect(formatDistanceText(850)).toBe('850 م');
  });

  it('formatDistance كم', () => {
    expect(formatDistanceText(1520)).toBe('1.5 كم');
  });

  it.each([
    ['الآن', '2026-09-23T09:59:40', 'الآن'],
    ['دقيقة', '2026-09-23T09:59:00', 'منذ دقيقة واحدة'],
    ['دقيقتين', '2026-09-23T09:58:00', 'منذ دقيقتين'],
    ['10 دقائق', '2026-09-23T09:50:00', 'منذ 10 دقائق'],
    ['11 دقيقة', '2026-09-23T09:49:00', 'منذ 11 دقيقة'],
    ['59 دقيقة', '2026-09-23T09:00:01', 'منذ 59 دقيقة'],
    ['ساعة', '2026-09-23T09:00:00', 'منذ ساعة واحدة'],
    ['ساعتين', '2026-09-23T08:00:00', 'منذ ساعتين'],
    ['10 ساعات', '2026-09-23T00:00:00', 'منذ 10 ساعات'],
    ['23 ساعة', '2026-09-22T11:00:00', 'منذ 23 ساعة'],
    ['أمس', '2026-09-22T10:00:00', 'أمس'],
    ['يومين', '2026-09-21T10:00:00', 'منذ يومين'],
    ['5 أيام', '2026-09-18T10:00:00', 'منذ 5 أيام'],
    ['أقدم من أسبوع → تاريخ', '2026-09-10T10:00:00', '2026/9/10 عند 10:00 ص'],
  ])('relative %s', (_name, value, expected) => {
    expect(relativeTime(value, NOW)).toBe(expected);
  });

  it.each([
    ['منتصف الليل', '2026-09-23T00:05:00', '2026/9/23 عند 12:05 ص'],
    ['آخر الصباح', '2026-09-23T11:59:00', '2026/9/23 عند 11:59 ص'],
    ['الظهر', '2026-09-23T12:00:00', '2026/9/23 عند 12:00 م'],
    ['المساء', '2026-09-23T20:30:00', '2026/9/23 عند 8:30 م'],
  ])('formatDateTime %s', (_name, value, expected) => {
    expect(formatDateTime(value)).toBe(expected);
  });

  it('المعدود بحسب عدده', () => {
    const items = [1, 2, 3, 10, 11, 99].map((n) => countText(n, 'واحد', 'اثنان', 'قليل', 'كثير', 'مئة'));
    expect(items).toEqual(['واحد', 'اثنان', '3 قليل', '10 قليل', '11 كثير', '99 كثير']);
    expect([1, 2, 7, 15].map(daysText)).toEqual(['يوم واحد', 'يومين', '7 أيام', '15 يوماً']);
    expect([2, 5, 23].map(hoursText)).toEqual(['ساعتين', '5 ساعات', '23 ساعة']);
  });

  it('المعدود بعد المئة بحسب آخر خانتين', () => {
    const items = [0, 100, 101, 102, 103, 110, 111, 200, 203].map((n) => countText(n, 'واحد', 'اثنان', 'قليل', 'كثير', 'مئة'));
    expect(items).toEqual(['0 مئة', '100 مئة', '101 مئة', '102 مئة', '103 قليل', '110 قليل', '111 كثير', '200 مئة', '203 قليل']);
    expect(countText(100, 'واحد', 'اثنان', 'قليل', 'كثير')).toBe('100 كثير');
  });
});

describe('generatePassword', () => {
  // التوليد عشوائي: عيّنة كبيرة تكشف محرفاً ممنوعاً أو نوعاً غائباً
  const samples = Array.from({ length: 200 }, () => generatePassword(12));

  it('طول', () => {
    expect(samples.every((pw) => pw.length === 12)).toBe(true);
  });

  it('تركيبة', () => {
    for (const pw of samples) {
      expect(pw).toMatch(/[A-Z]/);
      expect(pw).toMatch(/[a-z]/);
      expect(pw).toMatch(/[0-9]/);
      expect(pw).toMatch(/[!@#$%&*]/);
    }
  });

  it('بلا محارف ملتبسة', () => {
    expect(samples.join('')).not.toMatch(/[lIoO01]/);
  });
});

describe('getPeriodRange', () => {
  it('اليوم', () => {
    expect(getPeriodRange('today', NOW)).toEqual({ from: new Date('2026-09-23T00:00:00'), to: NOW });
  });

  it('أمس إلى نهاية اليوم', () => {
    expect(getPeriodRange('yesterday', NOW)).toEqual({
      from: new Date('2026-09-22T00:00:00'),
      to: new Date('2026-09-22T23:59:59.999'),
    });
  });

  it('آخر 7 أيام', () => {
    expect(getPeriodRange('last7', NOW).from).toEqual(new Date('2026-09-17T00:00:00'));
  });
});
