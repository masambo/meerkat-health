"use client";

import { createContext, CSSProperties, ReactNode, useContext } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { DocumentSettings, mix, readableOn, TemplateId } from "@/convex/lib/brand";
import { useMe } from "@/lib/session";

export type Letterhead = {
  name: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  practiceNumber: string;
  vatNumber: string;
};

export type DocBrand = {
  letterhead: Letterhead;
  logoUrl: string | null;
  bankDetails: string;
  primary: string;
  settings: DocumentSettings;
};

/** The practice's document design, for pages that print. */
export function useDocumentBrand() {
  const { token } = useMe();
  return useQuery(api.branding.documentBrand, token ? { token } : "skip");
}

type TableStyle = "lines" | "filled" | "tint" | "grid" | "plain";
const LOOK: Record<TemplateId, { table: TableStyle; block: boolean }> = {
  classic: { table: "lines", block: false },
  band: { table: "tint", block: true },
  minimal: { table: "plain", block: false },
  centered: { table: "lines", block: false },
  sidebar: { table: "tint", block: false },
  bold: { table: "filled", block: true },
  split: { table: "tint", block: true },
  corporate: { table: "filled", block: true },
  elegant: { table: "lines", block: false },
  compact: { table: "grid", block: false },
};

type Style = { template: TemplateId; accent: string; onAccent: string; tint: string; block: boolean };
const DocStyle = createContext<Style>({ template: "classic", accent: "#123fb8", onAccent: "#ffffff", tint: "#eef2fb", block: false });
export const useDocStyle = () => useContext(DocStyle);

const LOGO_HEIGHT = { small: "max-h-10", medium: "max-h-14", large: "max-h-20" } as const;

function Logo({ brand, className = "" }: { brand: DocBrand; className?: string }) {
  if (!brand.logoUrl || !brand.settings.showLogo) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the practice's own uploaded logo
    <img src={brand.logoUrl} alt={brand.letterhead.name} className={`${LOGO_HEIGHT[brand.settings.logoSize]} w-auto max-w-[220px] object-contain ${className}`} />
  );
}

function Details({ letterhead, className = "" }: { letterhead: Letterhead; className?: string }) {
  const place = [letterhead.address, letterhead.city].filter(Boolean).join(", ");
  const contact = [letterhead.phone, letterhead.email].filter(Boolean).join(" · ");
  return (
    <p className={`text-[12px] leading-[1.6] ${className}`}>
      {place ? (
        <>
          {place}
          <br />
        </>
      ) : null}
      {contact ? (
        <>
          {contact}
          <br />
        </>
      ) : null}
      Practice no. {letterhead.practiceNumber}
      {letterhead.vatNumber ? ` · VAT no. ${letterhead.vatNumber}` : ""}
    </p>
  );
}

export type Meta = [string, ReactNode][];
export type Party = { label: string; name: string; lines?: string[] };

type PaperProps = {
  brand: DocBrand;
  title: string;
  number?: string;
  meta?: Meta;
  party?: Party;
  watermark?: string;
  narrow?: boolean;
  children: ReactNode;
  className?: string;
};

