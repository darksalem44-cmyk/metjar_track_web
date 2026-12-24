'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { translateError } from '@/lib/constants';
import { IMAGE_ACCEPT, type ImageKind } from '@/lib/image-prepare';
import { deleteImageObjects, isStoredPath, resolveImageUrl, uploadImage } from '@/lib/supabase';
import { toastError } from '@/lib/toast';
import { cn, countText } from '@/lib/utils';
import { ChevronLeft, ChevronRight, Image as ImageIcon, Plus, X, Loader2 } from 'lucide-react';
import { Modal } from './modals';

/** صورة مسقطة من مسار تخزين أو رابط مباشر. */
export function ResolvedImage({
  src,
  alt,
  className,
  onLoad,
}: {
  src?: string;
  alt?: string;
  className?: string;
  onLoad?: () => void;
}) {
  const resolved = useImageResolver(src);
  // الفشل مرتبط بصورته: الانتقال إلى صورة أخرى لا يبقي أيقونة الفشل
  const [failedSrc, setFailedSrc] = useState<string>();
  const failed = !!src && failedSrc === src;

  if (!src || !resolved || failed) {
    return (
      <div className={cn('grid place-items-center bg-[var(--surface-variant)]', className)}>
        {src && resolved === undefined && !failed ? (
          <Loader2 className="w-5 h-5 animate-spin text-[var(--text-muted)]" />
        ) : (
          <ImageIcon className="w-6 h-6 text-[var(--text-muted)]" />
        )}
      </div>
    );
  }

  return (
    <img
      src={resolved}
      alt={alt ?? ''}
      loading="lazy"
      onLoad={onLoad}
      onError={() => setFailedSrc(src)}
      className={cn('object-cover', className)}
    />
  );
}

/** يحوّل أي مسار إلى رابط صورة قابل للعرض. */
export function useImageResolver(src?: string): string | undefined {
  const [resolved, setResolved] = useState<{ src: string; url: string }>();
  useEffect(() => {
    if (!src) return;
    let alive = true;
    resolveImageUrl(src).then((url) => {
      if (alive) setResolved({ src, url: url || src });
    });
    return () => {
      alive = false;
    };
  }, [src]);
  return resolved && resolved.src === src ? resolved.url : undefined;
}

function Thumb({
  src,
  onRemove,
  onOpen,
  isCover,
  onMakeCover,
}: {
  src: string;
  onRemove: () => void;
  onOpen: () => void;
  isCover?: boolean;
  onMakeCover?: () => void;
}) {
  return (
    <div className="group relative w-24 h-24 rounded-[14px] overflow-hidden border border-[var(--border)] bg-[var(--surface-variant)] shadow-[var(--shadow-xs)] transition-[box-shadow,border-color,transform] duration-[var(--dur-2)] ease-[var(--ease-out)] hover:border-[var(--border-light)] hover:shadow-[var(--shadow-md)] hover:-translate-y-0.5">
      <button type="button" onClick={onOpen} aria-label="تكبير الصورة" className="block w-full h-full cursor-zoom-in">
        <ResolvedImage src={src} alt="" className="w-full h-full transition-transform duration-[var(--dur-3)] ease-[var(--ease-out)] group-hover:scale-[1.04]" />
      </button>
      {isCover && (
        <span className="absolute inset-x-0 bottom-0 bg-[var(--primary)] py-1 text-center text-[10px] font-bold leading-none text-[var(--on-primary)] pointer-events-none">
          الغلاف
        </span>
      )}
      {onMakeCover && (
        <button
          type="button"
          onClick={onMakeCover}
          className="absolute inset-x-0 bottom-0 bg-black/55 py-1 text-center text-[10px] font-semibold leading-none text-white backdrop-blur-sm hover:bg-[var(--primary)] hover:text-[var(--on-primary)]"
        >
          اجعلها الغلاف
        </button>
      )}
      <RemoveButton onClick={onRemove} />
    </div>
  );
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="إزالة الصورة"
      className="absolute top-1.5 end-1.5 grid place-items-center w-6 h-6 rounded-full bg-black/55 text-white backdrop-blur-sm hover:bg-[var(--error)] hover:text-[var(--on-error)] active:scale-90"
    >
      <X className="w-3.5 h-3.5" />
    </button>
  );
}

/** بعد «تعذّر رفع» و«تعذّرت إضافة». */
const imagesCount = (n: number) => countText(n, 'صورة واحدة', 'صورتين', 'صور', 'صورة');

