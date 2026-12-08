"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { ArrowLeft, Printer } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { LoadingState } from "@/components/bits";
import { DocNote, DocTable, DocTotals, DocumentPaper, useDocumentBrand } from "@/components/documents/paper";
import { Button } from "@/components/ui/button";
import { formatDay, localToday, nad } from "@/lib/format";
import { useMe } from "@/lib/session";

export default function PurchaseOrderPage() {
  const params = useParams<{ id: string }>();
  const { token, me } = useMe();
  const orders = useQuery(api.inventory.orders, token ? { token } : "skip");
  const brand = useDocumentBrand();
  if (orders === undefined || !me) return <LoadingState label="Preparing the order…" />;
  const order = orders.find((row) => row.id === params.id);
  if (!order) return <p className="text-sm">Order not found.</p>;

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href="/stock" className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" />
          Stock
        </Link>
        <div className="flex gap-2">
          {order.supplierEmail ? (
            <Button size="sm" variant="outline" asChild>
              <a href={`mailto:${order.supplierEmail}?subject=${encodeURIComponent(`Purchase order ${order.number}`)}`}>Email supplier</a>
            </Button>
          ) : null}
          <Button size="sm" onClick={() => window.print()}>
            <Printer />
            Print or save as PDF
          </Button>
        </div>
      </div>
      {brand ? (
        <DocumentPaper
          brand={brand}
          title="Purchase order"
          number={order.number}
          party={{ label: "Supplier", name: order.supplier }}
          meta={[
            ["Date", formatDay(order.orderedOn ?? localToday())],
            ...(order.expectedOn ? ([["Deliver by", formatDay(order.expectedOn)]] as [string, string][]) : []),
          ]}
        >
          <DocTable
            columns={[{ label: "Item" }, { label: "Quantity", align: "right" }, { label: "Unit cost", align: "right" }, { label: "Total", align: "right" }]}
            rows={order.lines.map((line) => [line.name, `${line.quantity} ${line.unit}`, nad(line.unitCost), nad(line.unitCost * line.quantity)])}
          />
          <DocTotals rows={[]} due={["Total excl. VAT", nad(order.total)]} />
          <DocNote>{`Please quote ${order.number} on your invoice and delivery note.`}</DocNote>
        </DocumentPaper>
      ) : null}
    </div>
  );
}
