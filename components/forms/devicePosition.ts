'use client';

import { useEffect, useState } from 'react';
import type { LatLngValue } from '@/components/ui/LocationMap';

const PERMISSION_DENIED = 1;
const FAILED = 'تعذّر قراءة الموقع، حاول مرة أخرى';
/** أطول انتظار لزر «موقعي الحالي»: مهلة المتصفح لا تبدأ قبل منح الإذن، وتجاهل سؤاله قد لا يعيد جواباً. */
const LOCATE_LIMIT_MS = 30_000;

/** موقع الجهاز الآن؛ يطلب الإذن من المتصفح إن لم يُمنح بعد، ويرمي رسالة عربية عند تعذّره. */
export function readDevicePosition(): Promise<LatLngValue> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject('هذا المتصفح لا يدعم تحديد الموقع');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      ({ code }) =>
        reject(
          code === PERMISSION_DENIED
            ? 'لم يُسمح بالوصول إلى موقعك. اسمح به من إعدادات المتصفح ثم أعد المحاولة'
            : FAILED,
        ),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  });
}

/**
 * موقع الموظف أثناء الإضافة، يُحفظ مع السجل الجديد. يُقرأ عند فتح نموذج الإضافة كما في
 * الموبايل: المتصفح يسأل عن الإذن مرة ويتذكر الجواب، والرفض لا يوقف شيئاً ولا يُنبَّه عليه.
 */
export function useDevicePosition(adding: boolean) {
  const [position, setPosition] = useState<LatLngValue>();
  /** الزر ينتظر جواباً: الحفظ الآن يضيّعه. القراءة الصامتة عند فتح النموذج لا تُحسب. */
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!adding) return;
    let active = true;
    readDevicePosition()
      .then((found) => {
        if (active) setPosition((current) => current ?? found);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [adding]);

  /** زر «موقعي الحالي». */
  const locate = async (): Promise<LatLngValue> => {
    setLocating(true);
    try {
      const found = await new Promise<LatLngValue>((resolve, reject) => {
        readDevicePosition().then(resolve, reject);
        setTimeout(() => reject(FAILED), LOCATE_LIMIT_MS);
      });
      setPosition(found);
      return found;
    } finally {
      setLocating(false);
    }
  };
  return { position, locate, locating };
}
