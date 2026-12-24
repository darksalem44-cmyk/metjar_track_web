'use client';

import { useState } from 'react';
import { createEmployeeAccount, createMerchantAccount, updateAccountPermissions } from '@/lib/data/accounts';
import { ACCOUNT_NAME_MAX, emailValidator, generatePassword, nameValidator } from '@/lib/utils';
import { toastError } from '@/lib/toast';
import { Modal } from '@/components/ui/modals';
import { Button } from '@/components/ui/controls';
import { TextField } from '@/components/ui/fields';
import { CreatedAccountActions } from '@/components/ui/accountUtils';
import { KeyRound } from 'lucide-react';
import type { UserRole } from '@/lib/types';

type FormErrors = Partial<Record<'name' | 'email' | 'password', string | null>>;

function passwordError(password: string): string | null {
  if (!password) return 'كلمة المرور مطلوبة';
  return password.length < 8 ? 'كلمة المرور يجب أن تكون 8 محارف على الأقل' : null;
}

export default function AddAccountDialog({
  open,
  onClose,
  role,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  role: UserRole;
  onCreated: () => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(generatePassword);
  const [auto, setAuto] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  /** سبب رفض الخادم. */
  const [failure, setFailure] = useState<string | null>(null);
  const [created, setCreated] = useState<{ email: string; password: string; name: string } | null>(null);

  const editPassword = (value: string) => {
    setPassword(value);
    setErrors({ ...errors, password: null });
  };

  const submit = async () => {
    const found = { name: nameValidator(name), email: emailValidator(email), password: passwordError(password) };
    setErrors(found);
    setFailure(null);
    if (found.name || found.email || found.password) return;
    setSaving(true);
    try {
      if (role === 'merchant') {
        const { merchant } = await createMerchantAccount({ email, password, fullName: name });
        // الافتراض في الموبايل: التاجر يُنشأ بصلاحية تعديل مفعّلة تلقائياً
        // وصلاحية حذف تمنحها الإدارة لاحقاً عند الحاجة.
        try {
          await updateAccountPermissions(merchant.id, true, false);
        } catch {
          // إن فشل فرض الافتراضي نكمل — يمكن للمدير تعديل الصلاحيات من القائمة
        }
      } else {
        await createEmployeeAccount({ email, password, fullName: name });
      }
      setCreated({ email: email.trim().toLowerCase(), password, name: name.trim() });
      onCreated();
    } catch (e) {
      const reason = typeof e === 'string' ? e : 'تعذّر إنشاء الحساب';
      setFailure(reason);
      toastError(reason);
    } finally {
      setSaving(false);
    }
  };

  const closeAll = () => {
    onClose();
    setName('');
    setEmail('');
    setPassword(generatePassword());
    setAuto(true);
    setErrors({});
    setFailure(null);
    setCreated(null);
  };

  return (
    <Modal
      open={open}
      onClose={closeAll}
      busy={saving}
      title={created ? 'تم إنشاء الحساب' : `إضافة ${role === 'merchant' ? 'تاجر' : 'موظف'}`}
    >
      {created ? (
        <div className="space-y-4">
          <CreatedAccountActions email={created.email} password={created.password} name={created.name} />
          <Button className="w-full" onClick={closeAll}>تم</Button>
        </div>
      ) : (
        <div className="space-y-4">
          <TextField
            label="الاسم الكامل"
            maxLength={ACCOUNT_NAME_MAX}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setErrors({ ...errors, name: null });
            }}
            error={errors.name}
            autoFocus
          />
          <TextField
            label="البريد الإلكتروني"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setErrors({ ...errors, email: null });
            }}
            error={errors.email}
            placeholder="name@example.com"
            dir="ltr"
          />
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[12px] font-semibold text-[var(--text-secondary)]">كلمة المرور</span>
              <button type="button" onClick={() => setAuto(!auto)} className="text-[11px] font-semibold text-[var(--primary)]">
                {auto ? 'إدخال يدوي' : 'توليد تلقائي'}
              </button>
            </div>
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <TextField
                  aria-label="كلمة المرور"
                  value={password}
                  onChange={(e) => editPassword(e.target.value)}
                  error={errors.password}
                  hint={auto ? 'يتم توليد كلمة مرور آمنة تلقائياً.' : undefined}
                  autoComplete="off"
                  dir="ltr"
                  className="font-mono"
                />
              </div>
              <Button variant="outline" onClick={() => editPassword(generatePassword())} title="توليد كلمة مرور جديدة">
                <KeyRound className="w-4 h-4" />
              </Button>
            </div>
          </div>
          {role === 'merchant' && (
            <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
              سيتم إنشاء التاجر بصلاحية تعديل وبدون صلاحية حذف، ويمكن تعديل صلاحياته لاحقاً من قائمة التجار.
            </p>
          )}
          {failure && <p role="alert" className="text-[12px] font-semibold text-[var(--error)]">{failure}</p>}
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={closeAll} disabled={saving}>إلغاء</Button>
            <Button onClick={submit} loading={saving}>{saving ? '' : 'إنشاء الحساب'}</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
