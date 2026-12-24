import { expect, it } from 'vitest';
import { closedDaysText, formatHours, whatsappUrl } from '../entityText';

it.each([
  ['0944123456', '963944123456'],
  ['944123456', '963944123456'],
  ['٠٩٤٤ ١٢٣-٤٥٦', '963944123456'],
  ['+963944123456', '963944123456'],
  ['+963 0944 123 456', '963944123456'],
  ['00963944123456', '963944123456'],
  ['963944123456', '963944123456'],
  ['011 222 3333', '963112223333'],
  ['+90 532 123 45 67', '905321234567'],
  ['201001234567', '201001234567'],
])('واتساب: %s ← %s', (phone, number) => {
  expect(whatsappUrl(phone)).toBe(`https://wa.me/${number}`);
});

it.each([undefined, '', '12345', 'لا يوجد', '1234567890123456789'])('واتساب: «%s» ليس رقماً', (phone) => {
  expect(whatsappUrl(phone)).toBeNull();
});

it('ساعات العمل بنظام 12 ساعة', () => {
  expect(formatHours('08:00:00', '20:30:00')).toBe('8:00 ص - 8:30 م');
  expect(formatHours('00:15', '12:00')).toBe('12:15 ص - 12:00 م');
  expect(formatHours('09:00', undefined)).toBe('يفتح 9:00 ص');
  expect(formatHours('', '22:00')).toBe('يغلق 10:00 م');
  expect(formatHours('', undefined)).toBe('');
});

it('أيام العطلة بترتيب الأسبوع لا بترتيب اختيارها', () => {
  expect(closedDaysText(['fri', 'sat'])).toBe('السبت، الجمعة');
});
