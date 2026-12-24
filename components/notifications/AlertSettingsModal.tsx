'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, BellOff, BellRing, RotateCcw, UserX } from 'lucide-react';
import { useProfile } from '@/components/ProfileContext';
import { useAlerts } from '@/components/notifications/AlertsProvider';
import NotificationPrefsCard from '@/components/notifications/NotificationPrefsCard';
import {
  currentPushSubscription,
  disablePush,
  enablePush,
  pushHints,
  pushStatus,
  pushSupported,
  type PushStatus,
} from '@/lib/push';
import { toast, toastError } from '@/lib/toast';
import {
  alertRuleDescriptions,
  alertRuleLabels,
  defaultAlertSettings,
  isMuteActive,
  type AlertRuleKey,
} from '@/lib/notifications';
import { daysText, hoursText, relativeTime } from '@/lib/utils';
import { Button, Chip, Toggle } from '@/components/ui/controls';
import { ConfirmDialog, Modal } from '@/components/ui/modals';

const RULE_ORDER: AlertRuleKey[] = [
  'store_deleted',
  'branch_deleted',
  'product_deleted',
  'product_price_changed',
  'entity_updated',
  'entity_created',
];

function muteLabel(until: string | null): string {
  if (!until) return 'دائم';
  const remaining = Date.parse(until) - Date.now();
  if (remaining <= 0) return 'منتهٍ';
  const hours = Math.round(remaining / (60 * 60 * 1000));
  if (hours <= 1) return 'ينتهي خلال أقل من ساعة';
  return `ينتهي خلال ${hours < 24 ? hoursText(hours) : daysText(Math.round(hours / 24))}`;
}

