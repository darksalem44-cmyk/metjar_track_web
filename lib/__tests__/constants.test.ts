import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { translateError } from '@/lib/constants';

describe('translateError', () => {
  const consoleError = vi.spyOn(console, 'error');

  beforeEach(() => {
    consoleError.mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockReset();
  });

  it.each([
    ['شبكة', 'Failed to fetch', 'تعذّر الاتصال بالإنترنت. تحقق من اتصالك وحاول مرة أخرى'],
    ['دخول خاطئ', 'Invalid login credentials', 'البريد الإلكتروني أو كلمة المرور غير صحيحة'],
    ['مسجل مسبقاً', 'User already registered', 'هذا البريد الإلكتروني مسجّل مسبقاً'],
    ['مكرّر', 'duplicate key value violates unique constraint "stores_pkey"', 'العنصر موجود مسبقاً'],
  ])('%s', (_name, raw, expected) => {
    expect(translateError(raw)).toBe(expected);
    expect(translateError({ message: raw })).toBe(expected);
  });

  it.each([
    ['صلاحية', '42501', 'ليس لديك صلاحية لتنفيذ هذا الإجراء'],
    ['صف غير موجود', 'PGRST116', 'العنصر غير موجود، أو ليس لديك صلاحية عليه'],
    ['جلسة منتهية', 'PGRST301', 'انتهت الجلسة، سجّل الدخول من جديد'],
    ['مهلة', '57014', 'استغرقت العملية وقتاً طويلاً، أعد المحاولة'],
  ])('رمز الخطأ: %s', (_name, code, expected) => {
    expect(translateError({ code, message: 'raw English text from the server' })).toBe(expected);
  });

  it('سبب تكتبه دالة القاعدة أدق من رمزها العام', () => {
    expect(translateError({ code: '42501', message: 'You are not allowed to delete this store' })).toBe(
      'لا تملك صلاحية الحذف',
    );
  });

  it('نص عربي يمرّ كما هو', () => {
    expect(translateError('رسالة غير معروفة')).toBe('رسالة غير معروفة');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('نص إنجليزي غير معروف لا يُعرض، ويُسجَّل في الطرفية', () => {
    const error = { message: 'something exploded', code: 'XX999' };
    expect(translateError(error)).toBe('حدث خطأ غير متوقع');
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(expect.any(String), error);
  });

  it.each([['null', null], ['undefined', undefined], ['نص فارغ', ''], ['كائن فارغ', {}]])('%s', (_name, error) => {
    expect(translateError(error)).toBe('حدث خطأ غير متوقع');
  });
});
