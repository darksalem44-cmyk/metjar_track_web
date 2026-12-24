'use client';

import { useRef } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Download, Share2 } from 'lucide-react';
import logo from '@/components/stores/trendsy-logo.png';
import { toast, toastError } from '@/lib/toast';
import { CopyButton } from './accountUtils';
import { Button } from './controls';

/** عرض الرسم بالبكسل: أكبر من المعروض حتى تصلح الصورة المنزّلة للطباعة. */
const CANVAS_SIZE = 720;
/** نسبة الشعار من عرض الرمز (كما في الموبايل). مستوى التصحيح H يحتمل ما يحجبه. */
const LOGO_WIDTH = CANVAS_SIZE * 0.28;

export function qrUrlFromCommercialRegister(commercialRegister?: string): string {
  const register = commercialRegister?.trim();
  return register ? `https://trendsy.com/public/qr/${register.replaceAll('/', '-')}` : '';
}

/** رمز QR بالشعار، مع نسخ رابطه وتنزيله ومشاركته صورة PNG. */
export function QrDisplay({ url, title, fileName }: { url: string; title: string; fileName: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const pngFile = async (): Promise<File> => {
    const blob = await new Promise<Blob | null>((resolve) => {
      if (canvasRef.current) canvasRef.current.toBlob(resolve, 'image/png');
      else resolve(null);
    });
    if (!blob) throw new Error('empty canvas');
    return new File([blob], fileName, { type: 'image/png' });
  };

  const download = async () => {
    try {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await pngFile());
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      toastError('فشل إنشاء صورة الرمز');
    }
  };

  const share = async () => {
    try {
      const data = { title, files: [await pngFile()] };
      if (navigator.canShare?.(data)) {
        await navigator.share(data);
      } else {
        // متصفح لا يشارك الملفات: الرابط أقرب بديل
        await navigator.clipboard.writeText(url);
        toast('تم نسخ الرابط');
      }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') toastError('فشلت المشاركة');
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      {/* أرضية بيضاء في الوضعين: الرمز يُقرأ بالتباين */}
      <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white">
        <QRCodeCanvas
          ref={canvasRef}
          value={url}
          title={title}
          size={CANVAS_SIZE}
          marginSize={4}
          level="H"
          imageSettings={{ src: logo.src, width: LOGO_WIDTH, height: (LOGO_WIDTH * logo.height) / logo.width, excavate: true }}
          style={{ width: 240, height: 240 }}
        />
      </div>
      <p dir="ltr" className="max-w-full break-all text-center text-[12px] text-[var(--text-secondary)]">
        {url}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <CopyButton text={url} label="نسخ الرابط" />
        <Button variant="surface" size="sm" onClick={download} icon={<Download className="h-3.5 w-3.5" />}>
          تنزيل الصورة
        </Button>
        <Button variant="surface" size="sm" onClick={share} icon={<Share2 className="h-3.5 w-3.5" />}>
          مشاركة
        </Button>
      </div>
    </div>
  );
}
