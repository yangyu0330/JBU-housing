import { useEffect, useRef, useState } from "react";
import type { MarkerGroup } from "@/domain/deals";
import { loadMaps } from "@/lib/kakao";

type Pin = { anchor: HTMLDivElement; button: HTMLButtonElement };

// Keep the geographic points fixed. Move only the labels, using their rendered
// sizes so a change of zoom, font or result count cannot merge tap targets.
function placeLabels(map: HTMLElement, pins: Pin[]) {
  const bounds = map.getBoundingClientRect();
  const placed: { x: number; y: number; width: number; height: number }[] = [];
  const gap = 6;
  const centers = pins
    .map(({ anchor, button }) => {
      const point = anchor.getBoundingClientRect();
      return {
        anchor,
        button,
        left: point.left - bounds.left,
        top: point.top - bounds.top,
        width: button.offsetWidth,
        height: button.offsetHeight,
      };
    })
    .sort((a, b) => a.top - b.top || a.left - b.left);
  for (const { anchor, button, left, top, width, height } of centers) {
    if (left < 0 || top < 0 || left > bounds.width || top > bounds.height) {
      button.style.visibility = "hidden";
      continue;
    }
    button.style.visibility = "";
    const x = Math.max(width / 2 + gap, Math.min(left, bounds.width - width / 2 - gap));
    const min = height / 2 + gap,
      max = bounds.height - height / 2 - 24;
    const ideal = Math.max(min, Math.min(max, top));
    const neighbors = placed.filter((p) => Math.abs(p.x - x) < (width + p.width) / 2 + gap);
    const candidates = [
      ideal,
      ...neighbors.flatMap((p) => {
        const delta = (p.height + height) / 2 + gap;
        return [p.y + delta, p.y - delta];
      }),
    ];
    const y =
      candidates
        .filter(
          (v) =>
            v >= min &&
            v <= max &&
            neighbors.every((p) => Math.abs(p.y - v) >= (p.height + height) / 2 + gap),
        )
        .sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal))[0] ?? ideal;
    placed.push({ x, y, width, height });
    const dx = x - left,
      dy = y - top;
    button.style.left = dx + "px";
    button.style.top = dy + "px";
    anchor.style.setProperty("--length", Math.hypot(dx, dy) + "px");
    anchor.style.setProperty("--angle", Math.atan2(dy, dx) + "rad");
  }
}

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
        const pins: Pin[] = [];
        for (const group of groups) {
          const position = at(group);
          bounds.extend(position);
          const content = document.createElement("div");
          content.className = "map-anchor";
          const button = document.createElement("button");
          button.type = "button";
          button.style.visibility = "hidden";
          button.className = "map-marker";
          button.textContent = group.anchor.label.split("역")[0] + " · " + group.count + "건";
          button.onclick = () => select(group);
          content.append(button);
          pins.push({ anchor: content, button });
          const overlay = new api.CustomOverlay({ map, content, position, clickable: true });
          cleanup.push(() => {
            button.onclick = null;
            overlay.setMap(null);
          });
        }
        let frame = 0;
        const arrange = () => {
          if (!frame)
            frame = requestAnimationFrame(() => {
              frame = 0;
              if (mounted) placeLabels(element, pins);
            });
        };
        api.event?.addListener(map, "bounds_changed", arrange);
        const labels = new ResizeObserver(arrange);
        for (const { button } of pins) labels.observe(button);
        cleanup.push(() => {
          api.event?.removeListener(map, "bounds_changed", arrange);
          labels.disconnect();
          cancelAnimationFrame(frame);
        });
        const resize = () => {
          map.relayout();
          if (groups.length > 1) map.setBounds(bounds, 56, 68, 56, 68);
          arrange();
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
