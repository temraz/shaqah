import { useEffect, useState } from 'react';
import { MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import { LocateFixed, MapPin } from 'lucide-react';
import { useT } from '@/i18n';
import { Button, Modal, useToast } from '@/components/ui';

function TrackCenter({ onMove }: { onMove: (lat: number, lng: number) => void }) {
  const map = useMapEvents({
    moveend: () => {
      const c = map.getCenter();
      onMove(c.lat, c.lng);
    },
  });
  return null;
}

function GoTo({ target }: { target: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (target) map.setView(target, 17);
  }, [map, target]);
  return null;
}

/** Drag the map so the fixed pin sits on the building (map_picker.dart). */
export function MapPicker({ open, onClose, start, areaName, onPick }: { open: boolean; onClose: () => void; start: { lat: number; lng: number }; areaName: string; onPick: (lat: number, lng: number) => void }) {
  const { t } = useT();
  const toast = useToast();
  const [center, setCenter] = useState(start);
  const [goto, setGoto] = useState<[number, number] | null>(null);
  const locate = () => {
    if (!navigator.geolocation) return toast(t('Could not get your location'), 'error');
    navigator.geolocation.getCurrentPosition(
      (p) => setGoto([p.coords.latitude, p.coords.longitude]),
      () => toast(t('Location access is off. You can still drag the map to your building.'), 'error'),
    );
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('Set location')}
      wide
      footer={
        <>
          <Button variant="secondary" icon={LocateFixed} onClick={locate}>
            {t('Use my location')}
          </Button>
          <Button
            onClick={() => {
              onPick(center.lat, center.lng);
              onClose();
            }}
          >
            {t('Confirm location')}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-small text-muted">{t('Drag the map so the pin sits on your building · {a}', { a: t(areaName) })}</p>
      <div className="relative isolate h-[55vh] overflow-hidden rounded-input" dir="ltr">
        {open && (
          <MapContainer center={[start.lat, start.lng]} zoom={16} className="h-full w-full">
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
            <TrackCenter onMove={(lat, lng) => setCenter({ lat, lng })} />
            <GoTo target={goto} />
          </MapContainer>
        )}
        <MapPin className="pointer-events-none absolute left-1/2 top-1/2 z-[500] h-10 w-10 -translate-x-1/2 -translate-y-full fill-accent text-white" aria-hidden />
      </div>
    </Modal>
  );
}
