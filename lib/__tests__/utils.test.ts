import { describe, expect, it } from 'vitest';
import {
  emailValidator,
  formatDistanceText,
  generatePassword,
  getPeriodRange,
  isFormValid,
  nameValidator,
  passwordValidator,
  phoneValidator,
  relativeTime,
  required,
  userValidator,
} from '@/lib/utils';
import { NOW } from './helpers/alerts';

describe('المدققات', () => {
  it.each([
    ['مطلوب', null, 'البريد الإلكتروني مطلوب'],
    ['صيغة خاطئة', 'a@b', 'صيغة البريد الإلكتروني غير صحيحة'],
    ['صحيح', 'user@site.com', null],
  ])('email %s', (_name, value, expected) => {
    expect(emailValidator(value)).toBe(expected);
  });

  it('password قصيرة', () => {
    expect(passwordValidator('1234567')).toBe('كلمة المرور يجب أن تكون 8 محارف على الأقل');
  });

  it('password صحيحة', () => {
    expect(passwordValidator('12345678')).toBeNull();
  });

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

  it('required فارغ', () => {
    expect(required('   ')).toBe('هذا الحقل مطلوب');
  });

  it('isFormValid سليم', () => {
    // الحقول غير المتحقَّق منها قد تغيب قيمتها وقت التشغيل
    const errors = { a: null, b: undefined } as unknown as Record<string, string | null>;
    expect(isFormValid(errors)).toBe(true);
  });

  it('isFormValid فاسد', () => {
    expect(isFormValid({ a: 'خطأ', b: null })).toBe(false);
  });
});

describe('userValidator', () => {
  it.each([
    ['اسم فارغ', '   ', undefined, 'الاسم مطلوب'],
    ['اسم قصير', 'أ', undefined, 'الاسم قصير جداً'],
    ['بريد فاسد', 'اسم سليم', 'bad@mail', 'صيغة البريد الإلكتروني غير صحيحة'],
    ['سليم', 'اسم سليم', 'a@b.co', null],
    ['بلا بريد', 'اسم سليم', '', null],
  ])('%s', (_name, fullName, email, expected) => {
    expect(userValidator(fullName, email)).toBe(expected);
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
    ['15 دقيقة', '2026-09-23T09:45:00', 'منذ 15 دقائق'],
    ['ساعة', '2026-09-23T09:00:00', 'منذ ساعة واحدة'],
    ['ساعتين', '2026-09-23T08:00:00', 'منذ ساعتين'],
    ['أمس', '2026-09-22T10:00:00', 'أمس'],
    ['يومين', '2026-09-21T10:00:00', 'منذ يومين'],
    ['5 أيام', '2026-09-18T10:00:00', 'منذ 5 أيام'],
    ['أقدم من أسبوع → تاريخ', '2026-09-10T10:00:00', '2026/9/10 عند 10:00'],
  ])('relative %s', (_name, value, expected) => {
    expect(relativeTime(value, NOW)).toBe(expected);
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
