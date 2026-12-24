'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/modals';
import { leaveSession } from './leaveSession';

/** السؤال قبل تسجيل الخروج، من الشريط الجانبي ومن «حسابي». */
export default function LogoutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [leaving, setLeaving] = useState(false);

  return (
    <ConfirmDialog
      open={open}
      title="تأكيد الخروج"
      message="هل أنت متأكد أنك تريد تسجيل الخروج؟"
      confirmText="خروج"
      loading={leaving}
      onClose={onClose}
      onConfirm={() => {
        setLeaving(true);
        void leaveSession();
      }}
    />
  );
}
