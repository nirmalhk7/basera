import { useEffect, type RefObject } from 'react';
import type L from 'leaflet';

const offsets: Record<string, [number, number]> = {
  ArrowLeft: [-80, 0], ArrowRight: [80, 0], ArrowUp: [0, -80], ArrowDown: [0, 80],
};

export function useBoundaryKeyboardPan(mapRef: RefObject<L.Map | null>, editing: boolean) {
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !editing) return;
    const container = map.getContainer();
    const pan = (event: KeyboardEvent) => {
      if (event.target !== container || event.altKey || event.ctrlKey || event.metaKey) return;
      const offset = offsets[event.key];
      if (!offset) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const scale = event.shiftKey ? 3 : 1;
      map.panBy([offset[0] * scale, offset[1] * scale], { animate: false });
    };
    container.addEventListener('keydown', pan, true);
    return () => container.removeEventListener('keydown', pan, true);
  }, [mapRef, editing]);
}
