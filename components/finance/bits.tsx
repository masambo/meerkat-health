"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { selectClass } from "@/components/bits";
import { Input } from "@/components/ui/input";
import { METHOD_LABEL } from "@/lib/format";

export type Method = "cash" | "card" | "eft" | "mobile" | "cheque";
export const METHOD_KEYS = Object.keys(METHOD_LABEL) as Method[];

export function MethodSelect({ value, onChange, id }: { value: Method; onChange: (method: Method) => void; id?: string }) {
  return (
    <select id={id} className={selectClass} value={value} onChange={(event) => onChange(event.target.value as Method)}>
      {METHOD_KEYS.map((method) => (
        <option key={method} value={method}>
          {METHOD_LABEL[method]}
        </option>
      ))}
    </select>
  );
}

/** Method buttons: quicker than a menu at the front desk. */
export function MethodButtons({ value, onChange }: { value: Method; onChange: (method: Method) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Payment method">
      {METHOD_KEYS.map((method) => (
        <button
          key={method}
          type="button"
          role="radio"
          aria-checked={value === method}
          onClick={() => onChange(method)}
          className={`rounded-md border px-3 py-1.5 text-[13px] transition-colors ${
            value === method ? "border-primary bg-primary text-primary-foreground" : "bg-white hover:bg-muted"
          }`}
        >
          {METHOD_LABEL[method]}
        </button>
      ))}
    </div>
  );
}

export function PatientPicker({
  token,
  value,
  onChange,
}: {
  token: string;
  value: { id: Id<"patients">; name: string } | null;
  onChange: (patient: { id: Id<"patients">; name: string } | null) => void;
}) {
  const [search, setSearch] = useState("");
  const results = useQuery(api.patients.list, search.trim().length >= 2 ? { token, search } : "skip");
  if (value)
    return (
      <div className="flex h-9 items-center justify-between rounded-md border bg-muted/40 px-3 text-[13px]">
        <b>{value.name}</b>
        <button type="button" className="text-xs text-primary hover:underline" onClick={() => onChange(null)}>
          Change
        </button>
      </div>
    );
  return (
    <div className="relative">
      <Input placeholder="Search by name, ID or phone" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Patient" />
      {results && search.trim().length >= 2 ? (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-md border bg-popover shadow-lg">
          {results.slice(0, 8).map((patient) => (
            <li key={patient.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-[13px] hover:bg-muted"
                onClick={() => {
                  onChange({ id: patient.id, name: `${patient.firstName} ${patient.lastName}` });
                  setSearch("");
                }}
              >
                {patient.firstName} {patient.lastName}
                <span className="ml-2 text-xs text-muted-foreground">{patient.idNumber}</span>
              </button>
            </li>
          ))}
          {results.length === 0 ? <li className="px-3 py-2 text-[13px] text-muted-foreground">No patient found.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

/** Practice letterhead used on invoices, receipts and supplier orders. */
export const cents = (value: number) => (value / 100).toFixed(2);
