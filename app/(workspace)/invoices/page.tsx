"use client";

import Link from "next/link";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { HandCoins, Receipt, ShoppingBag, TriangleAlert } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Empty, PageHeader, StatCard, StatusPill, PersonCell } from "@/components/bits";
import { SaleDialog } from "@/components/finance/sale";
import { PayTarget, TakePaymentDialog } from "@/components/finance/take-payment";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText, formatDay, label, localToday, nad } from "@/lib/format";
import { useMe } from "@/lib/session";

const FILTERS = [
  ["open", "Open"],
  ["overdue", "Overdue"],
  ["paid", "Paid"],
  ["all", "All"],
] as const;

export default function InvoicesPage() {
  const { token } = useMe();
  const invoices = useQuery(api.invoices.list, token ? { token } : "skip");
  const remind = useMutation(api.invoices.sendReminder);
  const voidInvoice = useMutation(api.invoices.voidInvoice);
  const [paying, setPaying] = useState<PayTarget | null>(null);
  const [selling, setSelling] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number][0]>("open");
  const [search, setSearch] = useState("");
  const today = localToday();
  const takings = useQuery(api.finance.dayEnd, token ? { token, date: today } : "skip");

  const open = invoices?.filter((invoice) => invoice.status === "issued") ?? [];
  const overdue = open.filter((invoice) => invoice.dueDate < today);
  const shown = (invoices ?? [])
    .filter((invoice) =>
      filter === "open"
        ? invoice.status === "issued"
        : filter === "overdue"
          ? invoice.status === "issued" && invoice.dueDate < today
          : filter === "paid"
            ? invoice.status === "paid"
            : true,
    )
    .filter((invoice) => {
      const needle = search.trim().toLowerCase();
      return !needle || invoice.number.toLowerCase().includes(needle) || invoice.patientName.toLowerCase().includes(needle);
    });

  return (
    <div>
      <PageHeader
        eyebrow="Patient accounts"
        title="Invoices"
        description="Cash visits, medical-aid shortfalls and counter sales. Take payment by cash, card, EFT, mobile money or cheque and print a receipt."
        action={
          <Button onClick={() => setSelling(true)}>
            <ShoppingBag /> New counter sale
          </Button>
        }
      />
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <StatCard title="Open invoices" value={open.length} hint={nad(open.reduce((sum, invoice) => sum + invoice.balance, 0))} Icon={Receipt} />
        <StatCard
          title="Overdue"
          value={overdue.length}
          hint={nad(overdue.reduce((sum, invoice) => sum + invoice.balance, 0))}
          Icon={TriangleAlert}
          tone={overdue.length ? "warn" : "default"}
        />
        <StatCard
          title="Taken today"
          value={takings ? nad(takings.takings) : "…"}
          hint={takings ? `${takings.payments.length} receipts not yet cashed up` : undefined}
          Icon={HandCoins}
        />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {FILTERS.map(([key, text]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full border px-3 py-1 text-xs ${filter === key ? "border-primary bg-primary text-primary-foreground" : "bg-white hover:bg-muted"}`}
          >
            {text}
          </button>
        ))}
        <Input className="ml-auto w-64" placeholder="Search number or patient" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      {invoices === undefined ? (
        <p className="text-sm">Loading invoices…</p>
      ) : shown.length === 0 ? (
        <Empty title="No invoices here" detail="Issue one from a cash visit, the shortfall on a claim, or a counter sale." />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="px-4 py-2.5">Invoice</th>
                <th className="px-4 py-2.5">Patient</th>
                <th className="px-4 py-2.5">Type</th>
                <th className="px-4 py-2.5">Due</th>
                <th className="px-4 py-2.5 text-right">Amount</th>
                <th className="px-4 py-2.5 text-right">Balance</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {shown.map((invoice) => {
                const late = invoice.status === "issued" && invoice.dueDate < today;
                return (
                  <tr key={invoice._id} className="border-b last:border-0">
                    <td className="px-4 py-2.5 font-bold">
                      <Link href={`/invoices/${invoice._id}`} className="hover:underline">
                        {invoice.number}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">
                      <PersonCell name={invoice.patientName} />
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{label(invoice.kind)}</td>
                    <td className={`px-4 py-2.5 ${late ? "font-bold text-red-700" : ""}`}>{formatDay(invoice.dueDate, "short")}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{nad(invoice.amount)}</td>
                    <td className="px-4 py-2.5 text-right font-bold tabular-nums">{invoice.status === "issued" ? nad(invoice.balance) : "—"}</td>
                    <td className="px-4 py-2.5">
                      <StatusPill status={late ? "overdue" : invoice.status} />
                    </td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      {invoice.status === "issued" && token ? (
                        <span className="inline-flex gap-1">
                          <Button
                            size="sm"
                            onClick={() =>
                              setPaying({ id: invoice._id, number: invoice.number, patient: invoice.patientName, balance: invoice.balance })
                            }
                          >
                            Take payment
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              void remind({ token, invoiceId: invoice._id })
                                .then(() => toast.success("Reminder queued for Meerkat Messenger"))
                                .catch((error) => toast.error(errorText(error)))
                            }
                          >
                            SMS
                          </Button>
                          {invoice.paid === 0 ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-muted-foreground"
                              onClick={() => {
                                if (!window.confirm(`Void ${invoice.number}? This cannot be undone.`)) return;
                                void voidInvoice({ token, invoiceId: invoice._id })
                                  .then(() => toast.success("Invoice voided"))
                                  .catch((error) => toast.error(errorText(error)));
                              }}
                            >
                              Void
                            </Button>
                          ) : null}
                        </span>
                      ) : (
                        <Button size="sm" variant="ghost" asChild>
                          <Link href={`/invoices/${invoice._id}`}>Open</Link>
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-4 text-sm text-muted-foreground">
        Queued SMS reminders carry the balance only, never a diagnosis. They wait for Meerkat Messenger and are not sent to a phone network yet.
      </p>
      {token ? (
        <>
          <TakePaymentDialog token={token} target={paying} onClose={() => setPaying(null)} />
          <SaleDialog token={token} open={selling} onClose={() => setSelling(false)} />
        </>
      ) : null}
    </div>
  );
}
