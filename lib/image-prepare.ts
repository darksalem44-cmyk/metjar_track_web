/** تجهيز الصور قبل رفعها: ترندسي يقبل JPEG وPNG وWebP فقط وحتى 10 ميغابايت. */

export type ImageKind = 'photo' | 'qr';

export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
const MAX_BYTES = 10 * 1024 * 1024;

const EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** رموز QR أصغر وأوضح: ضغطها القوي يجعلها غير قابلة للمسح. */
const PRESETS: Record<ImageKind, { maxSide: number; quality: number }> = {
  photo: { maxSide: 1920, quality: 0.8 },
  qr: { maxSide: 1080, quality: 0.92 },
};

export interface PreparedImage {
  file: File;
  extension: string;
}

/** نوع الملف؛ بعض الأجهزة لا تملأ type فيُستنتج من الامتداد. */
export function imageType(file: { type: string; name: string }): string | null {
  const type = file.type || { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[
    file.name.split('.').pop()?.toLowerCase() ?? ''
  ];
  return type && EXTENSIONS[type] ? type : null;
}

/** الأبعاد بعد التصغير: أطول ضلع حتى maxSide، ولا تُكبَّر صورة أصغر منه. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * يصغّر الصورة ويحوّلها إلى JPEG، ويُبقي الأصل إن لم يصغر حجمه.
 * يرمي رسالة عربية إن كان الملف غير مقبول أو لا يمكن قراءته.
 */
export async function prepareImage(file: File, kind: ImageKind = 'photo'): Promise<PreparedImage> {
  const type = imageType(file);
  if (!type) throw 'صيغة الصورة غير مدعومة، المقبول: JPEG وPNG وWebP';
  if (file.size > MAX_BYTES) throw 'حجم الصورة أكبر من 10 ميغابايت';

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw 'تعذّرت قراءة الصورة، قد تكون تالفة';
  }

  const { maxSide, quality } = PRESETS[kind];
  const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context) {
    // JPEG بلا شفافية: خلفية بيضاء بدل السوداء للشعارات الشفافة
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
  }
  bitmap.close();
  const blob = context && (await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality)));

  if (blob && blob.size < file.size) {
    return { file: new File([blob], 'image.jpg', { type: 'image/jpeg' }), extension: 'jpg' };
  }
  return { file: file.type ? file : new File([file], file.name, { type }), extension: EXTENSIONS[type] };
}
