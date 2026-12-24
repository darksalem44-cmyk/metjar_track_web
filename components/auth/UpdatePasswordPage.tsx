'use client';

import { useState } from 'react';
import { AlertCircle, Check, KeyRound } from 'lucide-react';
import { signOut } from '@/lib/supabase';
import { changePasswordWithRecovery } from '@/lib/data/profiles';
import { toastSuccess } from '@/lib/toast';
import { Button } from '@/components/ui/controls';
import PasswordField from './PasswordField';
import { newPasswordErrors, type NewPasswordErrors } from './recoveryLink';

/**
 * تعيين كلمة مرور جديدة بعد فتح رابط الاستعادة. بعد الحفظ تنتهي الجلسة المؤقتة
 * ويعود المستخدم إلى تسجيل الدخول بكلمته الجديدة، كما في الموبايل.
 */
export default function UpdatePasswordPage({ onDone }: { onDone?: () => void }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState<NewPasswordErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving) return;
    const found = newPasswordErrors(password, confirmation);
    setErrors(found);
    setFailure(null);
    if (found.password || found.confirmation) return;
    setSaving(true);
    try {
      await changePasswordWithRecovery(password);
      toastSuccess('تم تغيير كلمة المرور بنجاح');
      await signOut();
      onDone?.();
    } catch (e) {
      setFailure(typeof e === 'string' ? e : 'تعذّر تغيير كلمة المرور');
      setSaving(false);
    }
  };

  return (
    <AuthCard
      icon={<KeyRound className="w-8 h-8" />}
      title="تعيين كلمة مرور جديدة"
      subtitle="أدخل كلمة المرور الجديدة ثم أكّدها لحفظ التغيير."
    >
      <div className="space-y-4">
        <PasswordField
          label="كلمة المرور الجديدة"
          value={password}
          onChange={(value) => {
            setPassword(value);
            setErrors({});
          }}
          error={errors.password}
          onEnter={save}
          autoFocus
        />
        <PasswordField
          label="تأكيد كلمة المرور"
          value={confirmation}
          onChange={(value) => {
            setConfirmation(value);
            setErrors({});
          }}
          error={errors.confirmation}
          onEnter={save}
        />
        {failure && (
          <div
            role="alert"
            className="anim-fade p-3.5 rounded-[12px] flex items-start gap-2.5 text-[12px] font-medium leading-relaxed bg-[var(--error-surface)] border border-[var(--error)]/30 text-[var(--error)]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{failure}</span>
          </div>
        )}
        <Button size="lg" className="w-full" onClick={save} loading={saving} icon={<Check className="w-4 h-4" />}>
          حفظ كلمة المرور
        </Button>
      </div>
    </AuthCard>
  );
}

/** بطاقة وسط الشاشة بمظهر بطاقة تسجيل الدخول. */
export function AuthCard({
  icon,
  title,
  subtitle,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <main className="min-h-screen flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-md w-full card shadow-[var(--shadow-lg)] rounded-[22px] anim-scale p-7 sm:p-8">
        <div className="text-center mb-7">
          <div className="w-16 h-16 bg-[image:var(--primary-gradient)] text-[var(--on-primary)] rounded-[20px] flex items-center justify-center mx-auto mb-4 shadow-[var(--shadow-brand)] ring-1 ring-[var(--primary)]/25">
            {icon}
          </div>
          <h1 className="text-[20px] font-bold tracking-[-0.02em] text-[var(--text)]">{title}</h1>
          <p className="text-[13px] text-[var(--text-secondary)] mt-1.5 leading-relaxed">{subtitle}</p>
        </div>
        {children}
      </div>
    </main>
  );
}
