"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { PageHeader } from "@/components/bits";
import { formatWhen } from "@/lib/format";
import { useMe } from "@/lib/session";

export default function AuditPage() {
  const { token } = useMe();
  const rows = useQuery(api.reports.audit, token ? { token } : "skip");

  return (
    <div>
      <PageHeader
        eyebrow="Security"
        title="Audit log"
        description="Who changed a patient, a claim, a payment, or a sign-in. The latest 200 events for this practice."
      />
      <div className="overflow-x-auto rounded-xl bg-white border border-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-primary/4 text-xs tracking-wide text-muted-foreground uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">When</th>
              <th className="px-4 py-3 font-medium">Who</th>
              <th className="px-4 py-3 font-medium">Action</th>
              <th className="px-4 py-3 font-medium">Record</th>
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((row) => (
              <tr key={row.id} className="border-t border-primary/10">
                <td className="px-4 py-3 whitespace-nowrap">
                  {formatWhen(row.time)}
                </td>
                <td className="px-4 py-3">{row.userName}</td>
                <td className="px-4 py-3">{row.action}</td>
                <td className="px-4 py-3">{row.record}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
