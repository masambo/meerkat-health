import { ReactNode } from "react";

export type MeterPart = { label: string; value: number };

const PART_STYLES = [
  "bg-ink text-ink-foreground",
  "bg-highlight text-highlight-foreground",
  "hatch bg-white/40 text-foreground",
  "border border-foreground/40 text-foreground",
];

/** Today's split as one labelled bar: dark, sunshine, hatched, then outlined. */
function Meter({ parts }: { parts: MeterPart[] }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  if (!total) return null;
  const shown = parts.filter((part) => part.value > 0);
  return (
    <div className="mt-7 flex w-full max-w-3xl gap-1.5" role="img" aria-label={shown.map((part) => `${part.label}: ${part.value}`).join(", ")}>
      {shown.map((part) => {
        const index = parts.indexOf(part);
        const share = Math.round((part.value / total) * 100);
        return (
          <div key={part.label} className="min-w-[5.5rem]" style={{ flexGrow: part.value, flexBasis: 0 }}>
            <p className="mb-2 truncate pl-1 text-[13px] text-foreground/80">{part.label}</p>
            <div className={`flex h-11 items-center rounded-full px-4 text-xs tabular-nums ${PART_STYLES[index % PART_STYLES.length]}`}>
              {part.value} · {share}%
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** The greeting at the top of the overview: a large, light headline on the warm backdrop. */
export function HomeHero({
  eyebrow,
  title,
  summary,
  actions,
  meter,
}: {
  eyebrow: string;
  title: string;
  summary: ReactNode;
  actions?: ReactNode;
  meter?: MeterPart[];
}) {
  return (
    <section className="relative mb-8">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div className="min-w-0 max-w-3xl">
          <p className="text-[13px] text-muted-foreground">{eyebrow}</p>
          <h1 className="mt-2 text-[2.5rem] leading-[1.05] font-light tracking-[-0.025em] sm:text-[3.25rem]">{title}</h1>
          <div className="mt-3 max-w-xl text-sm leading-6 text-muted-foreground">{summary}</div>
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {meter ? <Meter parts={meter} /> : null}
    </section>
  );
}
