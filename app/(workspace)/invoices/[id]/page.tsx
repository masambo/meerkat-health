"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { ArrowLeft, Printer } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { LoadingState, StatusPill } from "@/components/bits";
import { InvoiceDocument } from "@/components/documents/bodies";
import { useDocumentBrand } from "@/components/documents/paper";
import { PayTarget, TakePaymentDialog } from "@/components/finance/take-payment";
import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/session";

export default function InvoiceDocumentPage() {
  const params = useParams<{ id: string }>();
  const invoiceId = params.id as Id<"invoices">;
  const { token } = useMe();
  const data = useQuery(api.finance.invoiceDocument, token ? { token, invoiceId } : "skip");
  const [paying, setPaying] = useState<PayTarget | null>(null);
  const brand = useDocumentBrand();

  if (data === undefined) return <LoadingState label="Preparing the invoice…" />;
  if (data === null) return <p className="text-sm">Invoice not found.</p>;

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href="/invoices" className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" />
          Invoices
        </Link>
        <div className="flex items-center gap-2">
          <StatusPill status={data.status} />
          {data.status === "issued" && data.patient ? (
            <Button
              size="sm"
              onClick={() => setPaying({ id: data.id, number: data.number, patient: data.patient!.name, balance: data.balance })}
            >
              Take payment
            </Button>
          ) : null}
          <Button size="sm" variant="outline" onClick={() => window.print()}>
            <Printer />
            Print or save as PDF
          </Button>
        </div>
      </div>

      {brand ? (
        <InvoiceDocument
          brand={brand}
          data={data}
          receiptLink={(id, label) => (
            <Link href={`/receipts/${id}`} className="ml-2 text-primary hover:underline">
              {label}
            </Link>
          )}
        />
      ) : null}
      {token ? <TakePaymentDialog token={token} target={paying} onClose={() => setPaying(null)} /> : null}
    </div>
  );
}
