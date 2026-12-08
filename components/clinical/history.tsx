"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "convex/react";
import { Printer } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { PRINTABLE, RECORD_LABEL, RecordType } from "@/convex/lib/records";
import { Button } from "@/components/ui/button";
import { formatWhen } from "@/lib/format";
import { TOOL_ICON } from "./panel";
import { RecordView } from "./view";

/** Every current clinical record for a patient, newest first, with a filter by kind. */
export function ClinicalHistory({ token, patientId }: { token: string; patientId: Id<"patients"> }) {
  const records = useQuery(api.records.forPatient, { token, patientId });
  const [filter, setFilter] = useState<RecordType | "all">("all");

  if (records === undefined) return <p className="text-sm text-muted-foreground">Loading the clinical history…</p>;
  if (records.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        No clinical records yet. Providers add them from the visit screen.
      </p>
    );

  const types = [...new Set(records.map((record) => record.type))];
  const shown = filter === "all" ? records : records.filter((record) => record.type === filter);

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-1.5">
        {(["all", ...types] as const).map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setFilter(type)}
            className={`rounded-full border px-3 py-1 text-xs transition-colors ${
              filter === type ? "border-primary bg-primary text-primary-foreground" : "bg-white hover:bg-muted"
            }`}
          >
            {type === "all" ? `All (${records.length})` : `${RECORD_LABEL[type]} (${records.filter((record) => record.type === type).length})`}
          </button>
        ))}
      </div>
      <ol className="grid gap-2">
        {shown.map((record) => {
          const Icon = TOOL_ICON[record.type];
          return (
            <li key={record.id} className="rounded-lg border bg-white px-4 py-3">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <Icon className="size-4 text-primary" />
                <span className="text-[13px] font-bold">{record.label}</span>
                <span className="text-xs text-muted-foreground">
                  {record.author} · {formatWhen(record.time)}
                  {record.amended ? " · corrected" : ""}
                </span>
                <span className="ml-auto flex gap-1">
                  {record.visitId ? (
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={`/visits/${record.visitId}`}>Open visit</Link>
                    </Button>
                  ) : null}
                  {PRINTABLE.includes(record.type) ? (
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={`/records/${record.id}`}>
                        <Printer /> Print
                      </Link>
                    </Button>
                  ) : null}
                </span>
              </div>
              <RecordView content={record.content} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}
