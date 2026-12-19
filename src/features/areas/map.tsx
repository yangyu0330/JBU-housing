import { useEffect, useRef, useState } from "react";
import type { MarkerGroup } from "@/domain/deals";
import { loadMaps } from "@/lib/kakao";

export function MapView({
  groups,
  select,
  onFailure,
}: {
  groups: MarkerGroup[];
  select: (m: MarkerGroup) => void;
  onFailure: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || !groups.length) return;
    let mounted = true;
    const cleanup: (() => void)[] = [];
    loadMaps()
      .then((api) => {
        if (!mounted) return;
        const at = (m: MarkerGroup) => new api.LatLng(m.anchor.lat, m.anchor.lng);
        const map = new api.Map(element, { center: at(groups[0]), level: 5 });
        const bounds = new api.LatLngBounds();
        for (const group of groups) {
          const position = at(group);
          bounds.extend(position);
          const content = document.createElement("button");
          content.type = "button";
          content.className = "map-marker";
          content.textContent = group.anchor.label.split("역")[0] + " · " + group.count + "건";
          content.onclick = () => select(group);
          const overlay = new api.CustomOverlay({ map, content, position, clickable: true });
          cleanup.push(() => {
            content.onclick = null;
            overlay.setMap(null);
          });
        }
        const resize = () => {
          map.relayout();
          if (groups.length > 1) map.setBounds(bounds, 56, 68, 56, 68);
        };
        const observer = new ResizeObserver(resize);
        observer.observe(element);
        cleanup.push(() => observer.disconnect());
        resize();
        setReady(true);
      })
      .catch(() => {
        if (mounted) onFailure();
      });
    return () => {
      mounted = false;
      cleanup.forEach((fn) => fn());
      element.replaceChildren();
    };
  }, [groups, select, onFailure]);
  return (
    <div className="map-holder">
      {!ready && (
        <div className="pending" role="status">
          지도를 여는 중이에요.
        </div>
      )}
      <div className="map" ref={ref} aria-label="셔틀 기준점 지도" />
    </div>
  );
}
