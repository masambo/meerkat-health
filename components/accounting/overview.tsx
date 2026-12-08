"use client";

import { FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { Lock, LockOpen } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Field, StatCard, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText, formatDay, localToday, nad } from "@/lib/format";
import { useMe } from "@/lib/session";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function Overview({ token, admin }: { token: string; admin: boolean }) {
  const today = localToday();
  const tax = useQuery(api.ledger.taxEstimate, { token, today });
  const creditors = useQuery(api.ledger.agedCreditors, { token, today });
  const me = useMe().me?.practice;
  const lock = useMutation(api.ledger.lockPeriod);
  const profile = useMutation(api.ledger.taxProfile);

  function onLock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("lockedUntil") ?? "");
    void lock({ token, lockedUntil: value || undefined })
      .then(() => toast.success(value ? `Books closed up to ${formatDay(value)}` : "All periods reopened"))
      .catch((error) => toast.error(errorText(error)));
  }

  function onProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void profile({
      token,
      taxRate: Math.round(Number(String(data.get("rate") ?? "").replace(",", ".")) * 100),
      yearEndMonth: Number(data.get("yearEnd")),
    })
      .then(() => toast.success("Tax profile saved"))
      .catch((error) => toast.error(errorText(error)));
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {tax ? (
        <>
          <div className="grid min-w-0 gap-3 sm:grid-cols-4">
            <StatCard title="Profit this financial year" value={nad(tax.profitToDate)} hint={`From ${formatDay(tax.yearStart)}`} tone={tax.profitToDate >= 0 ? "good" : "warn"} />
            <StatCard title="Estimated income tax for the year" value={nad(tax.estimate)} hint={`${nad(tax.annualised)} profit for the year at ${tax.rate / 100}%`} />
            <StatCard title="VAT owed to NamRA" value={nad(tax.vatOwed)} hint="Balance of the VAT control account" tone={tax.vatOwed > 0 ? "warn" : "default"} />
            <StatCard title="PAYE and deductions owed" value={nad(tax.paye)} />
          </div>
          <section className="max-w-3xl rounded-xl border bg-white p-5">
            <h2 className="text-sm font-bold">Provisional tax</h2>
            <table className="mt-3 w-full text-[13px]">
              <tbody className="divide-y">
                <tr>
                  <td className="py-1.5">Estimated tax for the year ending {formatDay(tax.yearEnd)}</td>
                  <td className="py-1.5 text-right tabular-nums">{nad(tax.estimate)}</td>
                </tr>
                <tr>
                  <td className="py-1.5">Provisional tax paid this year (account 1400)</td>
                  <td className="py-1.5 text-right tabular-nums">{nad(tax.provisionalPaid)}</td>
                </tr>
                <tr className="font-bold">
                  <td className="py-1.5">Still to pay</td>
                  <td className="py-1.5 text-right tabular-nums">{nad(tax.stillToPay)}</td>
                </tr>
                <tr>
                  <td className="py-1.5 text-muted-foreground">First payment, half of the estimate, due by</td>
                  <td className="py-1.5 text-right">{formatDay(tax.firstDue)}</td>
                </tr>
                <tr>
                  <td className="py-1.5 text-muted-foreground">Second payment due by</td>
                  <td className="py-1.5 text-right">{formatDay(tax.secondDue)}</td>
                </tr>
              </tbody>
            </table>
            <p className="mt-3 text-xs text-muted-foreground">
              A planning figure: profit so far, scaled to a full year, at the rate in your tax profile. Individuals pay on a sliding scale, so ask your accountant
              for your effective rate. Record payments to NamRA as a journal or a bill against account 1400 Provisional tax paid.
            </p>
          </section>
        </>
      ) : (
        <p className="text-sm">Working it out…</p>
      )}

      {creditors && creditors.total ? (
        <section className="max-w-3xl rounded-xl border bg-white p-5">
          <h2 className="text-sm font-bold">Who we owe (aged creditors)</h2>
          <div className="mt-3 overflow-x-auto">
<table className="w-full min-w-[520px] text-[13px]">
            <thead className="text-xs text-muted-foreground">
              <tr className="text-left">
                <th className="py-1.5 font-normal">Supplier</th>
                {["Not due", "1–30 late", "31–60", "61–90", "90+"].map((name) => (
                  <th key={name} className="py-1.5 text-right font-normal">
                    {name}
                  </th>
                ))}
                <th className="py-1.5 text-right font-normal">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {creditors.rows.map((row) => (
                <tr key={row.payee}>
                  <td className="py-1.5">{row.payee}</td>
                  {row.buckets.map((value, index) => (
                    <td key={index} className={`py-1.5 text-right tabular-nums ${index >= 2 && value ? "text-red-700" : ""}`}>
                      {value ? nad(value) : ""}
                    </td>
                  ))}
                  <td className="py-1.5 text-right font-bold tabular-nums">{nad(row.total)}</td>
                </tr>
              ))}
              <tr className="font-bold">
                <td className="py-1.5">Total</td>
                {creditors.totals.map((value, index) => (
                  <td key={index} className="py-1.5 text-right tabular-nums">
                    {value ? nad(value) : ""}
                  </td>
                ))}
                <td className="py-1.5 text-right tabular-nums">{nad(creditors.total)}</td>
              </tr>
            </tbody>
          </table>
</div>
        </section>
      ) : null}

      {admin ? (
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
          <form onSubmit={onLock} className="grid gap-3 rounded-xl border bg-white p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold">
              {tax?.lockedUntil ? <Lock className="size-4" /> : <LockOpen className="size-4" />} Close the books
            </h2>
            <p className="text-xs text-muted-foreground">
              {tax?.lockedUntil
                ? `Closed up to ${formatDay(tax.lockedUntil)}. Nothing dated on or before then can be added, changed or voided.`
                : "All periods are open. Close a month once its VAT return is filed or your accountant has signed off."}
            </p>
            <Field label="Closed up to and including">
              <Input key={tax?.lockedUntil ?? ""} name="lockedUntil" type="date" max={today} defaultValue={tax?.lockedUntil ?? ""} />
            </Field>
            <Button type="submit" size="sm" className="w-fit">
              Save
            </Button>
          </form>
          <form key={`${me?.taxRate}-${me?.yearEndMonth}`} onSubmit={onProfile} className="grid gap-3 rounded-xl border bg-white p-5">
            <h2 className="text-sm font-bold">Tax profile</h2>
            <p className="text-xs text-muted-foreground">Companies pay a flat rate. For a sole practitioner use the effective rate your accountant gives you.</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tax rate (%)">
                <Input name="rate" inputMode="decimal" defaultValue={String((me?.taxRate ?? 3000) / 100)} />
              </Field>
              <Field label="Financial year ends">
                <select name="yearEnd" className={selectClass} defaultValue={String(me?.yearEndMonth ?? 2)}>
                  {MONTHS.map((name, index) => (
                    <option key={name} value={index + 1}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Button type="submit" size="sm" className="w-fit">
              Save
            </Button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
