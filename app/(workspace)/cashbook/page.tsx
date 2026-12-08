"use client";

import { FormEvent, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { Banknote, CreditCard, Download, Landmark, Wallet } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Field, PageHeader, StatCard } from "@/components/bits";
import { cents } from "@/components/finance/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { downloadCsv } from "@/lib/csv";
import { addDays, errorText, formatDay, localToday, METHOD_LABEL, nad, parseNad } from "@/lib/format";
import { useMe } from "@/lib/session";

export default function CashBookPage() {
  const { token } = useMe();
  return (
    <div>
      <PageHeader
        eyebrow="Money in and out"
        title="Cash book"
        description="Close each day by counting the till, then see every receipt and payment in the cash and bank accounts."
      />
      {token ? (
        <Tabs defaultValue="day">
          <TabsList>
            <TabsTrigger value="day">Day end</TabsTrigger>
            <TabsTrigger value="book">Cash book</TabsTrigger>
          </TabsList>
          <TabsContent value="day" className="mt-4">
            <DayEnd token={token} />
          </TabsContent>
          <TabsContent value="book" className="mt-4">
            <Book token={token} />
          </TabsContent>
        </Tabs>
      ) : null}
    </div>
  );
}

function DayEnd({ token }: { token: string }) {
  const [date, setDate] = useState(localToday());
  const data = useQuery(api.finance.dayEnd, { token, date });
  const closeDay = useMutation(api.finance.closeDay);
  const [counted, setCounted] = useState("");
  const [banked, setBanked] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const countedCents = parseNad(counted || "0");
  const variance = data && countedCents !== null && counted ? countedCents - data.expectedCash : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (countedCents === null) return toast.error("Enter the counted cash, for example 1250.00.");
    const bankedCents = parseNad(banked || "0");
    if (bankedCents === null) return toast.error("Enter the cash banked, or leave it empty.");
    setBusy(true);
    try {
      const result = await closeDay({ token, date, countedCash: countedCents, banked: bankedCents, note: note || undefined });
      toast.success(result.variance === 0 ? "Day closed. The till balances." : `Day closed. Cash ${result.variance > 0 ? "over" : "short"} by ${nad(Math.abs(result.variance))}.`);
      setCounted("");
      setBanked("");
      setNote("");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5">
      <div className="flex items-end gap-3">
        <Field label="Day">
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="w-44" />
        </Field>
      </div>
      {data === undefined ? (
        <p className="text-sm">Loading takings…</p>
      ) : (
        <>
          <div className="grid min-w-0 gap-3 sm:grid-cols-4">
            <StatCard title="Takings not yet cashed up" value={nad(data.takings)} hint={`${data.payments.length} receipts`} Icon={Wallet} />
            <StatCard title="Cash expected in the till" value={nad(data.expectedCash)} hint={data.pettyCash ? `After ${nad(data.pettyCash)} petty cash` : "Cash receipts"} Icon={Banknote} />
            <StatCard title="Card" value={nad(data.expected.card)} hint="Check against the card machine batch" Icon={CreditCard} />
            <StatCard title="EFT, mobile and cheque" value={nad(data.expected.eft + data.expected.mobile + data.expected.cheque)} hint="Check against the bank" Icon={Landmark} />
          </div>
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <div className="rounded-xl border bg-white">
              <h2 className="border-b px-4 py-3 text-sm font-bold">Receipts for {formatDay(date)}</h2>
              {data.payments.length === 0 && data.petty.length === 0 ? (
                <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">Nothing waiting to be cashed up for this day.</p>
              ) : (
                <table className="w-full text-[13px] tabular-nums">
                  <tbody>
                    {data.payments.map((payment) => (
                      <tr key={payment.id} className="border-b last:border-0">
                        <td className="px-4 py-2 font-bold">{payment.receipt || "—"}</td>
                        <td className="px-4 py-2">{payment.patient}</td>
                        <td className="px-4 py-2 text-muted-foreground">
                          {METHOD_LABEL[payment.method]}
                          {payment.reference ? ` · ${payment.reference}` : ""}
                        </td>
                        <td className="px-4 py-2 text-right">{nad(payment.amount)}</td>
                      </tr>
                    ))}
                    {data.petty.map((expense) => (
                      <tr key={expense.id} className="border-b last:border-0 text-red-800">
                        <td className="px-4 py-2">Petty cash</td>
                        <td className="px-4 py-2">{expense.payee}</td>
                        <td className="px-4 py-2">{expense.category}</td>
                        <td className="px-4 py-2 text-right">−{nad(expense.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <form onSubmit={submit} className="grid content-start gap-3 rounded-xl border bg-white p-4">
              <h2 className="text-sm font-bold">Count the till and close the day</h2>
              <Field label="Cash counted (N$)">
                <Input inputMode="decimal" value={counted} onChange={(event) => setCounted(event.target.value)} required />
              </Field>
              {variance !== null ? (
                <p className={`rounded-md px-3 py-2 text-[13px] font-bold ${variance === 0 ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
                  {variance === 0 ? "The till balances." : `Cash ${variance > 0 ? "over" : "short"} by ${nad(Math.abs(variance))}.`}
                </p>
              ) : null}
              <Field label="Cash taken to the bank (N$)" hint="Leave empty if the cash stays in the safe.">
                <Input inputMode="decimal" value={banked} onChange={(event) => setBanked(event.target.value)} />
              </Field>
              <Field label="Note" hint={variance ? "Required when the cash is out." : undefined}>
                <Input value={note} onChange={(event) => setNote(event.target.value)} required={Boolean(variance)} />
              </Field>
              <Button type="submit" disabled={busy}>
                {busy ? "Closing…" : "Close the day"}
              </Button>
            </form>
          </div>
          {data.history.length ? (
            <div className="rounded-xl border bg-white">
              <h2 className="border-b px-4 py-3 text-sm font-bold">Recent cash-ups</h2>
              <table className="w-full text-[13px] tabular-nums">
                <thead>
                  <tr className="border-b text-left">
                    <th className="px-4 py-2">Day</th>
                    <th className="px-4 py-2 text-right">Takings</th>
                    <th className="px-4 py-2 text-right">Cash counted</th>
                    <th className="px-4 py-2 text-right">Over or short</th>
                    <th className="px-4 py-2 text-right">Banked</th>
                    <th className="px-4 py-2">By</th>
                  </tr>
                </thead>
                <tbody>
                  {data.history.map((row) => (
                    <tr key={row.id} className="border-b last:border-0">
                      <td className="px-4 py-2">{formatDay(row.date, "short")}</td>
                      <td className="px-4 py-2 text-right">{nad(row.takings)}</td>
                      <td className="px-4 py-2 text-right">{nad(row.countedCash)}</td>
                      <td className={`px-4 py-2 text-right ${row.variance ? "font-bold text-red-700" : "text-emerald-700"}`} title={row.note}>
                        {row.variance ? nad(row.variance) : "Balanced"}
                      </td>
                      <td className="px-4 py-2 text-right">{row.banked ? nad(row.banked) : "—"}</td>
                      <td className="px-4 py-2 text-muted-foreground">{row.who}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function Book({ token }: { token: string }) {
  const today = localToday();
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [account, setAccount] = useState<"all" | "cash" | "bank">("all");
  const data = useQuery(api.finance.cashBook, { token, from, to });
  const rows = data?.rows.filter((row) => account === "all" || row.account === account) ?? [];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="From">
          <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="w-44" />
        </Field>
        <Field label="To">
          <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="w-44" />
        </Field>
        <div className="flex gap-1.5 pb-0.5">
          {(["all", "cash", "bank"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setAccount(key)}
              className={`rounded-full border px-3 py-1 text-xs ${account === key ? "border-primary bg-primary text-primary-foreground" : "bg-white hover:bg-muted"}`}
            >
              {key === "all" ? "Both accounts" : key === "cash" ? "Cash on hand" : "Bank"}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" onClick={() => setFrom(addDays(today, -30))}>
          Last 30 days
        </Button>
        <Button
          variant="outline"
          className="ml-auto"
          disabled={!data}
          onClick={() =>
            downloadCsv(`cash-book-${from}-to-${to}.csv`, [
              ["Date", "Account", "Description", "Reference", "Method", "In", "Out", "Balance"],
              ...rows.map((row) => [row.date, row.account, row.description, row.reference, row.method, cents(row.amountIn), cents(row.amountOut), cents(row.balance)]),
            ])
          }
        >
          <Download /> Export CSV
        </Button>
      </div>
      {data === undefined ? (
        <p className="text-sm">Loading the cash book…</p>
      ) : (
        <>
          <div className="grid min-w-0 gap-3 sm:grid-cols-4">
            <StatCard title="Cash on hand" value={nad(data.closing.cash)} hint={`Opened at ${nad(data.opening.cash)}`} Icon={Banknote} />
            <StatCard title="Bank" value={nad(data.closing.bank)} hint={`Opened at ${nad(data.opening.bank)}`} Icon={Landmark} />
            <StatCard title="Money in" value={nad(data.totalIn)} tone="good" />
            <StatCard title="Money out" value={nad(data.totalOut)} />
          </div>
          <div className="overflow-x-auto rounded-xl border bg-white">
            <table className="w-full text-left text-[13px] tabular-nums">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Account</th>
                  <th className="px-4 py-2.5">Description</th>
                  <th className="px-4 py-2.5">Reference</th>
                  <th className="px-4 py-2.5 text-right">In</th>
                  <th className="px-4 py-2.5 text-right">Out</th>
                  <th className="px-4 py-2.5 text-right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                      No money moved in this period.
                    </td>
                  </tr>
                ) : (
                  rows.map((row, index) => (
                    <tr key={index} className="border-b last:border-0">
                      <td className="px-4 py-2 whitespace-nowrap">{formatDay(row.date, "short")}</td>
                      <td className="px-4 py-2 text-muted-foreground">{row.account === "cash" ? "Cash" : "Bank"}</td>
                      <td className="px-4 py-2">
                        {row.description}
                        <span className="ml-1 text-xs text-muted-foreground">· {METHOD_LABEL[row.method] ?? row.method}</span>
                      </td>
                      <td className="px-4 py-2 text-muted-foreground">{row.reference}</td>
                      <td className="px-4 py-2 text-right text-emerald-700">{row.amountIn ? nad(row.amountIn) : ""}</td>
                      <td className="px-4 py-2 text-right text-red-700">{row.amountOut ? nad(row.amountOut) : ""}</td>
                      <td className="px-4 py-2 text-right font-bold">{nad(row.balance)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {account === "all" ? <p className="text-xs text-muted-foreground">With both accounts shown, the balance column runs per account.</p> : null}
        </>
      )}
    </div>
  );
}
