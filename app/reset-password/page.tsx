import type { Metadata } from 'next';
import ResetPasswordScreen from '@/components/auth/ResetPasswordScreen';
import { AppConstants } from '@/lib/constants';

export const metadata: Metadata = {
  title: `تعيين كلمة مرور جديدة | ${AppConstants.appName}`,
  robots: { index: false },
  // الرابط يحمل رموز الجلسة: لا يُرسل مع أي طلب خارجي
  referrer: 'no-referrer',
};

export default function Page() {
  return <ResetPasswordScreen />;
}
