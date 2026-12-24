'use client';

import { useState } from 'react';
import { Power } from 'lucide-react';
import { updateAccountPermissions } from '@/lib/data/accounts';
import { toastError, toastSuccess } from '@/lib/toast';
import type { ActorWithProfile } from '@/lib/types';
import { Button } from '@/components/ui/controls';
import { Modal } from '@/components/ui/modals';
import { PermissionRow } from '@/components/ui/accountUtils';
import { AccountDialogHeader } from './AccountParts';

/** صلاحيات التعديل والحذف لحساب واحد. يُركَّب عند الفتح، فتبدأ حقوله من حالة الحساب. */
export default function PermissionsDialog({
  account,
  onClose,
  onSaved,
}: {
  account: ActorWithProfile;
  onClose: () => void;
  onSaved: (changes: Pick<ActorWithProfile, 'canEdit' | 'canDelete'>) => void;
}) {
  const [canEdit, setCanEdit] = useState(account.canEdit);
  const [canDelete, setCanDelete] = useState(account.canDelete);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  // منح الحذف وحده يُسأل عنه: من يملكه أصلاً لا يُمنح شيئاً جديداً
  const needsConfirm = canDelete && !account.canDelete && !deleteConfirmed;

  const save = async () => {
    if (canEdit === account.canEdit && canDelete === account.canDelete) {
      onClose();
      return;
    }
    if (needsConfirm) {
      setDeleteConfirmed(true);
      return;
    }
    setSaving(true);
    try {
      await updateAccountPermissions(account.id, canEdit, canDelete);
      if (canEdit !== account.canEdit) toastSuccess(canEdit ? 'تم منح صلاحية التعديل' : 'تم إلغاء صلاحية التعديل');
      if (canDelete !== account.canDelete) toastSuccess(canDelete ? 'تم منح صلاحية الحذف' : 'تم إلغاء صلاحية الحذف');
      onSaved({ canEdit, canDelete });
    } catch (e) {
      toastError(typeof e === 'string' ? e : 'تعذّر تحديث الصلاحيات');
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="إدارة الصلاحيات">
      <div className="space-y-3">
        <AccountDialogHeader account={account} />
        <PermissionRow
          title="السماح بالتعديل"
          description="إتاحة تعديل المتاجر والفروع والمنتجات (الإضافة متاحة للجميع)"
          checked={canEdit}
          disabled={!account.isActive || saving}
          onChange={setCanEdit}
        />
        <PermissionRow
          title="السماح بالحذف"
          description="إتاحة حذف المتاجر والفروع والمنتجات"
          danger
          checked={canDelete}
          disabled={!account.isActive || saving}
          onChange={(value) => {
            setCanDelete(value);
            setDeleteConfirmed(false);
          }}
        />
        {!account.isActive && (
          <p className="text-[11px] text-[var(--text-muted)]">الحساب معطّل، فعّله أولاً لتعديل الصلاحيات.</p>
        )}
        {account.isActive && needsConfirm && (
          <p className="text-[12px] font-semibold text-[var(--warning)] flex items-center gap-1.5">
            <Power className="w-3.5 h-3.5 shrink-0" />
            منح صلاحية الحذف يُعدّ إجراءً حساساً، اضغط مرة أخرى للتأكيد.
          </p>
        )}
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>إلغاء</Button>
          <Button onClick={save} loading={saving} disabled={!account.isActive}>
            {needsConfirm ? 'تأكيد منح الحذف' : 'حفظ الصلاحيات'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
