"use client";

import { useEffect, useRef } from "react";

const NUMBER = /-?\d[\d,]*(\.\d+)?/;

/** Shows the text as given, counting its first number up from zero when it first appears. */
export function CountUp({ text, duration = 700 }: { text: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const played = useRef(false);

  useEffect(() => {
    const node = ref.current;
    const match = text.match(NUMBER);
    if (!node || !match || played.current) return;
    played.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const target = Number(match[0].replace(/,/g, ""));
    if (!Number.isFinite(target) || target === 0) return;
    const decimals = match[1] ? match[1].length - 1 : 0;
    const grouped = match[0].includes(",") || Math.abs(target) >= 1000;
    const before = text.slice(0, match.index);
    const after = text.slice((match.index ?? 0) + match[0].length);
    const format = (value: number) =>
      before +
      value.toLocaleString("en-US", {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
        useGrouping: grouped,
      }) +
      after;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      node.textContent = progress < 1 ? format(target * eased) : text;
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      node.textContent = text;
    };
  }, [text, duration]);

  return <span ref={ref}>{text}</span>;
}
