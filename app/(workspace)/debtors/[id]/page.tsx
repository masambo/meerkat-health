"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { ArrowLeft, Printer } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { LoadingState } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { localToday } from "@/lib/format";
import { StatementDocument } from "@/components/documents/bodies";
import { useDocumentBrand } from "@/components/documents/paper";
import { useMe } from "@/lib/session";

export default function StatementPage() {
  const params = useParams<{ id: string }>();
  const patientId = params.id as Id<"patients">;
  const { token } = useMe();
  const today = localToday();
  const data = useQuery(api.accounts.statement, token ? { token, patientId, today } : "skip");
  const brand = useDocumentBrand();

  if (data === undefined) return <LoadingState label="Preparing the statement…" />;

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/debtors"
          className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" />
          Debtors
        </Link>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/patients/${patientId}`}>Open patient</Link>
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            <Printer />
            Print or save as PDF
          </Button>
        </div>
      </div>

      {brand ? <StatementDocument brand={brand} data={{ ...data, date: today }} /> : null}
    </div>
  );
}
