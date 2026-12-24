import { AppConstants } from '@/lib/constants';

/** ما يحمله رابط استعادة كلمة المرور حسب نوعه. */
export type RecoveryLink =
  | { kind: 'session'; accessToken: string; refreshToken: string }
  | { kind: 'token'; tokenHash: string }
  /** رابط منتهٍ أو مستخدم: Supabase يعيد سبب الرفض في الرابط بدل الرموز. */
  | { kind: 'rejected' };

/**
 * يقرأ رابط الاستعادة، أو null إن لم يكن الرابط له. Supabase يضع القيم في # (الرابط الذي
 * يرسله من لوحته) أو في ؟ (قالب بريد يحمل token_hash). رابط ؟code= طلبه تطبيق الموبايل
 * ومفتاحه محفوظ في الهاتف، فلا يُفتح إلا هناك.
 */
export function parseRecoveryLink(href: string): RecoveryLink | null {
  const url = new URL(href);
  const params = new URLSearchParams(url.search);
  new URLSearchParams(url.hash.slice(1)).forEach((value, key) => params.set(key, value));

  if (params.has('error_code')) return { kind: 'rejected' };
  if (params.get('type') !== 'recovery') return null;

  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (accessToken && refreshToken) return { kind: 'session', accessToken, refreshToken };
  const tokenHash = params.get('token_hash');
  return tokenHash ? { kind: 'token', tokenHash } : null;
}

/**
 * وجهة رابط استعادة وصل إلى صفحة أخرى، أو null. الرابط المرسل من لوحة Supabase يفتح
 * عنوان الموقع نفسه (Site URL) لا /reset-password.
 */
export function recoveryRedirect(href: string): string | null {
  const { pathname, search, hash } = new URL(href);
  // بلا إنترنت يعرض عامل الخدمة التطبيق على هذا العنوان أيضاً، والانتقال إليه من نفسه لا ينتهي
  if (pathname === AppConstants.passwordResetRedirect || !parseRecoveryLink(href)) return null;
  return `${AppConstants.passwordResetRedirect}${search}${hash}`;
}

export interface NewPasswordErrors {
  password?: string;
  confirmation?: string;
}

/** نفس قواعد الموبايل ونصوصها (update_password_page.dart). */
export function newPasswordErrors(password: string, confirmation: string): NewPasswordErrors {
  const errors: NewPasswordErrors = {};
  if (!password) errors.password = 'أدخل كلمة المرور الجديدة';
  else if (password.length < 8) errors.password = 'كلمة المرور يجب أن تكون 8 محارف على الأقل';
  if (!confirmation) errors.confirmation = 'أكّد كلمة المرور';
  else if (confirmation !== password) errors.confirmation = 'كلمتا المرور غير متطابقتين';
  return errors;
}
