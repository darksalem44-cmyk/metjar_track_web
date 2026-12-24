'use client';

import { useState, useEffect, useRef } from 'react';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { supabase, signOut } from '@/lib/supabase';
import { getProfile, subscribeProfile } from '@/lib/data/profiles';
import type { Profile } from '@/lib/types';
import AccountBlockedScreen from '@/components/auth/AccountBlockedScreen';
import AuthPage from '@/components/auth/AuthPage';
import { recoveryRedirect } from '@/components/auth/recoveryLink';
import AppShell from '@/components/AppShell';
import { Button, CenteredSpinner, EmptyState } from '@/components/ui/controls';
import { WifiOff } from 'lucide-react';

export default function Home() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [state, setState] = useState<'loading' | 'auth' | 'blocked' | 'app' | 'error'>('loading');
  const reloadRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    const recovery = recoveryRedirect(window.location.href);
    if (recovery) {
      window.location.replace(recovery);
      return;
    }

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
      // خروج الحساب المعطّل يصل إلى هنا أيضاً، وشاشته تبقى حتى يغلقها صاحبها
      setState((shown) => (shown === 'blocked' ? shown : 'auth'));
    };

    /** حساب عطّله المدير: تنتهي جلسته وتُعرض شاشة تشرح السبب. */
    const block = () => {
      close();
      setState('blocked');
      return signOut();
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
      if (p && !p.isActive) {
        await block();
        return;
      }
      if (!p) {
        await signOut();
        close();
        return;
      }

      setProfile(p);
      setState('app');
      if (openUserId === p.id) return;

      openUserId = p.id;
      unsub?.();
      unsub = subscribeProfile(p.id, (updated) => {
        if (updated.is_active === false) {
          void block();
          return;
        }
        setProfile(
          (prev) =>
            prev && {
              ...prev,
              fullName: updated.full_name ?? prev.fullName,
              role: updated.role ?? prev.role,
              canEdit: !!updated.can_edit,
              canDelete: !!updated.can_delete,
            },
        );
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
        <CenteredSpinner label="جارٍ التحميل..." />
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
                void reloadRef.current();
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
    return <AuthPage onSignedIn={() => reloadRef.current()} />;
  }

  if (state === 'blocked') {
    return <AccountBlockedScreen />;
  }

  if (!profile) return null;

  return <AppShell profile={profile} />;
}