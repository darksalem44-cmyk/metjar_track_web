'use client';

import { useState } from 'react';
import { adminResetPassword } from '@/lib/data/accounts';
import type { ActorWithProfile } from '@/lib/types';
import { toastError, toastSuccess } from '@/lib/toast';
import { Power } from 'lucide-react';
import { Button } from '@/components/ui/controls';
import { ConfirmDialog, Modal } from '@/components/ui/modals';
import PasswordField from '@/components/auth/PasswordField';
import { AccountDialogHeader } from './AccountParts';

/**
 * نافذة تغيير كلمة مرور مستخدم (موظف/تاجر) — مشتركة بين صفحة
 * «إدارة الحسابات» وصفحتي «الموظفون» و«التجار».
 */
export default function PasswordResetDialog({
  target,
  onClose,
}: {
  target: ActorWithProfile | null;
  onClose: () => void;
}) {
  // المفتاح يفرغ الحقول عند كل فتح وعند تغيّر المستخدم
  return target && <ResetForm key={target.id} target={target} onClose={onClose} />;
}

function validate(password: string, confirmation: string): string | null {
  if (password.length < 8) return 'كلمة المرور يجب أن تكون 8 محارف على الأقل';
  if (password.length > 128) return 'كلمة المرور يجب ألا تتجاوز 128 محرفاً';
  if (password !== confirmation) return 'كلمتا المرور غير متطابقتين';
  return null;
}

function ResetForm({ target, onClose }: { target: ActorWithProfile; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  // الخادم يرفض تغيير كلمة مرور الحساب المعطّل، فنمنع الإرسال مبكراً مع تنبيه واضح
  const disabled = !target.isActive;

  const edit = (set: (value: string) => void) => (value: string) => {
    set(value);
    setError(null);
  };

  const submit = () => {
    const problem = validate(password, confirmation);
    setError(problem);
    setConfirming(!problem);
  };

  const reset = async () => {
    setSaving(true);
    try {
      await adminResetPassword(target.id, password);
      toastSuccess('تم تغيير كلمة مرور المستخدم بنجاح');
      onClose();
    } catch (e) {
      toastError(typeof e === 'string' ? e : 'تعذّر إعادة تعيين كلمة المرور');
      setConfirming(false);
      setSaving(false);
    }
  };

  return (
    <>
      <Modal open onClose={onClose} title="تغيير كلمة المرور">
        <div className="space-y-4">
          <AccountDialogHeader account={target} />

          {disabled && (
            <div className="rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-surface)] p-3 text-[12px] font-semibold text-[var(--warning)] flex items-start gap-2">
              <Power className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>هذا الحساب معطّل حالياً ولا يمكن تغيير كلمة مروره. فعّله أولاً من «تعديل» أو مفتاح التفعيل، ثم أعد تعيين كلمة المرور.</span>
            </div>
          )}

          <PasswordField
            label="كلمة المرور الجديدة"
            value={password}
            onChange={edit(setPassword)}
            placeholder="8 محارف على الأقل"
            disabled={disabled}
          />
          <PasswordField
            label="تأكيد كلمة المرور"
            value={confirmation}
            onChange={edit(setConfirmation)}
            placeholder="أعد كتابة كلمة المرور"
            error={error}
            disabled={disabled}
          />

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              إلغاء
            </Button>
            <Button onClick={submit} disabled={saving || disabled || !password || !confirmation}>
              تغيير كلمة المرور
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirming}
        title="تغيير كلمة المرور"
        confirmText="تأكيد"
        loading={saving}
        onClose={() => setConfirming(false)}
        onConfirm={reset}
      >
        <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">
          هل أنت متأكد من تغيير كلمة مرور «{target.fullName}»؟
          <br />
          بعد التأكيد ستصبح كلمة المرور الجديدة فعالة مباشرة.
        </p>
      </ConfirmDialog>
    </>
  );
}
