import { ConfirmDialog } from '@/components/ui/modals';
import type { ActorWithProfile } from '@/lib/types';

/** السؤال قبل تفعيل حساب أو تعطيله، واحد في كل الشاشات. isActive: الحالة المطلوبة. */
export default function ActiveConfirmDialog({
  account,
  isActive,
  loading,
  onClose,
  onConfirm,
}: {
  account: ActorWithProfile;
  isActive: boolean;
  loading: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      open
      title={isActive ? 'تفعيل الحساب' : 'تعطيل الحساب'}
      message={
        isActive
          ? `سيتم تفعيل حساب «${account.fullName}» والسماح له بتسجيل الدخول.`
          : `سيتم تعطيل حساب «${account.fullName}» ومنعه من تسجيل الدخول حتى يتم تفعيله مرة أخرى.`
      }
      confirmText={isActive ? 'تفعيل' : 'تعطيل'}
      tone={isActive ? 'primary' : 'danger'}
      loading={loading}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}
