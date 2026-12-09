"use client";

import { useId, useState } from "react";

type Point = { label: string; value: number; detail?: string };

/** A smooth line between points (Catmull-Rom turned into Bézier curves). */
function smooth(points: [number, number][], floor = Infinity) {
  if (points.length < 2) return "";
  let path = `M${points[0][0]},${points[0][1]}`;
  for (let index = 0; index < points.length - 1; index++) {
    const [x0, y0] = points[index - 1] ?? points[index];
    const [x1, y1] = points[index];
    const [x2, y2] = points[index + 1];
    const [x3, y3] = points[index + 2] ?? points[index + 1];
    const c1x = x1 + (x2 - x0) / 6;
    // Never let the curve swing below the axis between two low points.
    const c1y = Math.min(y1 + (y2 - y0) / 6, floor);
    const c2x = x2 - (x3 - x1) / 6;
    const c2y = Math.min(y2 - (y3 - y1) / 6, floor);
    path += ` C${c1x},${c1y} ${c2x},${c2y} ${x2},${y2}`;
  }
  return path;
}

/** Area chart in the brand colour, with a tooltip on the point under the pointer. */
export function AreaChart({
  points,
  format,
  height = 180,
  label,
}: {
  points: Point[];
  format: (value: number) => string;
  height?: number;
  label: string;
}) {
  const id = useId().replace(/:/g, "");
  const [active, setActive] = useState<number | null>(null);
  const width = 600;
  const top = 16;
  const bottom = height - 26;
  const max = Math.max(...points.map((point) => point.value), 1) * 1.15;
  const step = points.length > 1 ? width / (points.length - 1) : width;
  const xy = points.map((point, index) => [index * step, bottom - (point.value / max) * (bottom - top)] as [number, number]);
  const line = smooth(xy, bottom);
  const area = `${line} L${width},${bottom} L0,${bottom} Z`;
  const shown = active ?? points.length - 1;

  return (
    <div className="relative" onMouseLeave={() => setActive(null)}>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full overflow-visible" role="img" aria-label={label}>
        <defs>
          <linearGradient id={`fill-${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--highlight)" stopOpacity="0.75" />
            <stop offset="100%" stopColor="var(--highlight)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((share) => (
          <line
            key={share}
            x1="0"
            x2={width}
            y1={top + (bottom - top) * share}
            y2={top + (bottom - top) * share}
            stroke="color-mix(in srgb, var(--foreground) 14%, transparent)"
            strokeDasharray="4 6"
          />
        ))}
        <path d={area} fill={`url(#fill-${id})`} className="chart-fade" />
        <path d={line} fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" className="chart-draw" pathLength={1} />
        <line x1={xy[shown][0]} x2={xy[shown][0]} y1={top} y2={bottom} stroke="var(--primary)" strokeOpacity="0.25" strokeDasharray="3 4" />
        {xy.map(([x, y], index) => (
          <g key={index}>
            <circle cx={x} cy={y} r={index === shown ? 6 : 3.5} fill={index === shown ? "var(--highlight)" : "#fff"} stroke="var(--primary)" strokeWidth={index === shown ? 3 : 2} className="transition-all duration-200" />
            <rect
              x={x - step / 2}
              y={0}
              width={step}
              height={height}
              fill="transparent"
              onMouseEnter={() => setActive(index)}
              onFocus={() => setActive(index)}
            />
            <text x={x} y={height - 6} textAnchor={index === 0 ? "start" : index === xy.length - 1 ? "end" : "middle"} className="fill-muted-foreground text-[12px]">
              {points[index].label}
            </text>
          </g>
        ))}
      </svg>
      <div
        className="pointer-events-none absolute rounded-full bg-ink px-3 py-1.5 text-xs whitespace-nowrap text-ink-foreground shadow-lg transition-[left,top,transform] duration-200"
        style={{
          left: `${(xy[shown][0] / width) * 100}%`,
          top: `calc(${(xy[shown][1] / height) * 100}% - 12px)`,
          // Near an edge the tooltip hangs inward so it never leaves the card.
          transform: `translate(${xy[shown][0] / width > 0.66 ? "calc(-100% + 10px)" : xy[shown][0] / width < 0.34 ? "-10px" : "-50%"}, -100%)`,
        }}
      >
        <b className="tabular-nums">{format(points[shown].value)}</b>
        <span className="ml-1.5 text-white/60">{points[shown].detail ?? points[shown].label}</span>
      </div>
    </div>
  );
}

/** A ring split into coloured parts, drawn in on first show. */
export function Donut({
  parts,
  size = 168,
  thickness = 18,
  children,
  label,
}: {
  parts: { name: string; value: number; color: string }[];
  size?: number;
  thickness?: number;
  children?: React.ReactNode;
  label: string;
}) {
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const visible = parts.filter((part) => part.value > 0);
  const gap = visible.length > 1 ? 6 : 0;
  let offset = 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="-rotate-90" role="img" aria-label={label}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="color-mix(in srgb, var(--foreground) 8%, transparent)" strokeWidth={thickness} />
        {total > 0
          ? visible.map((part, index) => {
              const length = (part.value / total) * circumference;
              const dash = Math.max(length - gap, 1);
              const circle = (
                <circle
                  key={part.name}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={part.color}
                  strokeWidth={thickness}
                  strokeLinecap={visible.length > 1 ? "butt" : "round"}
                  strokeDasharray={`${dash} ${circumference - dash}`}
                  strokeDashoffset={-offset}
                  className="donut-part"
                  style={{ animationDelay: `${index * 90}ms` }}
                >
                  <title>{`${part.name}: ${part.value}`}</title>
                </circle>
              );
              offset += length;
              return circle;
            })
          : null}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
