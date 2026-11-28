'use client';

import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { bengaluruRecords, bengaluruStatuses, type BengaluruStatus } from '@/domain/bengaluruPilot';

const bounds: L.LatLngBoundsExpression = [[12.92, 77.50], [13.05, 77.80]];

type Props = {
  filter: 'all' | BengaluruStatus;
  selectedId: string;
  onSelect: (id: string) => void;
};

export function BengaluruPilotMap({ filter, selectedId, onSelect }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef(new Map<string, L.Marker>());
  const [tilesFailed, setTilesFailed] = useState(false);

  useEffect(() => {
    if (!containerRef.current) return;

    const map = L.map(containerRef.current, { scrollWheelZoom: false, zoomSnap: 0.25, zoomControl: false });
    L.control.zoom({ position: 'topright' }).addTo(map);
    map.fitBounds(bounds, { padding: [20, 20] });
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
      referrerPolicy: 'strict-origin-when-cross-origin',
    });
    let tileErrors = 0;
    tiles.on('loading', () => { tileErrors = 0; });
    tiles.on('tileerror', () => { tileErrors += 1; });
    tiles.on('load', () => setTilesFailed(tileErrors > 0));
    tiles.addTo(map);
    mapRef.current = map;

    const markers = markersRef.current;
    for (const record of bengaluruRecords) {
      if (!record.point) continue;

      const { label, color } = bengaluruStatuses[record.status];
      const marker = L.marker(record.point.coordinates, {
        title: `${label}: ${record.title}`,
        icon: L.divIcon({
          className: 'bengaluru-map-marker',
          html: `<span aria-hidden="true" class="bengaluru-pin" data-status="${record.status}" style="color: ${color}"></span>`,
          iconSize: [32, 32],
        }),
      });
      marker.on('click', () => onSelect(record.id));
      marker.on('add', () => {
        const icon = marker.getElement();
        if (!icon) return;
        icon.setAttribute('aria-label', marker.options.title ?? record.title);
        // Leaflet focuses the scrollable map on mousedown. Keep the pin in place through the click.
        L.DomEvent.on(icon, 'mousedown', L.DomEvent.stopPropagation);
        icon.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            onSelect(record.id);
          }
        });
      });
      markers.set(record.id, marker);
    }

    return () => {
      markers.clear();
      map.remove();
      mapRef.current = null;
    };
  }, [onSelect]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const record of bengaluruRecords) {
      const marker = markersRef.current.get(record.id);
      if (!marker) continue;

      if (filter === 'all' || filter === record.status) {
        if (!map.hasLayer(marker)) marker.addTo(map);
        marker.getElement()?.setAttribute('aria-pressed', String(record.id === selectedId));
      } else {
        marker.remove();
      }
    }
  }, [filter, selectedId]);

  return (
    <>
      <div ref={containerRef} className="absolute inset-0 bg-slate-950" />
      {tilesFailed && (
        <p role="status" className="pointer-events-none absolute inset-x-3 bottom-7 z-[500] ml-auto w-fit max-w-[calc(100%-1.5rem)] rounded-lg border border-slate-600 bg-slate-950/95 px-3 py-2 text-sm text-slate-200">
          Some basemap tiles are unavailable. Evidence records remain available.
        </p>
      )}
    </>
  );
}