export default function AlertSettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const profile = useProfile();
  const { settings, saveSettings, unmute, hiddenByRules, mutedCount } = useAlerts();
  const [push, setPush] = useState<PushStatus | 'loading'>('loading');
  const [pushBusy, setPushBusy] = useState(false);
  const [resetting, setResetting] = useState(false);

  // قراءة حالة الإشعارات على هذا الجهاز بعد الرسم (تفادي تحديث متزامن داخل الـ effect)
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void pushStatus().then((status) => setPush(status));
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const togglePush = async (next: boolean) => {
    setPushBusy(true);
    try {
      if (next) {
        const result = await enablePush(profile.id);
        if (result === 'ok') {
          setPush('on');
          toast('تم تفعيل إشعارات النظام على هذا الجهاز', 'success');
        } else if (result === 'denied') {
          setPush('denied');
          toastError('المتصفح رفض الإشعارات — اسمح بها من إعدادات الموقع');
        } else if (result === 'unconfigured') {
          setPush('unconfigured');
          toastError(pushHints.unconfigured);
        } else if (result === 'development') {
          setPush('development');
          toast('إشعارات النظام تُختبر في النسخة المنشورة فقط', 'info');
        } else {
          setPush('off');
          toastError('تعذّر تفعيل الإشعارات');
        }
      } else {
        await disablePush();
        setPush(await currentPushSubscription() ? 'on' : 'off');
        toast('تم إيقاف إشعارات هذا الجهاز', 'info');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const activeMutedEntities = settings.mutedEntities.filter((m) => isMuteActive(m.until));
  const activeMutedActors = settings.mutedActors.filter((m) => isMuteActive(m.until));
  const expired = [...settings.mutedEntities, ...settings.mutedActors].find((m) => !isMuteActive(m.until));

  const setRule = (key: AlertRuleKey, patch: Partial<{ enabled: boolean; badge: boolean }>) => {
    saveSettings({
      ...settings,
      rules: { ...settings.rules, [key]: { ...settings.rules[key], ...patch } },
    });
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="قواعد التنبيهات"
        maxWidth={560}
        footer={
          <div className="flex items-center justify-between gap-2 w-full">
            <Button variant="outline" size="sm" onClick={() => setResetting(true)}>
              <RotateCcw className="w-4 h-4" />
              الوضع الافتراضي
            </Button>
            <Button size="sm" onClick={onClose}>
              تم
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-[11px] text-[var(--text-secondary)] rounded-xl border border-[var(--border)] bg-[var(--surface-variant)] p-2.5">
            القواعد والكتم تُخفي التنبيهات عن العرض فقط — السجل في قاعدة البيانات يبقى كاملاً للمراجعة.
            إعدادات الإشعار في أعلى الصفحة تتحكم فقط في التنبيه اللحظي ولا توقف الجرس ولا عدّه.
            الإعدادات محفوظة في هذا المتصفح.
            {(hiddenByRules > 0 || mutedCount > 0) &&
              ` (مخفي الآن: ${hiddenByRules} بالقواعد و${mutedCount} بالكتم)`}
          </p>

          <div>
            <p className="text-[12px] font-bold text-[var(--text)] mb-2 flex items-center gap-1.5">
              <BellRing className="w-4 h-4 text-[var(--text-secondary)]" />
              الإشعار عند كل تنبيه جديد
            </p>
            <NotificationPrefsCard compact />
          </div>

          <div>
            <p className="text-[12px] font-bold text-[var(--text)] mb-2">القواعد</p>
            <div className="space-y-2">
              {RULE_ORDER.map((key) => {
                const rule = settings.rules[key];
                return (
                  <div
                    key={key}
                    className="card rounded-[12px] p-3 flex items-start gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-semibold text-[var(--text)]">{alertRuleLabels[key]}</p>
                      <p className="text-[10.5px] text-[var(--text-secondary)] mt-0.5">
                        {alertRuleDescriptions[key]}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {rule.enabled && (
                        <button
                          type="button"
                          onClick={() => setRule(key, { badge: !rule.badge })}
                          title={rule.badge ? 'مُحصى على الجرس — اضغط للاكتفاء بالعرض' : 'معروض بلا عدّاد — اضغط للإحصاء'}
                        >
                          <Chip
                            tone={rule.badge ? 'error' : 'neutral'}
                            label={rule.badge ? 'يُحصى' : 'بلا عدّاد'}
                          />
                        </button>
                      )}
                      <Toggle
                        label={alertRuleLabels[key]}
                        size="sm"
                        checked={rule.enabled}
                        onChange={(checked) => setRule(key, { enabled: checked })}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-[12px] font-bold text-[var(--text)] mb-2 flex items-center gap-1.5">
              <BellRing className="w-4 h-4 text-[var(--text-secondary)]" />
              تقرير أسبوعي على هذا الجهاز
            </p>
            <div className="card rounded-[12px] p-3 flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-[12.5px] font-semibold text-[var(--text)]">إشعار عند جاهزية التقرير الأسبوعي</p>
                <p className="text-[10.5px] text-[var(--text-secondary)] mt-0.5">
                  {push === 'loading' ? 'جارٍ التحقق...' : pushHints[push]}
                </p>
                <p className="text-[10.5px] text-[var(--text-muted)] mt-1">
                  يختلف عن الإشعار اللحظي أعلاه: هذا يصلك حتى لو كان التطبيق مغلقاً تماماً.
                </p>
              </div>
              <Toggle
                label="إشعار عند جاهزية التقرير الأسبوعي"
                size="sm"
                checked={push === 'on'}
                disabled={pushBusy || push === 'loading' || !pushSupported()}
                onChange={(next) => void togglePush(next)}
              />
            </div>
          </div>

          <div>
            <p className="text-[12px] font-bold text-[var(--text)] mb-2 flex items-center gap-1.5">
              <BellOff className="w-4 h-4 text-[var(--text-secondary)]" />
              الكتم المؤقت
            </p>

            {activeMutedEntities.length === 0 && activeMutedActors.length === 0 ? (
              <p className="text-[11px] text-[var(--text-muted)] rounded-xl border border-dashed border-[var(--border)] p-3 text-center">
                لا شيء مكتوم — يمكنك الكتم من زر الكتم على أي تنبيه
              </p>
            ) : (
              <div className="space-y-2">
                {activeMutedEntities.map((entity) => (
                  <div
                    key={`entity-${entity.id}`}
                    className="card rounded-[12px] p-2.5 flex items-center gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-[var(--warning)] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-semibold text-[var(--text)] truncate">{entity.label}</p>
                      <p className="text-[10.5px] text-[var(--text-muted)]">{muteLabel(entity.until)}</p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => unmute('entity', entity.id)}>
                      إلغاء الكتم
                    </Button>
                  </div>
                ))}

                {activeMutedActors.map((actor) => (
                  <div
                    key={`actor-${actor.id}`}
                    className="card rounded-[12px] p-2.5 flex items-center gap-2"
                  >
                    <UserX className="w-4 h-4 text-[var(--warning)] shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] font-semibold text-[var(--text)] truncate">{actor.name}</p>
                      <p className="text-[10.5px] text-[var(--text-muted)]">{muteLabel(actor.until)}</p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => unmute('actor', actor.id)}>
                      إلغاء الكتم
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {expired?.until && (
              <p className="text-[10.5px] text-[var(--text-muted)] mt-2">
                يوجد كتم منتهٍ {relativeTime(expired.until)} — يمكنك إزالته بإعادة الوضع الافتراضي.
              </p>
            )}
          </div>
        </div>
      </Modal>
      <ConfirmDialog
        open={resetting}
        title="الوضع الافتراضي"
        message="إعادة كل إعدادات التنبيهات — القواعد والكتم وإعدادات الإشعار — إلى الوضع الافتراضي؟"
        confirmText="إعادة"
        tone="primary"
        onConfirm={() => {
          saveSettings(defaultAlertSettings());
          setResetting(false);
        }}
        onClose={() => setResetting(false)}
      />
    </>
  );
}
