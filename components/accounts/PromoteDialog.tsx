'use client';

import { useState } from 'react';
import { ShieldOff } from 'lucide-react';
import { promoteEmployeeToManager } from '@/lib/data/accounts';
import { toastError, toastSuccess } from '@/lib/toast';
import type { ActorWithProfile } from '@/lib/types';
import { Button } from '@/components/ui/controls';
import { TextField } from '@/components/ui/fields';
import { Modal } from '@/components/ui/modals';
import { AccountDialogHeader } from './AccountParts';

/** ترقية موظف إلى مدير بعد كتابة اسمه للتأكيد. */
export default function PromoteDialog({
  account,
  onClose,
  onPromoted,
}: {
  account: ActorWithProfile;
  onClose: () => void;
  onPromoted: () => void;
}) {
  const [typedName, setTypedName] = useState('');
  const [saving, setSaving] = useState(false);

  const promote = async () => {
    setSaving(true);
    try {
      await promoteEmployeeToManager(account.id);
      toastSuccess(`تمت ترقية ${account.fullName} إلى مدير`);
      onPromoted();
    } catch (e) {
      toastError(typeof e === 'string' ? e : 'تعذّرت عملية الترقية');
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} busy={saving} title="ترقية إلى مدير">
      <div className="space-y-4">
        <AccountDialogHeader account={account} />
        <div className="rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-surface)] p-3">
          <p className="text-[12px] font-semibold text-[var(--warning)] flex items-center gap-1.5 mb-1">
            <ShieldOff className="w-3.5 h-3.5" />
            عملية حساسة
          </p>
          <p className="text-[12px] text-[var(--text-secondary)] leading-relaxed">
            سيصبح «{account.fullName}» مديراً بصلاحيات كاملة على كل المتاجر والفروع والمنتجات والحسابات
            والتنبيهات والنسخ الاحتياطي. التجار لا يمكن ترقيتهم.
          </p>
        </div>
        {!account.isActive && (
          <p className="text-[12px] font-semibold text-[var(--error)]">
            الحساب معطّل — فعّله قبل الترقية، فالخادم يرفض ترقية الحسابات المعطّلة.
          </p>
        )}
        <TextField
          label={`اكتب اسم المستخدم للتأكيد: ${account.fullName}`}
          value={typedName}
          onChange={(e) => setTypedName(e.target.value)}
        />
        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={saving}>إلغاء</Button>
          <Button
            onClick={promote}
            loading={saving}
            disabled={!account.isActive || typedName.trim() !== account.fullName.trim()}
          >
            تأكيد الترقية
          </Button>
        </div>
      </div>
    </Modal>
  );
}
