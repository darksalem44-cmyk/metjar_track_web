import type { AdminAlert } from '@/lib/notifications';

/** الأربعاء 23/09/2026 — أسبوعه يبدأ الأحد 20/09. */
export const NOW = new Date('2026-09-23T10:00:00');

/** تنبيه إضافة متجر سليم، يغيّر الاختبار منه ما يعنيه فقط. */
export function alert(partial: Partial<AdminAlert> = {}): AdminAlert {
  return {
    id: 'a1',
    severity: 'info',
    action: 'created',
    entityType: 'store',
    entityId: 's1',
    entityName: 'متجر',
    deleted: false,
    actorId: 'u1',
    actorName: 'أحمد',
    actorRole: 'employee',
    eventAt: '2026-09-22T09:00:00',
    rule: 'entity_created',
    title: 'أنشأ للمتجر «متجر»',
    detail: '',
    ...partial,
  };
}
