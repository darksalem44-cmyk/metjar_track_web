import { discardUnsavedChanges } from '@/components/forms/unsavedChanges';
import { signOut } from '@/lib/supabase';

/** ينهي الجلسة ويعود إلى تسجيل الدخول بتحميل كامل، فلا يبقى في الذاكرة شيء من المستخدم السابق. */
export async function leaveSession(): Promise<void> {
  await signOut();
  // أكّد الخروج، فلا يسأله المتصفح عن نموذج مفتوح
  discardUnsavedChanges();
  window.location.href = '/';
}
