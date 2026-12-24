import { isAuthRetryableFetchError, type AuthError } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { parseRecoveryLink, type RecoveryLink } from './recoveryLink';

/** معرّف صاحب الاستعادة الجارية في هذا التبويب. */
const PENDING_KEY = 'mt_password_recovery';

/** offline: لم يصل رد على الرابط، فهو ما زال صالحاً ويمكن فتحه من جديد. */
export type RecoveryResult = 'opened' | 'invalid' | 'offline';

/**
 * يفتح جلسة الاستعادة من الرابط، ويعيد opened إن أصبح تعيين كلمة المرور ممكناً.
 * لا تكفي جلسة دخول عادية: تغيير كلمتها من الملف الشخصي يطلب الكلمة الحالية.
 */
export async function openRecoverySession(href: string): Promise<RecoveryResult> {
  const link = parseRecoveryLink(href);
  if (!link) {
    // تحديث الصفحة بعد فتح الرابط: الرموز أُزيلت من العنوان والجلسة ما زالت محفوظة
    const pending = sessionStorage.getItem(PENDING_KEY);
    if (!pending) return 'invalid';
    const { data, error } = await supabase.auth.getSession();
    if (error && isTemporary(error)) return 'offline';
    return data.session?.user.id === pending ? 'opened' : 'invalid';
  }

  const { userId, error } = await openLink(link);
  // الرابط يُفتح مرة واحدة: رموزه تبقى في العنوان حتى يصل رد نهائي، ثم لا تبقى في سجل المتصفح
  if (error && isTemporary(error)) return 'offline';
  window.history.replaceState(null, '', window.location.pathname);

  if (!userId) return 'invalid';
  sessionStorage.setItem(PENDING_KEY, userId);
  return 'opened';
}

async function openLink(link: RecoveryLink): Promise<{ userId?: string; error?: AuthError | null }> {
  if (link.kind === 'rejected') return {};
  const { data, error } =
    link.kind === 'session'
      ? await supabase.auth.setSession({ access_token: link.accessToken, refresh_token: link.refreshToken })
      : await supabase.auth.verifyOtp({ type: 'recovery', token_hash: link.tokenHash });
  return { userId: data.user?.id, error };
}

/** فشل الشبكة أو الخادم أو كثرة الطلبات: لا يقول شيئاً عن الرابط نفسه. */
function isTemporary(error: AuthError): boolean {
  const status = error.status ?? 0;
  return isAuthRetryableFetchError(error) || status >= 500 || status === 429;
}

export function finishRecovery(): void {
  sessionStorage.removeItem(PENDING_KEY);
}
