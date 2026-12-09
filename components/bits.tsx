import { ComponentType, ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { ArtIcon } from "@/components/art-icons";
import { CountUp } from "@/components/count-up";
import { label, statusClass } from "@/lib/format";

export const selectClass =
  "h-10 w-full rounded-full border border-input bg-white px-4 text-sm outline-none transition-shadow focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/15 disabled:opacity-50";

export function Field({
  label: title,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-2 text-xs">
      <span className="font-medium">{title}</span>
      {children}
      {hint ? (
        <span className="text-xs leading-5 text-muted-foreground">{hint}</span>
      ) : null}
    </label>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-header mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-1 text-[13px] text-muted-foreground">{eyebrow}</p>
        ) : null}
        <h1 className="text-[2.25rem] leading-[1.1] font-light tracking-[-0.02em] sm:text-[2.75rem]">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
    </div>
  );
}

/** One compact figure. Colour is reserved for tone, not decoration. */
export function StatCard({
  title,
  value,
  hint,
  Icon,
  tone = "default",
  trend,
}: {
  title: string;
  value: ReactNode;
  hint?: string;
  Icon?: ComponentType<{ className?: string; strokeWidth?: number }>;
  tone?: "default" | "good" | "warn";
  /** A change against an earlier period, such as "12%" up. */
  trend?: { text: string; up: boolean; good?: boolean };
}) {
  const toneClass =
    tone === "good"
      ? "bg-emerald-100 text-emerald-800"
      : tone === "warn"
        ? "bg-highlight text-highlight-foreground"
        : "bg-white text-foreground";
  const trendGood = trend ? (trend.good ?? trend.up) : false;
  return (
    <div
      data-slot="card"
      className="relative h-full overflow-hidden rounded-xl border border-border bg-white px-5 py-4.5 transition-[box-shadow,transform] duration-200 after:absolute after:inset-x-5 after:bottom-0 after:h-[3px] after:origin-left after:scale-x-0 after:rounded-full after:bg-highlight after:transition-transform after:duration-300 hover:after:scale-x-100"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="truncate pt-1 text-[13px] text-muted-foreground">{title}</p>
        {Icon ? (
          <span className={`flex size-9 shrink-0 items-center justify-center rounded-full border border-white/80 shadow-[0_6px_14px_-10px_rgb(0_0_0/0.4)] ${toneClass}`}>
            <Icon className="size-4" strokeWidth={1.7} />
          </span>
        ) : null}
      </div>
      <p className="mt-2 truncate text-[1.6rem] leading-[1.15] font-light tracking-[-0.03em] tabular-nums sm:text-[2.1rem]">
        {typeof value === "string" || typeof value === "number" ? <CountUp text={String(value)} /> : value}
      </p>
      {trend || hint ? (
        <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {trend ? (
            <span
              className={`inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-px ${trendGood ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}
            >
              {trend.up ? "↑" : "↓"} {trend.text}
            </span>
          ) : null}
          {hint ? <span className="truncate">{hint}</span> : null}
        </p>
      ) : null}
    </div>
  );
}

export function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs leading-4 ${statusClass(status)}`}
    >
      <span
        className="size-1.5 rounded-full bg-current"
        aria-hidden="true"
      />
      {label(status)}
    </span>
  );
}

export function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="animate-in fade-in-0 slide-in-from-bottom-1 rounded-[calc(var(--radius)*1.8)] border border-dashed border-foreground/15 bg-white/50 px-6 py-12 text-center duration-500">
      <span className="art-tile mx-auto mb-4 size-16">
        <ArtIcon name="documents" className="size-12" />
      </span>
      <p className="text-lg font-normal">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-muted-foreground">
        {detail}
      </p>
    </div>
  );
}

export function LoadingState({
  label: title = "Loading your workspace…",
}: {
  label?: string;
}) {
  return (
    <div role="status" className="space-y-5 py-4">
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle
          className="size-4 animate-spin text-primary"
          aria-hidden="true"
        />
        {title}
      </p>
      <div className="grid gap-4 sm:grid-cols-3" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="shimmer h-28 rounded-[calc(var(--radius)*1.8)]"
          />
        ))}
      </div>
      <div
        className="shimmer h-56 rounded-[calc(var(--radius)*1.8)]"
        aria-hidden="true"
      />
    </div>
  );
}

const AVATAR_TONES = [
  "bg-ink text-ink-foreground",
  "bg-highlight text-highlight-foreground",
  "bg-[#ece8de] text-[#5d574a]",
  "bg-[#e5efe6] text-[#3f6b4b]",
  "bg-[#f3e6dc] text-[#8a5a3c]",
];

/** Initials in a soft circle; the same name always gets the same colour. */
export function Avatar({ name, size = "size-8" }: { name: string; size?: string }) {
  const parts = name.replace(/,/g, " ").split(/\s+/).filter(Boolean);
  const initials = parts.map((part) => part[0]).slice(0, 2).join("").toUpperCase();
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return (
    <span aria-hidden="true" className={`flex ${size} shrink-0 items-center justify-center rounded-full text-[11px] font-medium ${AVATAR_TONES[hash % AVATAR_TONES.length]}`}>
      {initials}
    </span>
  );
}

/** A patient name with its avatar, for table cells. */
export function PersonCell({ name }: { name: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <Avatar name={name} />
      <span className="truncate font-medium">{name}</span>
    </span>
  );
}
