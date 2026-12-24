'use client';

import React, { useEffect, useEffectEvent, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { Button } from './controls';

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * النوافذ المفتوحة من الأقدم إلى الأحدث. لوحة المفاتيح للأخيرة وحدها، والصفحة مقفلة عن التمرير
 * ما دامت إحداها مفتوحة.
 */
const openModals: object[] = [];

function lockScrollWhileOpen() {
  document.body.style.overflow = openModals.length > 0 ? 'hidden' : '';
}

/** سلوك النافذة المفتوحة: التركيز داخلها ثم عودته إلى زر الفتح، وEscape، وقفل تمرير الصفحة. المرجع للوحتها. */
export function useDialog(open: boolean, onClose: () => void) {
  const panelRef = useRef<HTMLDivElement>(null);
  // onClose غالباً دالة جديدة في كل رسم عند الأب؛ لو دخلت في اعتماديات المؤثر لأُعيد
  // تشغيله مع كل حرف يُكتب، فينتقل التركيز إلى زر الفتح ثم أول حقل ويضيع من الحقل الحالي.
  const requestClose = useEffectEvent(() => onClose());

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const opener = document.activeElement as HTMLElement | null;
    const focusables = () => Array.from(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const preferred = panel?.querySelector<HTMLElement>(
      'input:not([disabled]), textarea:not([disabled]), select:not([disabled])',
    );
    (preferred ?? panel)?.focus();
    const self = {};
    openModals.push(self);
    lockScrollWhileOpen();

    const onKey = (e: KeyboardEvent) => {
      if (openModals[openModals.length - 1] !== self) return;
      if (e.key === 'Escape') {
        requestClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        panel?.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      openModals.splice(openModals.indexOf(self), 1);
      lockScrollWhileOpen();
      opener?.focus?.();
    };
  }, [open]);
  return panelRef;
}

/** نافذة في body لا مكانها: حركة البطاقات (transform) تحبس النوافذ الثابتة داخلها. */
export function Modal({
  open,
  onClose,
  busy,
  title,
  children,
  footer,
  maxWidth = 480,
}: {
  open: boolean;
  onClose: () => void;
  /** طلب جارٍ: لا تُغلق. إغلاقها يبدو إلغاءً له وهو مستمر. */
  busy?: boolean;
  title?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: number;
}) {
  const close = () => {
    if (!busy) onClose();
  };
  const panelRef = useDialog(open, close);
  const titleId = useId();

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="modal-scrim absolute inset-0" onClick={close} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={typeof title === 'string' ? titleId : undefined}
        tabIndex={-1}
        style={{ maxWidth }}
        className="modal-panel relative w-full sm:rounded-[20px] rounded-t-[20px] max-h-[90vh] flex flex-col outline-none"
      >
        {title && (
          <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--border)] shrink-0">
            <h3 id={titleId} className="text-[15px] font-bold tracking-[-0.01em] text-[var(--text)]">
              {title}
            </h3>
            <button
              type="button"
              onClick={close}
              disabled={busy}
              aria-label="إغلاق"
              className="grid place-items-center w-8 h-8 rounded-full text-[var(--text-secondary)] hover:bg-[var(--surface-variant)] hover:text-[var(--text)] active:scale-90 disabled:opacity-50"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}
        <div className="overflow-y-auto px-5 py-4 min-h-0">{children}</div>
        {footer && (
          <div className="px-5 py-3.5 border-t border-[var(--border)] bg-[var(--surface-variant)]/35 sm:rounded-b-[20px] flex items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmText = 'تأكيد',
  cancelText = 'إلغاء',
  tone = 'danger',
  loading,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  message?: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: React.ReactNode;
}) {
  return (
    <Modal open={open} onClose={onClose} busy={loading} title={title}>
      {message && <p className="text-[13px] text-[var(--text-secondary)] leading-relaxed">{message}</p>}
      {children}
      <div className="flex items-center justify-end gap-2 mt-5">
        <Button variant="ghost" onClick={onClose} disabled={loading}>
          {cancelText}
        </Button>
        <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
          {confirmText}
        </Button>
      </div>
    </Modal>
  );
}
