'use client';

import { useCallback, useRef, useState } from 'react';
import { useRouter } from '@/components/RouterContext';
import { useUploads } from '@/components/ui/images';
import { toastError } from '@/lib/toast';
import { useDevicePosition } from './devicePosition';
import { draftImages, entityErrors, entityWarnings, type EntityDraft, type EntityErrors } from './entityDraft';
import { useUnsavedChanges } from './unsavedChanges';
import { useIsMounted } from './useIsMounted';

const noErrors: EntityErrors = {};

/** حالة نموذج المتجر أو الفرع: المسودة والتحقق والحفظ والمغادرة. */
export function useEntityForm<D extends EntityDraft>(
  start: () => D,
  { adding, nameLabel, errorText }: { adding: boolean; nameLabel: string; errorText: string },
) {
  const router = useRouter();
  /** معرّف السجل الجديد، واحد لكل محاولات حفظه: الإعادة بعد ردّ ضائع لا تنشئ سجلاً ثانياً. */
  const [newId] = useState(() => crypto.randomUUID());
  /** المسودة كما فُتح النموذج. */
  const [opened] = useState(start);
  const [draft, setDraft] = useState(opened);
  /** محاولات حفظ أوقفتها أخطاء. بعد الأولى تُفحص الحقول مع كل تغيير، فيختفي الخطأ فور إصلاحه. */
  const [rejectedSaves, setRejectedSaves] = useState(0);
  const [saving, setSaving] = useState(false);
  const { uploading, onUploadingChange, deleteUnused } = useUploads();
  const markSaved = useUnsavedChanges(draft !== opened && JSON.stringify(draft) !== JSON.stringify(opened));
  const device = useDevicePosition(adding);
  const isOpen = useIsMounted();
  const tried = useRef(false);

  const update = useCallback((patch: Partial<D>) => setDraft((current) => ({ ...current, ...patch })), []);

  /**
   * save تُستدعى بعد التحقق من الحقول وتعيد الخطوة التالية، ولا تُنفَّذ إن غادر المستخدم النموذج أثناء الحفظ:
   * لا يُنقل من شاشته الجديدة. retry: سبقتها محاولة لم يُعرف هل وصلت.
   */
  const submit = async (save: (retry: boolean) => Promise<() => void>) => {
    if (saving || uploading || device.locating) return;
    if (entityErrors(draft, nameLabel, opened)) {
      setRejectedSaves((n) => n + 1);
      toastError('يرجى مراجعة الحقول المحددة');
      return;
    }
    const retry = tried.current;
    tried.current = true;
    setSaving(true);
    try {
      const next = await save(retry);
      deleteUnused(draftImages(draft));
      markSaved();
      if (isOpen()) next();
    } catch (error) {
      toastError(typeof error === 'string' ? error : errorText);
    } finally {
      setSaving(false);
    }
  };

  return {
    newId,
    draft,
    update,
    errors: (rejectedSaves > 0 && entityErrors(draft, nameLabel, opened)) || noErrors,
    warnings: entityWarnings(draft, opened),
    rejectedSaves,
    saving,
    uploading,
    onUploadingChange,
    device,
    submit,
    /** false بعد أن يغادر المستخدم النموذج أثناء الحفظ. */
    isOpen,
    /** الرجوع والإلغاء، ولا أثر لهما أثناء الحفظ. */
    leave: () => {
      if (!saving) router.pop();
    },
  };
}