/** A printable document in the practice's chosen template. */
export function DocumentPaper({ brand, title, number, meta = [], party, watermark, narrow, children, className = "" }: PaperProps) {
  const settings = brand.settings;
  const template = settings.template;
  const accent = settings.accent || brand.primary;
  const style: Style = { template, accent, onAccent: readableOn(accent), tint: mix(accent, "#ffffff", 0.9), block: LOOK[template].block };
  const serif = settings.font === "serif" || template === "elegant";
  const vars = {
    "--doc-accent": style.accent,
    "--doc-on-accent": style.onAccent,
    "--doc-tint": style.tint,
    fontFamily: serif ? 'Georgia, "Times New Roman", serif' : undefined,
  } as CSSProperties;
  const lh = brand.letterhead;

  const parties =
    party || meta.length ? (
      <section className={`doc-parties grid gap-6 ${party ? "sm:grid-cols-2" : ""} ${template === "compact" ? "py-4" : "py-7"}`}>
        {party ? (
          <div className="leading-5">
            <p className="doc-label">{party.label}</p>
            <p className="mt-1 text-[14px] font-bold">{party.name}</p>
            {party.lines?.filter(Boolean).map((line) => (
              <p key={line} className="text-muted-foreground">
                {line}
              </p>
            ))}
          </div>
        ) : null}
        {meta.length && template !== "sidebar" ? <MetaList meta={meta} right={Boolean(party)} /> : null}
      </section>
    ) : null;

  const titleBlock = (align: "left" | "right" | "center", size = "text-2xl") => (
    <div className={`shrink-0 ${align === "right" ? "text-right" : align === "center" ? "text-center" : ""}`}>
      <p className={`${size} font-bold leading-tight`} style={{ color: style.accent }}>
        {title}
      </p>
      {number ? <p className="mt-0.5 whitespace-nowrap text-[13px] text-muted-foreground">{number}</p> : null}
    </div>
  );

  let header: ReactNode;
  switch (template) {
    case "band":
      header = (
        <header className="-mx-10 -mt-10 mb-2 flex flex-wrap items-center justify-between gap-6 sm:flex-nowrap px-10 py-8" style={{ background: style.accent, color: style.onAccent }}>
          <div className="flex items-center gap-4">
            {brand.logoUrl && settings.showLogo ? (
              <span className="rounded-md bg-white p-2">
                <Logo brand={brand} />
              </span>
            ) : null}
            <div>
              <p className="text-xl font-bold">{lh.name}</p>
              <Details letterhead={lh} className="opacity-85" />
            </div>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold uppercase tracking-wide">{title}</p>
            {number ? <p className="text-[13px] opacity-85">{number}</p> : null}
          </div>
        </header>
      );
      break;
    case "minimal":
      header = (
        <header className="flex flex-wrap items-start justify-between gap-8 sm:flex-nowrap pb-4">
          <div>
            <Logo brand={brand} className="mb-6" />
            <p className="text-4xl font-light tracking-tight">{title}</p>
            {number ? <p className="mt-1 text-[13px] text-muted-foreground">{number}</p> : null}
          </div>
          <div className="text-right">
            <p className="font-bold">{lh.name}</p>
            <Details letterhead={lh} className="text-muted-foreground" />
          </div>
        </header>
      );
      break;
    case "centered":
      header = (
        <header className="flex flex-col items-center gap-2 border-b border-border pb-6 text-center">
          <Logo brand={brand} />
          <p className="text-xl font-bold">{lh.name}</p>
          <Details letterhead={lh} className="text-muted-foreground" />
          <span className="mt-2 h-1 w-14 rounded-full" style={{ background: style.accent }} />
          <p className="mt-2 text-sm font-bold uppercase tracking-[0.2em]" style={{ color: style.accent }}>
            {title}
          </p>
          {number ? <p className="text-[13px] text-muted-foreground">{number}</p> : null}
        </header>
      );
      break;
    case "bold":
      header = (
        <header className="flex flex-wrap items-start justify-between gap-6 sm:flex-nowrap pb-2">
          <div>
            <p className="text-5xl font-black uppercase leading-none tracking-tight" style={{ color: style.accent }}>
              {title}
            </p>
            {number ? <p className="mt-2 text-[13px] font-bold">{number}</p> : null}
          </div>
          <div className="flex flex-col items-end gap-2 text-right">
            <Logo brand={brand} />
            <p className="font-bold">{lh.name}</p>
            <Details letterhead={lh} className="text-muted-foreground" />
          </div>
        </header>
      );
      break;
    case "split":
      header = (
        <header className="grid overflow-hidden rounded-lg border border-border sm:grid-cols-[14rem_1fr]">
          <div className="flex flex-col justify-end p-5" style={{ background: style.accent, color: style.onAccent }}>
            <p className="text-2xl font-bold">{title}</p>
            {number ? <p className="text-[13px] opacity-85">{number}</p> : null}
          </div>
          <div className="flex items-center justify-between gap-4 p-5">
            <div>
              <p className="text-lg font-bold">{lh.name}</p>
              <Details letterhead={lh} className="text-muted-foreground" />
            </div>
            <Logo brand={brand} />
          </div>
        </header>
      );
      break;
    case "corporate":
      header = (
        <>
          <div className="-mx-10 -mt-10 mb-8 h-2" style={{ background: style.accent }} />
          <header className="flex flex-wrap items-start justify-between gap-6 sm:flex-nowrap border-b-2 pb-6" style={{ borderColor: style.accent }}>
            <div className="flex items-start gap-4">
              <Logo brand={brand} />
              <div>
                <p className="text-lg font-bold">{lh.name}</p>
                <Details letterhead={lh} className="text-muted-foreground" />
              </div>
            </div>
            {titleBlock("right")}
          </header>
        </>
      );
      break;
    case "elegant":
      header = (
        <header className="flex flex-col items-center gap-1 border-y-4 border-double py-5 text-center" style={{ borderColor: style.accent }}>
          <Logo brand={brand} className="mb-2" />
          <p className="text-2xl tracking-wide" style={{ fontVariant: "small-caps" }}>
            {lh.name}
          </p>
          <Details letterhead={lh} className="text-muted-foreground" />
          <p className="mt-3 text-lg italic" style={{ color: style.accent }}>
            {title}
            {number ? <span className="text-muted-foreground not-italic"> · {number}</span> : null}
          </p>
        </header>
      );
      break;
    case "compact":
      header = (
        <header className="flex flex-wrap items-start justify-between gap-4 sm:flex-nowrap border-b border-border pb-3">
          <div className="flex items-center gap-3">
            <Logo brand={brand} />
            <div>
              <p className="font-bold">{lh.name}</p>
              <Details letterhead={lh} className="text-muted-foreground" />
            </div>
          </div>
          <div className="rounded border px-3 py-1.5 text-right" style={{ borderColor: style.accent }}>
            <p className="font-bold uppercase tracking-wide" style={{ color: style.accent }}>
              {title}
            </p>
            {number ? <p className="text-[12px]">{number}</p> : null}
          </div>
        </header>
      );
      break;
    case "sidebar":
      header = null;
      break;
    default:
      header = (
        <header className="flex flex-wrap items-start justify-between gap-6 sm:flex-nowrap border-b border-border pb-6">
          <div className="flex items-start gap-4">
            <Logo brand={brand} />
            <div>
              <p className="text-xl font-bold">{lh.name}</p>
              <Details letterhead={lh} className="text-muted-foreground" />
            </div>
          </div>
          {titleBlock("right")}
        </header>
      );
  }

  const footer = (
    <footer
      className={`doc-footer mt-10 pt-4 text-[11.5px] leading-5 ${template === "corporate" ? "-mx-10 -mb-10 px-10 pb-6" : "border-t border-border text-muted-foreground"} ${
        template === "centered" || template === "elegant" ? "text-center" : ""
      }`}
      style={template === "corporate" ? { background: style.accent, color: style.onAccent } : undefined}
    >
      {settings.footer ? <p className="whitespace-pre-wrap">{settings.footer}</p> : null}
      <p className={settings.footer ? "mt-1 opacity-75" : ""}>
        {lh.name} · Practice no. {lh.practiceNumber}
        {lh.vatNumber ? ` · VAT no. ${lh.vatNumber}` : ""}
      </p>
    </footer>
  );

  const body = (
    <>
      {parties}
      {children}
      {footer}
    </>
  );

  return (
    <DocStyle.Provider value={style}>
      <article
        className={`doc relative mx-auto w-full overflow-hidden rounded-lg border border-border bg-white p-10 text-[13px] text-foreground shadow-sm print:rounded-none print:border-0 print:shadow-none ${
          narrow ? "max-w-[560px]" : "max-w-[820px]"
        } ${template === "compact" ? "doc-compact" : ""} ${className}`}
        data-table={LOOK[template].table}
        style={vars}
      >
        {watermark ? (
          <span className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center text-7xl font-bold text-red-600/10 -rotate-12">
            {watermark}
          </span>
        ) : null}
        {template === "sidebar" ? (
          <div className="-m-10 grid min-h-full sm:grid-cols-[13rem_1fr]">
            <aside className="flex flex-col gap-4 p-7" style={{ background: style.tint }}>
              <Logo brand={brand} />
              <div>
                <p className="font-bold" style={{ color: style.accent }}>
                  {lh.name}
                </p>
                <Details letterhead={lh} className="mt-1 text-muted-foreground [overflow-wrap:anywhere]" />
              </div>
              {meta.length ? <MetaList meta={meta} stacked /> : null}
            </aside>
            <div className="p-9">
              {titleBlock("left", "text-3xl")}
              {body}
            </div>
          </div>
        ) : (
          <>
            {header}
            {body}
          </>
        )}
      </article>
    </DocStyle.Provider>
  );
}

