'use client';

import { useState } from 'react';
import { updateAccountDetails } from '@/lib/data/accounts';
import { toastError, toastSuccess } from '@/lib/toast';
import { ACCOUNT_NAME_MAX, nameValidator } from '@/lib/utils';
import type { ActorWithProfile } from '@/lib/types';
import { Button, Toggle } from '@/components/ui/controls';
import { TextField } from '@/components/ui/fields';
import { Modal } from '@/components/ui/modals';
import { AccountDialogHeader } from './AccountParts';
import ActiveConfirmDialog from './ActiveConfirmDialog';
import { ifChanged } from './ifChanged';

/** تعديل الاسم وحالة التفعيل. يُركَّب عند الفتح، فتبدأ حقوله من بيانات الحساب. */
export default function EditAccountDialog({
  account,
  onClose,
  onSaved,
}: {
  account: ActorWithProfile;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(account.fullName);
  const [isActive, setIsActive] = useState(account.isActive);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const fullName = name.trim();

  const submit = () => {
    const problem = nameValidator(fullName);
    if (problem) {
      setError(problem);
      return;
    }
    if (isActive !== account.isActive) setConfirming(true);
    else if (fullName !== account.fullName) void save();
    else onClose();
  };

  const save = async () => {
    setSaving(true);
    try {
      await updateAccountDetails(account.id, {
        fullName: ifChanged(fullName, account.fullName),
        isActive: ifChanged(isActive, account.isActive),
      });
      toastSuccess('تم تحديث بيانات المستخدم');
      onSaved();
    } catch (e) {
      toastError(typeof e === 'string' ? e : 'تعذّر تحديث بيانات المستخدم');
      setConfirming(false);
      setSaving(false);
    }
  };

  return (
    <>
      <Modal open onClose={onClose} busy={saving} title="تعديل بيانات المستخدم">
        <div className="space-y-4">
          <AccountDialogHeader account={account} />
          <TextField
            label="الاسم الكامل"
            required
            maxLength={ACCOUNT_NAME_MAX}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(null);
            }}
            error={error}
          />
          <TextField
            label="البريد الإلكتروني"
            type="email"
            value={account.email ?? ''}
            disabled
            readOnly
            dir="ltr"
            className="text-left"
            hint="البريد الإلكتروني لا يمكن تغييره بعد إنشاء الحساب"
          />
          <div className="flex items-center justify-between card rounded-[12px] px-3.5 py-3">
            <div>
              <p className="text-[13px] font-semibold text-[var(--text)]">حالة الحساب</p>
              <p className="text-[11px] text-[var(--text-secondary)]">تعطيل الحساب يمنع صاحبه من تسجيل الدخول</p>
            </div>
            <Toggle label="حالة الحساب" size="sm" checked={isActive} onChange={setIsActive} />
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button variant="ghost" onClick={onClose} disabled={saving}>إلغاء</Button>
            <Button onClick={submit} loading={saving}>حفظ التعديلات</Button>
          </div>
        </div>
      </Modal>
      {confirming && (
        <ActiveConfirmDialog
          account={account}
          isActive={isActive}
          loading={saving}
          onClose={() => setConfirming(false)}
          onConfirm={save}
        />
      )}
    </>
  );
}
