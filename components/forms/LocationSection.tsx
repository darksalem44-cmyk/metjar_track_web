'use client';

import dynamic from 'next/dynamic';
import { LocateFixed, MapPin } from 'lucide-react';
import { Button } from '@/components/ui/controls';
import type { LatLngValue } from '@/components/ui/LocationMap';
import { toastError } from '@/lib/toast';
import { FormSection } from './SharedFormParts';

const LocationMap = dynamic(() => import('@/components/ui/LocationMap'), {
  ssr: false,
  loading: () => <div className="h-[260px] rounded-xl border border-[var(--border)] bg-[var(--surface-variant)]" />,
});

function Coordinates({ position }: { position: LatLngValue }) {
  return (
    <span dir="ltr" className="text-[12px] font-semibold text-[var(--text-secondary)] tnum">
      {position.latitude.toFixed(6)}, {position.longitude.toFixed(6)}
    </span>
  );
}

/** اختيار الموقع في النموذج: بالضغط على الخريطة أو بزر «موقعي الحالي». */
export function LocationSection({
  value,
  onChange,
  start,
  locating,
  onLocate,
}: {
  value?: LatLngValue;
  onChange: (position?: LatLngValue) => void;
  /** موقع الموظف إن عُرف: تبدأ منه الخريطة ما دام الموقع لم يُحدَّد. */
  start?: LatLngValue;
  locating: boolean;
  onLocate: () => Promise<LatLngValue>;
}) {
  const locate = async () => {
    try {
      onChange(await onLocate());
    } catch (error) {
      toastError(typeof error === 'string' ? error : 'تعذّر قراءة الموقع، حاول مرة أخرى');
    }
  };
  return (
    <FormSection title="الموقع على الخريطة" icon={<MapPin />}>
      {/* الخريطة ليست حقلاً يقفله fieldset أثناء الحفظ */}
      <div className="relative in-disabled:pointer-events-none">
        <LocationMap center={value} start={start} onSelect={onChange} />
        <Button
          type="button"
          variant="surface"
          size="sm"
          onClick={locate}
          loading={locating}
          icon={<LocateFixed className="h-4 w-4" aria-hidden="true" />}
          className="absolute start-2 top-2 z-10"
        >
          موقعي الحالي
        </Button>
      </div>
      {value && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Coordinates position={value} />
          <Button type="button" variant="outline" size="sm" onClick={() => onChange(undefined)}>
            إلغاء تحديد الموقع
          </Button>
        </div>
      )}
    </FormSection>
  );
}

/** الموقع في صفحتي التفاصيل: خريطة للعرض فقط. */
export function LocationCard({ position }: { position: LatLngValue }) {
  return (
    <section className="card mb-5 space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[14px] font-bold text-[var(--text)]">
          <MapPin className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
          الموقع على الخريطة
        </h3>
        <Coordinates position={position} />
      </div>
      <LocationMap center={position} zoom={15} heightClass="h-[200px]" />
    </section>
  );
}
