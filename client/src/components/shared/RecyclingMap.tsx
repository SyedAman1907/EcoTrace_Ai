import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { attachConfiguredTileLayer } from '../../config/mapProvider';

export interface CenterMarker {
  id: string;
  centerName: string;
  city: string;
  latitude: number | string;
  longitude: number | string;
  supportedPlastics: string[];
  dailyCapacityKg: number | string;
}

export interface HotspotPoint {
  lat: number;
  lng: number;
  city: string;
  totalKg: number;
  count: number;
}

export function RecyclingMap({
  centers,
  hotspots = [],
  height = '380px',
}: {
  centers: CenterMarker[];
  hotspots?: HotspotPoint[];
  height?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [tileError, setTileError] = useState('');

  useEffect(() => {
    if (!containerRef.current) return;

    if (!mapRef.current) {
      mapRef.current = L.map(containerRef.current).setView([20.5937, 78.9629], 5);
      attachConfiguredTileLayer(mapRef.current, setTileError);
    }

    const map = mapRef.current;
    // Clear previous markers/circles
    map.eachLayer((layer) => {
      if (layer instanceof L.CircleMarker || layer instanceof L.Circle) {
        map.removeLayer(layer);
      }
    });

    const bounds: [number, number][] = [];

    centers.forEach((c) => {
      const lat = Number(c.latitude);
      const lng = Number(c.longitude);
      if (Number.isNaN(lat) || Number.isNaN(lng)) return;
      bounds.push([lat, lng]);
      L.circleMarker([lat, lng], {
        radius: 9,
        color: '#172D23',
        fillColor: '#22C55E',
        fillOpacity: 0.9,
        weight: 2,
      })
        .bindPopup(
          `<strong>${c.centerName}</strong><br/>${c.city}<br/>Plastics: ${c.supportedPlastics.join(', ')}<br/>Daily Capacity: ${c.dailyCapacityKg} kg`
        )
        .addTo(map);
    });

    hotspots.forEach((h) => {
      bounds.push([h.lat, h.lng]);
      L.circle([h.lat, h.lng], {
        radius: Math.min(2500, Math.max(400, h.totalKg * 20)),
        color: '#f59e0b',
        fillColor: '#f59e0b',
        fillOpacity: 0.25,
        weight: 1,
      })
        .bindPopup(
          `<strong>Aggregated Hotspot (${h.city})</strong><br/>${h.count} batches • ~${h.totalKg} kg`
        )
        .addTo(map);
    });

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
    }
  }, [centers, hotspots]);

  return (
    <div className="space-y-2">
      {tileError && (
        <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs">
          {tileError}
        </div>
      )}
      <div
        ref={containerRef}
        style={{ height }}
        className="w-full rounded-2xl border border-border overflow-hidden z-0"
      />
    </div>
  );
}
