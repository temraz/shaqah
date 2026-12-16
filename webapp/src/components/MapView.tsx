// OpenStreetMap via Leaflet (the app uses flutter_map with OSM). A teal dot marks the pin.
import { useEffect } from 'react';
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';

const OSM = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

function Recenter({ lat, lng, zoom }: { lat: number; lng: number; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], zoom);
  }, [map, lat, lng, zoom]);
  return null;
}

function ClickToPin({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

export function MapView({
  lat,
  lng,
  pin,
  zoom = 15,
  onPick,
  className = 'h-56',
  label,
}: {
  lat: number;
  lng: number;
  pin?: { lat: number; lng: number } | null;
  zoom?: number;
  onPick?: (lat: number, lng: number) => void;
  className?: string;
  label: string;
}) {
  return (
    <div className={`isolate overflow-hidden rounded-input ${className}`} role="region" aria-label={label} dir="ltr">
      <MapContainer center={[lat, lng]} zoom={zoom} scrollWheelZoom={!!onPick} className="h-full w-full" attributionControl>
        <TileLayer url={OSM} attribution={ATTRIBUTION} />
        <Recenter lat={lat} lng={lng} zoom={zoom} />
        {pin && <CircleMarker center={[pin.lat, pin.lng]} radius={10} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2D6F87', fillOpacity: 1 }} />}
        {onPick && <ClickToPin onPick={onPick} />}
      </MapContainer>
    </div>
  );
}