function MetaList({ meta, right, stacked }: { meta: Meta; right?: boolean; stacked?: boolean }) {
  if (stacked)
    return (
      <dl className="grid gap-2 text-[12px]">
        {meta.map(([label, value]) => (
          <div key={label}>
            <dt className="doc-label">{label}</dt>
            <dd className="font-bold">{value}</dd>
          </div>
        ))}
      </dl>
    );
  return (
    <dl className={`grid h-fit grid-cols-[auto_auto] gap-x-6 gap-y-1 ${right ? "sm:justify-end sm:text-right" : "w-fit"}`}>
      {meta.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export type Column = { label: string; align?: "right"; width?: string };

export function DocTable({ columns, rows, empty }: { columns: Column[]; rows: ReactNode[][]; empty?: string }) {
  return (
    <table className="doc-table w-full text-left tabular-nums">
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.label} className={column.align === "right" ? "text-right" : ""} style={column.width ? { width: column.width } : undefined}>
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={columns.length} className="text-center text-muted-foreground">
              {empty ?? "Nothing to show."}
            </td>
          </tr>
        ) : (
          rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, at) => (
                <td key={at} className={columns[at]?.align === "right" ? "text-right" : ""}>
                  {cell}
                </td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}

/** Subtotals and the amount due, in the template's emphasis. */
export function DocTotals({ rows, due }: { rows: [string, ReactNode][]; due: [string, ReactNode] }) {
  const style = useDocStyle();
  return (
    <div className="mt-5 ml-auto grid w-full max-w-xs gap-1 tabular-nums">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4">
          <span className="text-muted-foreground">{label}</span>
          <span>{value}</span>
        </div>
      ))}
      {style.block ? (
        <div className="mt-2 flex items-center justify-between gap-4 rounded-md px-3 py-2.5" style={{ background: style.accent, color: style.onAccent }}>
          <span className="font-bold">{due[0]}</span>
          <span className="text-lg font-bold">{due[1]}</span>
        </div>
      ) : (
        <div className="mt-1 flex items-center justify-between gap-4 border-t-2 pt-2" style={{ borderColor: style.accent }}>
          <span className="font-bold">{due[0]}</span>
          <span className="text-lg font-bold" style={{ color: style.accent }}>
            {due[1]}
          </span>
        </div>
      )}
    </div>
  );
}

export function BankBox({ details, reference }: { details: string; reference?: string }) {
  const style = useDocStyle();
  if (!details.trim()) return null;
  return (
    <section className="mt-8 rounded-md p-4 leading-5" style={{ background: style.tint }}>
      <p className="mb-1 font-bold" style={{ color: style.accent }}>
        Pay by EFT
      </p>
      <p className="whitespace-pre-wrap">{details}</p>
      {reference ? <p className="mt-1 text-muted-foreground">Use {reference} as the reference.</p> : null}
    </section>
  );
}

export function DocNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p className="mt-6 whitespace-pre-wrap text-[12px] leading-5 text-muted-foreground">{children}</p>;
}

export function Signatures({ left, right }: { left: string; right: string }) {
  return (
    <section className="mt-12 grid grid-cols-2 gap-10 text-[12px] text-muted-foreground">
      <div>
        <div className="h-10 border-b border-foreground/50" />
        <p className="mt-1">{left}</p>
      </div>
      <div>
        <div className="h-10 border-b border-foreground/50" />
        <p className="mt-1">{right}</p>
      </div>
    </section>
  );
}
