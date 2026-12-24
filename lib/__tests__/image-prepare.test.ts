import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fitWithin, imageType, prepareImage } from '../image-prepare';

const file = (size: number, type = 'image/png', name = 'a.png') => new File([new Uint8Array(size)], name, { type });

/** متصفح وهمي: createImageBitmap يعيد أبعاداً، وtoBlob يعيد ملفاً بحجم محدد. */
function stubBrowser(source: { width: number; height: number } | Error, outputSize = 10) {
  const canvas = {
    width: 0,
    height: 0,
    quality: 0,
    getContext: () => ({ fillRect() {}, drawImage() {} }),
    toBlob(this: { quality: number }, done: (blob: Blob) => void, type: string, quality: number) {
      this.quality = quality;
      done(new Blob([new Uint8Array(outputSize)], { type }));
    },
  };
  vi.stubGlobal('createImageBitmap', async () => {
    if (source instanceof Error) throw source;
    return { ...source, close() {} };
  });
  vi.stubGlobal('document', { createElement: () => canvas });
  return canvas;
}

describe('prepareImage', () => {
  beforeEach(() => void stubBrowser({ width: 4000, height: 3000 }));
  afterEach(() => vi.unstubAllGlobals());

  it('يصغّر إلى 1920 ويحوّل إلى JPEG', async () => {
    const canvas = stubBrowser({ width: 3000, height: 4000 });
    const { file: out, extension } = await prepareImage(file(1000));
    expect([canvas.width, canvas.height, canvas.quality]).toEqual([1440, 1920, 0.8]);
    expect([out.type, out.size, extension]).toEqual(['image/jpeg', 10, 'jpg']);
  });

  it('رمز QR بجودة أعلى', async () => {
    const canvas = stubBrowser({ width: 2000, height: 2000 });
    await prepareImage(file(1000), 'qr');
    expect([canvas.width, canvas.quality]).toEqual([1080, 0.92]);
  });

  it('يُبقي الأصل إن لم يصغر', async () => {
    stubBrowser({ width: 100, height: 100 }, 5000);
    const original = file(1000);
    expect(await prepareImage(original)).toEqual({ file: original, extension: 'png' });
  });

  it('يرفض ما لا يقبله ترندسي برسالة عربية', async () => {
    await expect(prepareImage(file(10, 'image/heic', 'a.heic'))).rejects.toContain('غير مدعومة');
    await expect(prepareImage(file(10, 'image/svg+xml', 'a.svg'))).rejects.toContain('غير مدعومة');
    await expect(prepareImage(file(10 * 1024 * 1024 + 1))).rejects.toContain('10 ميغابايت');
    stubBrowser(new Error('decode'));
    await expect(prepareImage(file(10))).rejects.toContain('تعذّرت قراءة');
  });
});

describe('مساعدات', () => {
  it('النوع من الامتداد إن لم يحدده الجهاز', () => {
    expect(imageType({ type: '', name: 'photo.JPEG' })).toBe('image/jpeg');
    expect(imageType({ type: '', name: 'photo' })).toBeNull();
    expect(imageType({ type: 'image/gif', name: 'a.jpg' })).toBeNull();
  });

  it('لا يكبّر صورة صغيرة', () => {
    expect(fitWithin(800, 600, 1920)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(10000, 1, 1920)).toEqual({ width: 1920, height: 1 });
  });
});
