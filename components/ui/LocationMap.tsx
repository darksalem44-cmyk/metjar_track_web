'use client';

import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { MapPin } from 'lucide-react';

const pinIcon = L.divIcon({
  className: 'custom-leaflet-pin',
  html: `<div style="width:34px;height:34px;display:grid;place-items:center;transform:translate(-50%,-100%);">
    <span style="display:block;width:30px;height:30px;border-radius:50% 50% 50% 0;background:#984399;border:3px solid #fff;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(0,0,0,.35);">
      <span style="position:absolute;inset:0;display:grid;place-items:center;">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="#fff" style="transform:rotate(45deg)"><path d="M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/></svg>
      </span>
    </span>
  </div>`,
  iconSize: [34, 34],
  iconAnchor: [17, 34],
  popupAnchor: [0, -34],
});

export interface LatLngValue {
  latitude: number;
  longitude: number;
}

function ClickCatcher({ onSelect }: { onSelect?: (p: LatLngValue) => void }) {
  useMapEvents({
    click(e: L.LeafletMouseEvent) {
      if (onSelect) onSelect({ latitude: e.latlng.lat, longitude: e.latlng.lng });
    },
  });
  return null;
}

function FlyTo({ center, start }: { center?: LatLngValue; start?: LatLngValue }) {
  const map = useMapEvents({});
  const prev = useRef<string | undefined>(undefined);
  const destroyed = useRef(false);

  // Leaflet تطلق unload قبل حذف _mapPane داخل remove()، وأي flyTo بعدها يرمي
  // TypeError في getPosition. العلامة تحمي من تأثير ابن يعمل بعد تنظيف الأب.
  useEffect(() => {
    const onUnload = () => {
      destroyed.current = true;
    };
    map.on('unload', onUnload);
    return () => {
      map.off('unload', onUnload);
    };
  }, [map]);

  useEffect(() => {
    // start يُستعمل مرة واحدة: إلغاء الموقع المحدد لا يعيد الخريطة إليه
    const target = center ?? (prev.current === undefined ? start : undefined);
    if (!target || destroyed.current) return;
    const key = `${target.latitude},${target.longitude}`;
    if (prev.current === key) return;
    prev.current = key;
    map.flyTo([target.latitude, target.longitude], Math.max(map.getZoom(), 13), { duration: 0.6 });
  }, [center, start, map]);
  return null;
}

/** دمشق، كما في تطبيق الموبايل. */
const DEFAULT_VIEW: LatLngValue = { latitude: 33.5138, longitude: 36.2765 };

/** خريطة بدبوس واحد. بلا onSelect للعرض فقط، ولا تخطف عجلة التمرير من الصفحة. */
export default function LocationMap({
  center,
  start,
  onSelect,
  zoom = 13,
  heightClass = 'h-[260px]',
}: {
  /** الموقع المحدد (الدبوس). */
  center?: LatLngValue;
  /** ما تبدأ منه الخريطة قبل تحديد موقع، ولو وصل بعد فتحها. */
  start?: LatLngValue;
  onSelect?: (p: LatLngValue) => void;
  zoom?: number;
  heightClass?: string;
}) {
  const view = center ?? start ?? DEFAULT_VIEW;
  return (
    <div className={cn('relative rounded-xl overflow-hidden border border-[var(--border)] z-0', heightClass)}>
      <MapContainer
        center={[view.latitude, view.longitude]}
        zoom={zoom}
        scrollWheelZoom={!!onSelect}
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <ClickCatcher onSelect={onSelect} />
        {center && <Marker position={[center.latitude, center.longitude]} icon={pinIcon} />}
        <FlyTo center={center} start={start} />
      </MapContainer>
      {onSelect && (
        <div className="absolute bottom-2 inset-x-2 z-[500] flex items-center justify-center">
          <span className="flex items-center gap-1.5 rounded-full bg-[var(--surface)]/95 border border-[var(--border)] px-3 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)] shadow-sm backdrop-blur">
            <MapPin className="w-3.5 h-3.5 text-[var(--primary)]" />
            اضغط على الخريطة لتحديد الموقع
          </span>
        </div>
      )}
    </div>
  );
}
