'use client';

import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { translateError } from '@/lib/constants';
import { IMAGE_ACCEPT, type ImageKind } from '@/lib/image-prepare';
import { deleteImageObjects, isStoredPath, resolveImageUrl, uploadImage } from '@/lib/supabase';
import { toastError } from '@/lib/toast';
import { cn } from '@/lib/utils';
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
        <span className="absolute inset-x-0 bottom-0 bg-[var(--primary)] py-1 text-center text-[10px] font-bold leading-none text-white pointer-events-none">
          الغلاف
        </span>
      )}
      {onMakeCover && (
        <button
          type="button"
          onClick={onMakeCover}
          className="absolute inset-x-0 bottom-0 bg-black/55 py-1 text-center text-[10px] font-semibold leading-none text-white backdrop-blur-sm hover:bg-[var(--primary)]"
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
      className="absolute top-1.5 end-1.5 grid place-items-center w-6 h-6 rounded-full bg-black/55 text-white backdrop-blur-sm hover:bg-[var(--error)] active:scale-90"
    >
      <X className="w-3.5 h-3.5" />
    </button>
  );
}

/** «صورة واحدة»، «صورتين»، «5 صور»، «12 صورة» — بعد «تعذّر رفع» و«لم تُضف». */
function imagesCount(n: number): string {
  if (n === 1) return 'صورة واحدة';
  if (n === 2) return 'صورتين';
  return n <= 10 ? `${n} صور` : `${n} صورة`;
}

/**
 * لنموذج فيه أكثر من منتقي صور: هل يوجد رفع جارٍ في أي منها؟
 * تُمرَّر الدالة إلى onUploadingChange في كل منتقٍ، ويُعطَّل زر الحفظ أثناء الرفع.
 */
export function useUploading(): [uploading: boolean, onUploadingChange: (uploading: boolean) => void] {
  const [active, setActive] = useState(0);
  const onUploadingChange = useCallback((uploading: boolean) => setActive((n) => n + (uploading ? 1 : -1)), []);
  return [active > 0, onUploadingChange];
}

interface UploadOptions {
  folder: string;
  kind?: ImageKind;
  /** يُستدعى بـ true عند بدء الرفع وبـ false عند انتهائه (مرة لكل منهما). */
  onUploadingChange?: (uploading: boolean) => void;
}

/**
 * رفع ملفات واحداً بعد آخر. كل صورة تكتمل تصل فوراً إلى onUploaded، فلا تضيع بفشل
 * التي بعدها، والفاشلة تُعرض أسبابها. صورة اكتملت بعد إغلاق النموذج تُحذف من التخزين.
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
    onUploadingChange?.(true);
    for (let i = 0; i < files.length && mounted.current; i++) {
      setProgress({ done: i, total: files.length });
      try {
        const path = await uploadImage(folder, files[i], kind);
        if (mounted.current) onUploaded(path);
        else deleteImageObjects([path]).catch(() => {});
      } catch (error) {
        failures.push(translateError(error));
      }
    }
    setProgress(null);
    onUploadingChange?.(false);
    if (failures.length > 0) {
      toastError(`تعذّر رفع ${imagesCount(failures.length)}: ${[...new Set(failures)].join('، ')}`, 6000);
    }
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
      toastError(`لم تُضف ${imagesCount(files.length - accepted.length)}: الحد الأقصى ${imagesCount(max)}`, 6000);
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

/**
 * عارض الصور: السابق والتالي وعدّاد، ومفاتيح الأسهم (الأيسر = التالي، باتجاه القراءة).
 * index = null مغلق.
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
  const navigable = !!current && images.length > 1;

  const step = (delta: number) => {
    if (index !== null) onIndexChange((index + delta + images.length) % images.length);
  };
  const onArrow = useEffectEvent((delta: number) => step(delta));

  useEffect(() => {
    if (!navigable) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') onArrow(1);
      else if (e.key === 'ArrowRight') onArrow(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigable]);

  return (
    <Modal open={!!current} onClose={() => onIndexChange(null)} title={title} maxWidth={640}>
      <div className="flex items-center gap-2">
        {navigable && (
          <button type="button" onClick={() => step(-1)} aria-label="الصورة السابقة" className="btn-nav">
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
        <ResolvedImage
          src={current}
          alt=""
          className="flex-1 min-w-0 min-h-40 max-h-[65vh] object-contain rounded-xl bg-[var(--surface-variant)]"
        />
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
          className="group w-20 h-20 shrink-0 rounded-[14px] overflow-hidden border border-[var(--border)] shadow-[var(--shadow-xs)] transition-[box-shadow,border-color,transform] duration-[var(--dur-2)] ease-[var(--ease-out)] hover:border-[var(--border-light)] hover:shadow-[var(--shadow-md)] hover:-translate-y-0.5"
        >
          <ResolvedImage src={p} alt="" className="w-full h-full transition-transform duration-[var(--dur-3)] ease-[var(--ease-out)] group-hover:scale-[1.05]" />
        </button>
      ))}
    </div>
  );
}

export { isStoredPath, ImageIcon };