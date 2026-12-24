import { supabase } from '@/lib/supabase';
import type { Profile, UserRole } from '@/lib/types';
import { translateError } from '@/lib/constants';
import { cacheBump } from '@/lib/cache';
import type { Row } from './base';

/** الأعمدة التي يقرؤها mapProfile. */
const PROFILE_SELECT = 'id, email, full_name, role, can_edit, can_delete, is_active, created_at';

/** null = لا يوجد حساب بهذا المعرّف. فشل الطلب يُرمى حتى لا يُعامَل كحساب محذوف. */
export async function getProfile(id: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_SELECT)
    .eq('id', id)
    .maybeSingle();
  if (error) throw translateError(error);
  return data ? mapProfile(data) : null;
}

function mapProfile(row: Row): Profile {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name ?? row.fullName ?? '',
    role: (row.role ?? 'merchant') as UserRole,
    createdAt: row.created_at ?? row.createdAt,
    canEdit: !!row.can_edit,
    canDelete: !!row.can_delete,
    isActive: row.is_active !== false,
  };
}

export async function updateProfileName(id: string, fullName: string): Promise<void> {
  const { data, error } = await supabase
    .from('profiles')
    .update({ full_name: fullName })
    .eq('id', id)
    .select('id');
  if (error) throw translateError(error);
  // RLS قد يمنع التحديث صامتاً (صفر صفوف) — نجاح زائف يضلل المستخدم
  if (!data || data.length === 0) {
    throw 'تعذّر تحديث الاسم — تأكد من تسجيل الدخول';
  }
  // اسم المستخدم يظهر في قوائم الحسابات والنشاطات المخزنة — يُبطل الكاش
  cacheBump('accounts');
  cacheBump('activities');
}

export const WRONG_CURRENT_PASSWORD = 'كلمة المرور الحالية غير صحيحة';

/** يغيّر كلمة مرور صاحب الجلسة بعد التحقق من الحالية؛ الخطأ فيها يُرمى WRONG_CURRENT_PASSWORD. */
export async function changePasswordForm(currentPassword: string, newPassword: string): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) throw 'تعذّر الحصول على حسابك الحالي';
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: currentPassword,
  });
  if (signInError) {
    throw signInError.message.includes('Invalid login credentials')
      ? WRONG_CURRENT_PASSWORD
      : translateError(signInError);
  }
  const { error: updateError } = await supabase.auth.updateUser({
    password: newPassword,
  });
  if (updateError) throw translateError(updateError);
}

export async function changePasswordWithRecovery(newPassword: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw translateError(error);
}

// Realtime على ملف المستخدم (لسماع تعطيل الحساب أو تعديل الصلاحيات)
let profileChannelSeq = 0;

/** الصف كما يصل من قناة realtime على جدول profiles (أسماء الأعمدة المخزّنة). */
export interface ProfileRow {
  id: string;
  full_name?: string | null;
  role?: UserRole | null;
  can_edit?: boolean | null;
  can_delete?: boolean | null;
  is_active?: boolean | null;
}

export function subscribeProfile(
  userId: string,
  onUpdate: (profile: ProfileRow) => void,
) {
  // اسم فريد لكل اشتراك: في بيئة التطوير يعيد React StrictMode تشغيل الـ
  // effect قبل اكتمال إزالة القناة السابقة، وإعادة استخدام نفس الاسم تسبب
  // خطأ "cannot add postgres_changes callbacks after subscribe()".
  const channelName = `profile-${userId}-${++profileChannelSeq}`;
  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
        filter: `id=eq.${userId}`,
      },
      (payload) => {
        onUpdate(payload.new as ProfileRow);
      },
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}