/** يُستدعى بـ true عند بدء الرفع وبـ false عند انتهائه (مرة لكل منهما) ومعها ما اكتمل. */
type OnUploadingChange = (uploading: boolean, uploaded?: string[]) => void;

/**
 * لنموذج فيه أكثر من منتقي صور: هل يوجد رفع جارٍ في أي منها؟ وأي الصور المرفوعة لم تُستعمل؟
 * تُمرَّر onUploadingChange إلى كل منتقٍ، ويُعطَّل زر الحفظ أثناء الرفع.
 * startedWith: صور رُفعت لهذا النموذج قبل فتحه ولم تُحفظ بعد.
 */
export function useUploads(startedWith: string[] = []) {
  const [active, setActive] = useState(0);
  const uploaded = useRef(startedWith);
  const onUploadingChange: OnUploadingChange = useCallback((uploading, paths = []) => {
    uploaded.current = [...uploaded.current, ...paths];
    setActive((n) => n + (uploading ? 1 : -1));
  }, []);
  /** بعد نجاح الحفظ لا عند الإزالة: قبله قد تكون الصورة في سجل محفوظ لم يصل ردّه. saved: صور السجل. */
  const deleteUnused = (saved: (string | null | undefined)[]) => {
    const unused = uploaded.current.filter((path) => !saved.includes(path));
    uploaded.current = [];
    if (unused.length > 0) deleteImageObjects(unused).catch(() => {});
  };
  return { uploading: active > 0, onUploadingChange, deleteUnused };
}

interface UploadOptions {
  folder: string;
  kind?: ImageKind;
  onUploadingChange?: OnUploadingChange;
}

/**
 * رفع ملفات واحداً بعد آخر. كل صورة تكتمل تصل فوراً إلى onUploaded، فلا تضيع بفشل
 * التي بعدها، والفاشلة تُعرض أسبابها. إغلاق النموذج يوقف الباقي ويقول كم صورة لم تُضف، والتي
 * اكتملت بعده تُحذف من التخزين.
 */
function useImageUpload({ folder, kind, onUploadingChange }: UploadOptions) {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const upload = async (files: File[], onUploaded: (path: string) => void) => {
    const failures: string[] = [];
    const added: string[] = [];
    onUploadingChange?.(true);
    for (let i = 0; i < files.length && mounted.current; i++) {
      setProgress({ done: i, total: files.length });
      try {
        const path = await uploadImage(folder, files[i], kind);
        if (mounted.current) {
          onUploaded(path);
          added.push(path);
        } else deleteImageObjects([path]).catch(() => {});
      } catch (error) {
        failures.push(translateError(error));
      }
    }
    setProgress(null);
    onUploadingChange?.(false, added);
    if (failures.length > 0) {
      toastError(`تعذّر رفع ${imagesCount(failures.length)}: ${[...new Set(failures)].join('، ')}`, 6000);
    }
    const dropped = files.length - added.length - failures.length;
    if (dropped > 0) toastError(`تعذّرت إضافة ${imagesCount(dropped)}: أُغلق النموذج قبل اكتمال الرفع`, 6000);
  };

  return { progress, upload };
}

const addTileClass =
  'rounded-[14px] border-2 border-dashed border-[var(--border-light)] bg-[var(--input)] flex flex-col items-center justify-center gap-1 text-[var(--text-muted)] transition-[border-color,background-color,color,transform,box-shadow] duration-[var(--dur-2)] ease-[var(--ease-out)] hover:border-[var(--primary)] hover:bg-[var(--primary-surface)] hover:text-[var(--primary-dark)] hover:-translate-y-0.5 hover:shadow-[var(--shadow-sm)] active:scale-[0.97] disabled:opacity-50';

function PickerLabel({ label, count }: { label?: string; count?: string }) {
  if (!label && !count) return null;
  return (
    <div className="flex items-center justify-between gap-2">
      <p className="text-[12px] font-semibold text-[var(--text-secondary)]">{label}</p>
      {count && (
        <span className="text-[11px] font-semibold text-[var(--text-muted)] tnum" dir="ltr">
          {count}
        </span>
      )}
    </div>
  );
}

