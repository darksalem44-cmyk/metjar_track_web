'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, WifiOff } from 'lucide-react';
import { Button, CenteredSpinner } from '@/components/ui/controls';
import UpdatePasswordPage, { AuthCard } from './UpdatePasswordPage';
import { finishRecovery, openRecoverySession, type RecoveryResult } from './recoverySession';

/**
 * الخروج إلى التطبيق بتحميل كامل لا بتنقل Next: عامل الخدمة يحفظ آخر صفحة فُتحت كقشرة
 * للعمل بلا إنترنت، فيجب أن تعود الصفحة الرئيسية مكان هذه الصفحة.
 */
function leave() {
  finishRecovery();
  window.location.replace('/');
}

/** صفحة /reset-password: تفتح رابط الاستعادة ثم تعرض تعيين كلمة المرور. */
export default function ResetPasswordScreen() {
  const [result, setResult] = useState<RecoveryResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  // الرابط يصلح مرة واحدة، وReact يعيد تشغيل المؤثر في بيئة التطوير
  const opening = useRef<Promise<RecoveryResult> | null>(null);

  useEffect(() => {
    let active = true;
    opening.current ??= openRecoverySession(window.location.href).catch(() => 'invalid' as const);
    void opening.current.then((opened) => {
      if (active) setResult(opened);
    });
    return () => {
      active = false;
    };
  }, [attempt]);

  const retry = () => {
    opening.current = null;
    setResult(null);
    setAttempt((n) => n + 1);
  };

  switch (result) {
    case null:
      return (
        <main className="min-h-screen flex items-center justify-center">
          <CenteredSpinner label="جارٍ التحقق من الرابط..." />
        </main>
      );
    case 'offline':
      return (
        <AuthCard
          icon={<WifiOff className="w-8 h-8" />}
          title="تعذّر الاتصال بالخادم"
          subtitle="تأكد من اتصالك بالإنترنت ثم أعد المحاولة."
        >
          <Button size="lg" className="w-full" onClick={retry}>
            إعادة المحاولة
          </Button>
        </AuthCard>
      );
    case 'invalid':
      return (
        <AuthCard
          icon={<AlertCircle className="w-8 h-8" />}
          title="رابط الاستعادة غير صالح"
          subtitle="انتهت صلاحية الرابط أو استُخدم من قبل. تواصل مع المدير لإعادة تعيين كلمة المرور الخاصة بك."
        >
          <Button size="lg" className="w-full" onClick={leave}>
            تسجيل الدخول
          </Button>
        </AuthCard>
      );
    case 'opened':
      return <UpdatePasswordPage onDone={leave} />;
  }
}
