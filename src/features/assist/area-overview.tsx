import { MapPin, School } from "lucide-react";
import { campusPoint, stopPoints } from "@/config/shuttles";
import type { MarkerGroup } from "@/domain/deals";

type Place = { lat: number; lng: number };
const points = [campusPoint, ...Object.values(stopPoints)];
const west = Math.min(...points.map((p) => p.lng));
const east = Math.max(...points.map((p) => p.lng));
const south = Math.min(...points.map((p) => p.lat));
const north = Math.max(...points.map((p) => p.lat));
// Keep a fixed extent and a separate label position. Filtering never moves a stop.
function plot(p: Place) {
  return {
    x: 14 + (72 * (p.lng - west)) / (east - west) + "%",
    y: 14 + (57 * (north - p.lat)) / (north - south) + "%",
  };
}
const school = plot(campusPoint);
const labelPositions = new Map([
  [stopPoints.백석.label, { left: "18%", top: "46%" }],
  [stopPoints.대곡.label, { left: "29%", top: "86%" }],
  [stopPoints.원흥.label, { left: "66%", top: "77%" }],
  [stopPoints.삼송.label, { left: "82%", top: "37%" }],
]);

export function campusDistance(p: Place) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((campusPoint.lat - p.lat) * rad) / 2) ** 2 +
    Math.cos(campusPoint.lat * rad) *
      Math.cos(p.lat * rad) *
      Math.sin(((campusPoint.lng - p.lng) * rad) / 2) ** 2;
  return (2 * 6371 * Math.asin(Math.sqrt(a))).toFixed(1);
}

export function AreaOverview({
  groups,
  current,
  pick,
}: {
  groups: MarkerGroup[];
  current?: MarkerGroup;
  pick: (m: MarkerGroup) => void;
}) {
  const stops = groups.map((m) => {
    const { x, y } = plot(m.anchor);
    return { m, x, y, style: labelPositions.get(m.anchor.label) ?? { left: x, top: y } };
  });
  const selected = stops.find((s) => s.m === current);
  return (
    <div className="ai-locator" aria-label="셔틀 기준점 상대 위치" role="group">
      <span aria-hidden="true">↑ 북</span>
      <svg aria-hidden="true" width="100%" height="100%" className="ai-locations">
        {selected && (
          <line
            x1={school.x}
            y1={school.y}
            x2={selected.x}
            y2={selected.y}
            stroke="var(--teal)"
            strokeWidth="2"
            strokeDasharray="4 5"
          />
        )}
        {stops.map(({ m, x, y, style }) => (
          <g key={m.anchor.label}>
            <line
              x1={x}
              y1={y}
              x2={style.left}
              y2={style.top}
              stroke="var(--teal)"
              strokeWidth="1.5"
            />
            <circle
              cx={x}
              cy={y}
              r={m === current ? 8 : 5.5}
              fill="var(--teal)"
              stroke="white"
              strokeWidth="2"
            />
          </g>
        ))}
        <circle cx={school.x} cy={school.y} r="14" fill="var(--deep)" opacity=".15" />
        <circle
          cx={school.x}
          cy={school.y}
          r="7"
          fill="var(--deep)"
          stroke="white"
          strokeWidth="2"
        />
      </svg>
      <a
        className="ai-campus"
        style={{ right: "calc(100% - " + school.x + " + 17px)", top: school.y }}
        href={campusPoint.sourceUrl}
        target="_blank"
        rel="noreferrer"
      >
        <School aria-hidden="true" />
        중부대 정류장
      </a>
      {stops.map(({ m, style }) => (
        <button
          key={m.anchor.label}
          type="button"
          aria-pressed={current === m}
          onClick={() => pick(m)}
          style={style}
        >
          <MapPin />
          {m.anchor.label.split("역")[0]} {m.count}건
        </button>
      ))}
    </div>
  );
}