/** منتقي صور متعددة. الأولى هي الغلاف. */
export function ImagePicker({
  value,
  onChange,
  folder,
  label,
  max = 10,
  className,
  hint,
  onUploadingChange,
}: Omit<UploadOptions, 'kind'> & {
  value: string[];
  onChange: (next: string[]) => void;
  label?: string;
  max?: number;
  className?: string;
  hint?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const { progress, upload } = useImageUpload({ folder, onUploadingChange });

  // الرفع يمتد عبر عدة رسومات: يضيف إلى القائمة الحالية لا إلى ما كانت عليه عند اختيار الملفات
  const latest = useRef({ value, onChange });
  useEffect(() => {
    latest.current = { value, onChange };
  });
  const change = (update: (current: string[]) => string[]) => {
    const next = update(latest.current.value);
    latest.current.value = next;
    latest.current.onChange(next);
  };

  const handleFiles = async (picked: FileList | null) => {
    const files = Array.from(picked ?? []);
    if (inputRef.current) inputRef.current.value = '';
    if (files.length === 0) return;
    const accepted = files.slice(0, Math.max(0, max - value.length));
    if (accepted.length < files.length) {
      toastError(
        `لم تُقبل كل الصور: الحد الأقصى ${imagesCount(max)}، وزاد عنه ${files.length - accepted.length}`,
        6000,
      );
    }
    if (accepted.length > 0) await upload(accepted, (path) => change((current) => [...current, path]));
  };

  return (
    <div className={cn('space-y-2', className)}>
      <PickerLabel label={label} count={`${value.length} / ${max}`} />
      <div className="flex flex-wrap gap-2">
        {value.map((path, i) => (
          <Thumb
            key={path}
            src={path}
            isCover={i === 0}
            onOpen={() => setViewerIndex(i)}
            onRemove={() => change((current) => current.filter((p) => p !== path))}
            onMakeCover={i > 0 ? () => change((current) => [path, ...current.filter((p) => p !== path)]) : undefined}
          />
        ))}
        {(value.length < max || progress) && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={!!progress}
            aria-label="إضافة صور"
            className={cn('w-24 h-24', addTileClass)}
          >
            {progress ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                {progress.total > 1 && (
                  <span className="text-[11px] tnum" dir="ltr">
                    {progress.done + 1} / {progress.total}
                  </span>
                )}
              </>
            ) : (
              <Plus className="w-6 h-6" />
            )}
          </button>
        )}
      </div>
      {hint && <p className="text-[11px] text-[var(--text-muted)]">{hint}</p>}
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_ACCEPT}
        multiple
        className="hidden"
        onChange={(e) => handleFiles(e.target.files)}
      />
      <ImageGallery images={value} index={viewerIndex} onIndexChange={setViewerIndex} />
    </div>
  );
}

/** منتقي صورة واحدة. kind="qr" لرموز الدفع حتى تبقى قابلة للمسح بعد الضغط. */
export function SingleImagePicker({
  value,
  onChange,
  folder,
  kind,
  label,
  hint,
  onUploadingChange,
}: UploadOptions & {
  value?: string;
  onChange: (next?: string) => void;
  label?: string;
  hint?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const { progress, upload } = useImageUpload({ folder, kind, onUploadingChange });

  const latestOnChange = useRef(onChange);
  useEffect(() => {
    latestOnChange.current = onChange;
  });

  const handleFile = async (picked: FileList | null) => {
    const file = picked?.[0];
    if (file) await upload([file], (path) => latestOnChange.current(path));
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className="space-y-2">
      <PickerLabel label={label} />
      {value ? (
        <div className="group relative w-32 h-32 rounded-[14px] overflow-hidden border border-[var(--border)] shadow-[var(--shadow-sm)]">
          <button
            type="button"
            onClick={() => setViewerIndex(0)}
            aria-label="تكبير الصورة"
            className="block w-full h-full cursor-zoom-in"
          >
            <ResolvedImage src={value} alt="" className="w-full h-full transition-transform duration-[var(--dur-3)] ease-[var(--ease-out)] group-hover:scale-[1.04]" />
          </button>
          <RemoveButton onClick={() => onChange(undefined)} />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={!!progress}
          className={cn('w-32 h-32', addTileClass)}
        >
          {progress ? <Loader2 className="w-5 h-5 animate-spin" /> : <Plus className="w-6 h-6" />}
          {!progress && <span className="text-[11px]">إضافة صورة</span>}
        </button>
      )}
      {hint && <p className="text-[11px] text-[var(--text-muted)]">{hint}</p>}
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_ACCEPT}
        className="hidden"
        onChange={(e) => handleFile(e.target.files)}
      />
      <ImageGallery images={value ? [value] : []} index={viewerIndex} onIndexChange={setViewerIndex} />
    </div>
  );
}

interface Point {
  x: number;
  y: number;
}

