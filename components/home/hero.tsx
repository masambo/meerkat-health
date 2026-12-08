import { ReactNode } from "react";
import { ArtIcon, ArtName } from "@/components/art-icons";

const FLOATING: { name: ArtName; className: string; tilt: string; delay: string }[] = [
  { name: "hours", className: "right-[13.5rem] top-5 size-[4.5rem]", tilt: "-8deg", delay: "0s" },
  { name: "claim", className: "right-24 top-14 size-24", tilt: "6deg", delay: "1.2s" },
  { name: "payment", className: "right-6 top-4 size-[4.5rem]", tilt: "-4deg", delay: "2.1s" },
];

/** The welcome banner at the top of the overview, in the practice's colour. */
export function HomeHero({
  eyebrow,
  title,
  summary,
  actions,
}: {
  eyebrow: string;
  title: string;
  summary: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="hero-banner relative mb-6 overflow-hidden rounded-2xl px-6 py-7 text-primary-foreground shadow-[0_18px_40px_-24px_color-mix(in_srgb,var(--primary)_80%,transparent)] sm:px-8">
      <div aria-hidden="true" className="pointer-events-none absolute -right-16 -bottom-24 size-72 rounded-full border-[36px] border-white/6" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 hidden w-[22rem] lg:block">
        {FLOATING.map((item) => (
          <span
            key={item.name}
            className={`float-slow absolute flex items-center justify-center rounded-2xl bg-white shadow-[0_16px_30px_-14px_rgb(0_0_0/0.45)] ${item.className}`}
            style={{ ["--tilt" as string]: item.tilt, animationDelay: item.delay }}
          >
            <ArtIcon name={item.name} className="size-[70%]" />
          </span>
        ))}
      </div>
      <div className="relative max-w-2xl lg:pr-[20rem] xl:max-w-none xl:pr-[24rem]">
        <p className="text-[13px] text-primary-foreground/75">{eyebrow}</p>
        <h1 className="mt-1 text-[1.75rem] leading-tight font-bold tracking-[-0.02em] sm:text-[2rem]">{title}</h1>
        <div className="mt-2 max-w-xl text-sm leading-6 text-primary-foreground/85">{summary}</div>
        {actions ? <div className="mt-5 flex flex-wrap gap-2">{actions}</div> : null}
      </div>
    </section>
  );
}
