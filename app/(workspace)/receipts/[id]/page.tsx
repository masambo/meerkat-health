"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { ArrowLeft, Printer } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { LoadingState } from "@/components/bits";
import { ReceiptDocument } from "@/components/documents/bodies";
import { useDocumentBrand } from "@/components/documents/paper";
import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/session";

export default function ReceiptPage() {
  const params = useParams<{ id: string }>();
  const paymentId = params.id as Id<"payments">;
  const { token } = useMe();
  const data = useQuery(api.finance.receipt, token ? { token, paymentId } : "skip");
  const brand = useDocumentBrand();

  if (data === undefined) return <LoadingState label="Preparing the receipt…" />;
  if (data === null) return <p className="text-sm">Receipt not found.</p>;

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href="/invoices" className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" />
          Invoices
        </Link>
        <div className="flex gap-2">
          {data.invoice ? (
            <Button size="sm" variant="outline" asChild>
              <Link href={`/invoices/${data.invoice.id}`}>Open {data.invoice.number}</Link>
            </Button>
          ) : null}
          <Button size="sm" onClick={() => window.print()}>
            <Printer />
            Print receipt
          </Button>
        </div>
      </div>
      {brand ? <ReceiptDocument brand={brand} data={data} /> : null}
    </div>
  );
}