/** تكبير الصورة، وإزاحتها بالبكسل عن مركز إطارها. */
export interface ImageZoom extends Point {
  scale: number;
}

export const WHOLE_IMAGE: ImageZoom = { scale: 1, x: 0, y: 0 };
const MAX_ZOOM = 5;
const DOUBLE_TAP_ZOOM = 2.5;
const DOUBLE_TAP_MS = 300;
/** حركة أقصر من هذه (بالبكسل) نقرة لا سحب. */
const TAP_SLOP = 10;
const SWIPE_DISTANCE = 45;

type Frame = Pick<DOMRect, 'width' | 'height'>;

/** يزيح الصورة المكبّرة ولا يُدخل حافتها إطارها. */
export function panImage({ scale, x, y }: ImageZoom, dx: number, dy: number, frame: Frame): ImageZoom {
  const limit = (offset: number, size: number) => {
    const max = (size * (scale - 1)) / 2;
    return Math.min(max, Math.max(-max, offset));
  };
  return { scale, x: limit(x + dx, frame.width), y: limit(y + dy, frame.height) };
}

/** يضاعف التكبير بمقدار factor، والنقطة at (من مركز الإطار) ثابتة في مكانها تحت الإصبع. */
export function zoomImage(zoom: ImageZoom, factor: number, at: Point, frame: Frame): ImageZoom {
  const scale = Math.min(MAX_ZOOM, Math.max(1, zoom.scale * factor));
  const growth = scale / zoom.scale;
  return panImage({ scale, x: at.x - (at.x - zoom.x) * growth, y: at.y - (at.y - zoom.y) * growth }, 0, 0, frame);
}

/** 1 التالية و-1 السابقة: التالية على يسار الحالية، فالسحب نحو اليمين يأتي بها. 0 = ليس سحباً أفقياً. */
export function swipeStep(dx: number, dy: number): 1 | -1 | 0 {
  if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx > 0 ? 1 : -1;
}

/**
 * صورة العارض: نقرتان أو عجلة الفأرة أو إصبعان للتكبير، والسحب يحرّك المكبّرة وينتقل بين غيرها.
 * صفحة التطبيق نفسها تمنع تكبير المتصفح (viewport)، فالتكبير هنا بتحويل CSS.
 */
