import { signOut } from '@/lib/supabase';

/** ينهي الجلسة ويعود إلى تسجيل الدخول بتحميل كامل، فلا يبقى في الذاكرة شيء من المستخدم السابق. */
export async function leaveSession(): Promise<void> {
  await signOut();
  window.location.href = '/';
}
