import Link from "next/link";
import { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { ArtIcon, ArtName } from "@/components/art-icons";
import { CountUp } from "@/components/count-up";

/** A large, easy-to-hit link to one area of the app, with a live figure. */
export function HubCard({
  href,
  icon,
  title,
  description,
  stat,
  note,
  tone = "default",
  loading = false,
}: {
  href: string;
  icon: ArtName;
  title: string;
  description: string;
  stat?: string;
  note?: ReactNode;
  tone?: "default" | "warn" | "good";
  /** Show a placeholder where the figure will appear. */
  loading?: boolean;
}) {
  return (
    <Link
      href={href}
      className="group relative flex min-h-[188px] flex-col overflow-hidden rounded-[calc(var(--radius)*1.8)] border border-white/70 bg-(--glass) p-6 shadow-[0_12px_32px_-22px_rgb(40_36_20/0.18)] transition-[transform,box-shadow,background-color] duration-300 ease-out hover:-translate-y-1 hover:bg-white hover:shadow-[0_20px_40px_-22px_rgb(40_36_20/0.32)] active:translate-y-0 active:scale-[0.99]"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -right-16 size-40 rounded-full bg-highlight/40 opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100"
      />
      <div className="relative flex items-start justify-between gap-3">
        <span className="art-tile size-14">
          <ArtIcon name={icon} className="size-12" />
        </span>
        <span className="flex size-10 items-center justify-center rounded-full bg-white text-foreground shadow-[0_4px_12px_-8px_rgb(0_0_0/0.4)] transition-all duration-300 group-hover:bg-ink group-hover:text-ink-foreground">
          <ArrowUpRight className="size-4 transition-transform duration-300 group-hover:translate-x-px group-hover:-translate-y-px" strokeWidth={1.7} />
        </span>
      </div>
      <h3 className="relative mt-4 text-xl font-light">{title}</h3>
      <p className="relative mt-1 text-[13px] leading-5 text-muted-foreground">{description}</p>
      {loading || stat !== undefined || note ? (
        <div className="relative mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-4">
          {stat !== undefined ? (
            <span className="text-[1.75rem] leading-none font-light tracking-[-0.02em] tabular-nums">
              <CountUp text={stat} />
            </span>
          ) : loading ? (
            <span className="shimmer h-7 w-28 rounded-full" aria-hidden="true" />
          ) : null}
          {note ? (
            <span
              className={`rounded-full px-2 py-0.5 text-xs ${
                tone === "warn"
                  ? "bg-highlight text-highlight-foreground"
                  : tone === "good"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-white text-muted-foreground"
              }`}
            >
              {note}
            </span>
          ) : null}
        </div>
      ) : null}
    </Link>
  );
}

export function HubSection({
  title,
  description,
  columns = 4,
  children,
}: {
  title: string;
  description?: string;
  columns?: 3 | 4;
  children: ReactNode;
}) {
  return (
    <section className="mt-9 first:mt-0">
      <div className="mb-4">
        <h2 className="text-2xl font-light">{title}</h2>
        {description ? <p className="text-[13px] text-muted-foreground">{description}</p> : null}
      </div>
      <div className={`stagger grid gap-4 sm:grid-cols-2 ${columns === 3 ? "lg:grid-cols-3" : "xl:grid-cols-4"}`}>
        {children}
      </div>
    </section>
  );
}

type Tile = { value: string; label: string; hint: string; icon: ArtName };

/** Big, picture-led switches for a page with many views, in place of a long tab strip. */
export function TileTabs({
  value,
  onChange,
  groups,
}: {
  value: string;
  onChange: (value: string) => void;
  groups: { title: string; tiles: Tile[] }[];
}) {
  return (
    <div className="no-print grid gap-5 lg:grid-cols-2">
      {groups.map((group) => (
        <div key={group.title}>
          <p className="mb-2 text-xs font-bold text-muted-foreground">{group.title}</p>
          <div className="stagger grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
            {group.tiles.map((tile) => {
              const active = tile.value === value;
              return (
                <button
                  key={tile.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange(tile.value)}
                  title={tile.hint}
                  className={`group flex flex-col items-start gap-2 rounded-[1.25rem] border p-3.5 text-left transition-[transform,box-shadow,border-color,background-color] duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-14px_rgb(40_36_20/0.35)] active:scale-[0.98] ${
                    active
                      ? "border-ink bg-ink text-ink-foreground shadow-[0_12px_24px_-14px_rgb(0_0_0/0.55)]"
                      : "border-white/80 bg-white/70 hover:bg-white"
                  }`}
                >
                  <span className="art-tile size-10 rounded-xl">
                    <ArtIcon name={tile.icon} className="size-8" />
                  </span>
                  <span className="text-[13px] leading-4">{tile.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