function ZoomableImage({ src, onSwipe }: { src: string; onSwipe: (step: 1 | -1) => void }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(WHOLE_IMAGE);
  /** مواضع الأصابع على الصورة الآن. */
  const fingers = useRef(new Map<number, Point>());
  const gesture = useRef({ start: { x: 0, y: 0 }, pinched: false });
  const lastTap = useRef({ time: -Infinity, x: 0, y: 0 });

  /** موضع المؤشر من مركز الإطار، ومقاس الإطار. */
  const locate = (e: { clientX: number; clientY: number }) => {
    const frame = frameRef.current!.getBoundingClientRect();
    return { frame, at: { x: e.clientX - frame.left - frame.width / 2, y: e.clientY - frame.top - frame.height / 2 } };
  };

  const onWheel = useEffectEvent((e: WheelEvent) => {
    const { at, frame } = locate(e);
    const pixels = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 33 : e.deltaY;
    // إصبعان على لوحة اللمس يصلان عجلةً مع ctrl وبخطوات أصغر
    const factor = Math.exp(-pixels * (e.ctrlKey ? 0.01 : 0.002));
    setZoom((current) => zoomImage(current, factor, at, frame));
  });
  useEffect(() => {
    const element = frameRef.current;
    if (!element) return;
    // مستمع React للعجلة لا يستطيع منع تمرير الصفحة وتكبيرها
    const listener = (e: WheelEvent) => {
      e.preventDefault();
      onWheel(e);
    };
    element.addEventListener('wheel', listener, { passive: false });
    return () => element.removeEventListener('wheel', listener);
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { at } = locate(e);
    if (fingers.current.size === 0) gesture.current = { start: at, pinched: false };
    else gesture.current.pinched = true;
    fingers.current.set(e.pointerId, at);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const from = fingers.current.get(e.pointerId);
    if (!from) return;
    const { at, frame } = locate(e);
    const other = [...fingers.current].find(([id]) => id !== e.pointerId)?.[1];
    fingers.current.set(e.pointerId, at);
    const [dx, dy] = [at.x - from.x, at.y - from.y];
    if (!other) {
      setZoom((current) => panImage(current, dx, dy, frame));
      return;
    }
    const spread = (p: Point) => Math.hypot(p.x - other.x, p.y - other.y);
    const factor = spread(from) > 0 ? spread(at) / spread(from) : 1;
    const middle = { x: (from.x + other.x) / 2, y: (from.y + other.y) / 2 };
    setZoom((current) => panImage(zoomImage(current, factor, middle, frame), dx / 2, dy / 2, frame));
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!fingers.current.delete(e.pointerId) || fingers.current.size > 0 || gesture.current.pinched) return;
    const { at, frame } = locate(e);
    const { start } = gesture.current;
    if (Math.hypot(at.x - start.x, at.y - start.y) < TAP_SLOP) {
      const tap = lastTap.current;
      const double = e.timeStamp - tap.time < DOUBLE_TAP_MS && Math.hypot(at.x - tap.x, at.y - tap.y) < TAP_SLOP * 3;
      lastTap.current = { time: double ? -Infinity : e.timeStamp, ...at };
      if (double) setZoom(zoom.scale > 1 ? WHOLE_IMAGE : zoomImage(zoom, DOUBLE_TAP_ZOOM, at, frame));
      return;
    }
    const step = zoom.scale === 1 && e.pointerType !== 'mouse' ? swipeStep(at.x - start.x, at.y - start.y) : 0;
    if (step) onSwipe(step);
  };

  return (
    <div
      ref={frameRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={(e) => fingers.current.delete(e.pointerId)}
      onDragStart={(e) => e.preventDefault()}
      className={cn(
        'min-w-0 flex-1 touch-none select-none overflow-hidden rounded-xl bg-[var(--surface-variant)]',
        zoom.scale > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in',
      )}
    >
      <div style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` }}>
        <ResolvedImage src={src} alt="" className="min-h-40 max-h-[65vh] w-full object-contain" />
      </div>
    </div>
  );
}

/**
 * عارض الصور: السابق والتالي وعدّاد، والسحب على الشاشة، ومفاتيح الأسهم (الأيسر = التالي،
 * باتجاه القراءة). index = null مغلق.
 */
export function ImageGallery({
  images,
  index,
  onIndexChange,
  title = 'عرض الصورة',
}: {
  images: string[];
  index: number | null;
  onIndexChange: (index: number | null) => void;
  title?: string;
}) {
  const current = index === null ? undefined : images[index];
  const open = !!current;
  const navigable = open && images.length > 1;

  const step = (delta: number) => {
    if (index !== null && navigable) onIndexChange((index + delta + images.length) % images.length);
  };
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') step(1);
    else if (e.key === 'ArrowRight') step(-1);
  });

  useEffect(() => {
    if (!open) return;
    const listener = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [open]);

  if (!open) return null;
  return (
    <Modal open onClose={() => onIndexChange(null)} title={title} maxWidth={640}>
      <div className="flex items-center gap-2">
        {navigable && (
          <button type="button" onClick={() => step(-1)} aria-label="الصورة السابقة" className="btn-nav">
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
        <ZoomableImage key={index} src={current} onSwipe={step} />
        {navigable && (
          <button type="button" onClick={() => step(1)} aria-label="الصورة التالية" className="btn-nav">
            <ChevronLeft className="w-4 h-4" />
          </button>
        )}
      </div>
      {navigable && index !== null && (
        <p className="mt-3 text-center text-[12px] font-semibold text-[var(--text-secondary)] tnum" dir="ltr" aria-live="polite">
          {index + 1} / {images.length}
        </p>
      )}
    </Modal>
  );
}

export function ImageRow({
  value,
  onOpen,
}: {
  value: string[];
  onOpen: (index: number) => void;
}) {
  if (value.length === 0) return null;
  return (
    <div className="flex gap-2 overflow-x-auto py-1">
      {value.map((p, i) => (
        <button
          key={i}
          type="button"
          onClick={() => onOpen(i)}
          aria-label={`تكبير الصورة ${i + 1}`}
          className="group w-20 h-20 shrink-0 rounded-[14px] overflow-hidden border border-[var(--border)] shadow-[var(--shadow-xs)] transition-[box-shadow,border-color,transform] duration-[var(--dur-2)] ease-[var(--ease-out)] hover:border-[var(--border-light)] hover:shadow-[var(--shadow-md)] hover:-translate-y-0.5"
        >
          <ResolvedImage src={p} alt="" className="w-full h-full transition-transform duration-[var(--dur-3)] ease-[var(--ease-out)] group-hover:scale-[1.05]" />
        </button>
      ))}
    </div>
  );
}

export { isStoredPath, ImageIcon };