'use client';

import { useState } from 'react';
import { newPasswordErrors, type NewPasswordErrors } from '@/components/auth/recoveryLink';
import { Button } from '@/components/ui/controls';
import { TextField } from '@/components/ui/fields';
import { changePasswordForm, WRONG_CURRENT_PASSWORD } from '@/lib/data/profiles';
import { toastSuccess } from '@/lib/toast';

/** تغيير كلمة مرور صاحب الحساب. كل خطأ تحت حقله، ورفض الخادم فوق الزر. */
export default function ChangePasswordCard() {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [errors, setErrors] = useState<NewPasswordErrors & { current?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const found = {
      ...newPasswordErrors(password, confirmation),
      ...(!current && { current: 'أدخل كلمة المرور الحالية' }),
    };
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      await changePasswordForm(current, password);
      toastSuccess('تم تغيير كلمة المرور بنجاح');
      setCurrent('');
      setPassword('');
      setConfirmation('');
    } catch (e) {
      if (e === WRONG_CURRENT_PASSWORD) setErrors({ current: WRONG_CURRENT_PASSWORD });
      else setFailure(typeof e === 'string' ? e : 'تعذّر تغيير كلمة المرور');
    } finally {
      setSaving(false);
    }
  };

  const edit = (set: (value: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    set(e.target.value);
    setErrors({});
  };

  return (
    <>
      <h3 className="text-[13px] font-bold text-[var(--text)] mb-2">تغيير كلمة المرور</h3>
      <div className="card p-4 space-y-3 mb-6">
        <TextField label="كلمة المرور الحالية" type="password" autoComplete="current-password" value={current} onChange={edit(setCurrent)} placeholder="••••••••" error={errors.current} />
        <TextField label="كلمة المرور الجديدة" type="password" autoComplete="new-password" value={password} onChange={edit(setPassword)} placeholder="8 محارف على الأقل" error={errors.password} />
        <TextField label="تأكيد كلمة المرور" type="password" autoComplete="new-password" value={confirmation} onChange={edit(setConfirmation)} placeholder="••••••••" error={errors.confirmation} />
        {failure && <p role="alert" className="text-[12px] font-semibold text-[var(--error)]">{failure}</p>}
        <div className="flex justify-end">
          <Button onClick={submit} loading={saving}>تغيير كلمة المرور</Button>
        </div>
      </div>
    </>
  );
}
