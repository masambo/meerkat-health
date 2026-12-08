"use client";

import { ReactNode } from "react";
import { Field } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { nad } from "@/lib/format";

export type DateRange = { from: string; to: string };

function fyStart(date: string, yearEndMonth: number) {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const startMonth = (yearEndMonth % 12) + 1;
  return `${month >= startMonth ? year : year - 1}-${String(startMonth).padStart(2, "0")}-01`;
}

/** The financial year that contains a date, for a year ending in the given month. */
export function financialYear(today: string, yearEndMonth = 2): DateRange {
  const from = fyStart(today, yearEndMonth);
  const start = new Date(`${from}T00:00:00Z`);
  const to = new Date(Date.UTC(start.getUTCFullYear() + 1, start.getUTCMonth(), 0)).toISOString().slice(0, 10);
  return { from, to };
}

export function monthToDate(today: string): DateRange {
  return { from: `${today.slice(0, 8)}01`, to: today };
}

export function Range({
  from,
  to,
  onChange,
  presets,
  children,
}: {
  from: string;
  to: string;
  onChange: (range: DateRange) => void;
  presets: [string, DateRange][];
  children?: ReactNode;
}) {
  return (
    <div className="no-print flex flex-wrap items-end gap-3">
      <Field label="From">
        <Input type="date" value={from} onChange={(event) => onChange({ from: event.target.value, to })} className="w-44" />
      </Field>
      <Field label="To">
        <Input type="date" value={to} onChange={(event) => onChange({ from, to: event.target.value })} className="w-44" />
      </Field>
      {presets.map(([name, range]) => (
        <Button key={name} variant="ghost" size="sm" onClick={() => onChange(range)}>
          {name}
        </Button>
      ))}
      <div className="ml-auto flex gap-2">{children}</div>
    </div>
  );
}

export function AsAt({ value, onChange, children }: { value: string; onChange: (value: string) => void; children?: ReactNode }) {
  return (
    <div className="no-print flex flex-wrap items-end gap-3">
      <Field label="As at">
        <Input type="date" value={value} onChange={(event) => onChange(event.target.value)} className="w-44" />
      </Field>
      <div className="ml-auto flex gap-2">{children}</div>
    </div>
  );
}

export function Line({ name, value, strong, minus, indent, code }: { name: string; value: number; strong?: boolean; minus?: boolean; indent?: boolean; code?: string }) {
  return (
    <tr className={strong ? "border-t font-bold" : ""}>
      <td className={`py-1.5 ${indent ? "pl-4" : ""}`}>
        {code ? <span className="mr-2 text-xs text-muted-foreground tabular-nums">{code}</span> : null}
        {name}
      </td>
      <td className={`py-1.5 text-right tabular-nums ${value < 0 && strong ? "text-red-700" : ""}`}>{minus && value ? `(${nad(value)})` : nad(value)}</td>
    </tr>
  );
}

export function Heading({ children, first }: { children: ReactNode; first?: boolean }) {
  return (
    <tr>
      <td colSpan={2} className={`${first ? "pt-2" : "pt-4"} pb-1 text-xs text-muted-foreground`}>
        {children}
      </td>
    </tr>
  );
}

export const TYPE_LABEL = { asset: "Asset", liability: "Liability", equity: "Equity", income: "Income", expense: "Expense" } as const;
export type AccountType = keyof typeof TYPE_LABEL;
