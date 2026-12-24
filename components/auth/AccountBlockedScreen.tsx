'use client';

import { useState } from 'react';
import { Ban, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/controls';
import { AuthCard } from './UpdatePasswordPage';
import { leaveSession } from './leaveSession';

/** شاشة من عطّل المدير حسابه: ماذا حدث وما العمل، بنص الموبايل (account_blocked_page.dart). */
export default function AccountBlockedScreen() {
  const [leaving, setLeaving] = useState(false);

  return (
    <AuthCard
      icon={<Ban className="w-8 h-8" />}
      title="الحساب معطّل"
      subtitle="تم إنهاء جلستك على هذا الجهاز. تواصل مع المدير لإعادة تفعيل الحساب، ثم سجّل الدخول من جديد."
    >
      <p role="alert" className="mb-4 p-3.5 rounded-[12px] text-center text-[12px] font-medium bg-[var(--error-surface)] border border-[var(--error)]/30 text-[var(--error)]">
        المدير قام بتعطيل حسابك
      </p>
      <Button
        size="lg"
        className="w-full"
        loading={leaving}
        icon={<LogOut className="w-4 h-4" />}
        onClick={() => {
          setLeaving(true);
          void leaveSession();
        }}
      >
        العودة إلى تسجيل الدخول
      </Button>
    </AuthCard>
  );
}
