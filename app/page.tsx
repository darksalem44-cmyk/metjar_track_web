'use client';

import { useState, useEffect, useRef } from 'react';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase, signOut } from '@/lib/supabase';
import { getProfile, subscribeProfile } from '@/lib/data/profiles';
import { toastError } from '@/lib/toast';
import type { Profile } from '@/lib/types';
import AuthPage from '@/components/auth/AuthPage';
import AppShell from '@/components/AppShell';
import { Button, CenteredSpinner, EmptyState } from '@/components/ui/controls';
import { WifiOff } from 'lucide-react';

export default function Home() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [state, setState] = useState<'loading' | 'auth' | 'app' | 'error'>('loading');
  const reloadRef = useRef<() => void>(() => {});

  useEffect(() => {
    let unsub: (() => void) | undefined;
    let disposed = false;
    /** المستخدم المعروض تطبيقه الآن. */
    let openUserId: string | null = null;
    /** رقم آخر تحميل: رد أقدم منه (أو سابق لتسجيل الخروج) يُهمَل. */
    let latest = 0;

    const close = () => {
      latest += 1;
      unsub?.();
      unsub = undefined;
      openUserId = null;
      setProfile(null);
      setState('auth');
    };

    // تُستدعى أيضاً كلما عاد المستخدم إلى التبويب، فلا يجوز أن يُخرجه منها فشل الشبكة:
    // التطبيق المفتوح يبقى كما هو (مع النموذج الذي يملؤه)، والفتح الأول يعرض إعادة المحاولة.
    const failed = () => {
      if (!openUserId) setState('error');
    };

    const loadSession = async () => {
      const run = ++latest;
      const stale = () => disposed || run !== latest;
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();
      if (stale()) return;
      if (!session?.user) {
        if (error && isAuthRetryableFetchError(error)) failed();
        else close();
        return;
      }

      let p: Profile | null;
      try {
        p = await getProfile(session.user.id);
      } catch {
        if (!stale()) failed();
        return;
      }
      if (stale()) return;
      if (!p || !p.isActive) {
        await signOut();
        close();
        return;
      }

      setProfile(p);
      setState('app');
      if (openUserId === p.id) return;

      openUserId = p.id;
      unsub?.();
      unsub = subscribeProfile(p.id, async (updated) => {
        setProfile((prev) => (prev ? { ...prev, fullName: updated.full_name ?? prev.fullName, canEdit: !!updated.can_edit, canDelete: !!updated.can_delete, isActive: updated.is_active !== false } : prev));
        if (updated.is_active === false) {
          toastError('تم تعطيل حسابك من قبل الإدارة');
          await signOut();
          window.location.href = '/';
        }
      });
    };

    reloadRef.current = loadSession;
    loadSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') close();
      else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') loadSession();
    });

    return () => {
      disposed = true;
      unsub?.();
      subscription.unsubscribe();
    };
  }, []);

  if (state === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--surface-main)]">
        <CenteredSpinner label="جاري التحميل..." />
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--surface-main)]">
        <EmptyState
          icon={<WifiOff />}
          title="تعذّر الاتصال بالخادم"
          subtitle="تأكد من اتصالك بالإنترنت ثم أعد المحاولة. حسابك ما زال مسجّل الدخول."
          action={
            <Button
              onClick={() => {
                setState('loading');
                reloadRef.current();
              }}
            >
              إعادة المحاولة
            </Button>
          }
        />
      </div>
    );
  }

  if (state === 'auth') {
    return <AuthPage />;
  }

  if (!profile) return null;

  return <AppShell profile={profile} />;
}