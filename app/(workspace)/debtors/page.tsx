"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { useState } from "react";
import { Download, FileText } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Empty, LoadingState, PageHeader, StatCard } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { formatDay, localToday, nad } from "@/lib/format";
import { downloadCsv } from "@/lib/csv";
import { useMe } from "@/lib/session";

export default function DebtorsPage() {
  const { token } = useMe();
  const today = localToday();
  const data = useQuery(api.accounts.debtors, token ? { token, today } : "skip");
  const [view, setView] = useState<"patients" | "funds">("patients");

  if (data === undefined) return <LoadingState label="Working out who owes what…" />;

  const overdue = data.patientTotals.slice(1).reduce((sum, item) => sum + item.total, 0);
  const aidOld = data.fundTotals.slice(2).reduce((sum, item) => sum + item.total, 0);

  function exportAgeing() {
    if (!data) return;
    const rows: (string | number)[][] =
      view === "patients"
        ? [
            ["Patient", "Phone", "Invoices", ...data.patientBuckets, "Total"],
            ...data.patients.map((row) => [
              row.patientName,
              row.phone,
              row.invoices,
              ...row.buckets.map((cents) => (cents / 100).toFixed(2)),
              (row.total / 100).toFixed(2),
            ]),
          ]
        : [
            ["Fund", "Claims", ...data.aidBuckets, "Total"],
            ...data.funds.map((row) => [
              row.fund,
              row.claims,
              ...row.buckets.map((cents) => (cents / 100).toFixed(2)),
              (row.total / 100).toFixed(2),
            ]),
          ];
    downloadCsv(`age-analysis-${view}-${today}.csv`, rows);
  }

  const buckets = view === "patients" ? data.patientBuckets : data.aidBuckets;
  const totals = view === "patients" ? data.patientTotals : data.fundTotals;

  return (
    <div>
      <PageHeader
        eyebrow={`Age analysis at ${formatDay(today)}`}
        title="Debtors"
        description="What patients and medical aids still owe the practice, by age."
        action={
          <Button variant="outline" size="sm" onClick={exportAgeing}>
            <Download />
            Export CSV
          </Button>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard title="Patients owe" value={nad(data.patientTotal)} hint={`${data.patients.length} patients`} />
        <StatCard title="Overdue from patients" value={nad(overdue)} tone={overdue ? "warn" : "default"} hint="Past the invoice due date" />
        <StatCard title="Medical aids owe" value={nad(data.fundTotal)} hint={`${data.funds.reduce((sum, row) => sum + row.claims, 0)} open claims`} />
        <StatCard title="Aid claims over 60 days" value={nad(aidOld)} tone={aidOld ? "warn" : "default"} hint="Follow up with the administrator" />
      </div>

      <section className="overflow-hidden rounded-lg border border-border bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="flex gap-1 rounded-md bg-muted p-1" role="tablist" aria-label="Debtor type">
            {(
              [
                ["patients", "Patients"],
                ["funds", "Medical aids"],
              ] as const
            ).map(([value, title]) => (
              <button
                key={value}
                role="tab"
                aria-selected={view === value}
                onClick={() => setView(value)}
                className={`rounded px-3 py-1 text-[13px] ${view === value ? "bg-white font-bold shadow-xs" : "text-muted-foreground"}`}
              >
                {title}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {view === "patients" ? "Aged from each invoice's due date." : "Aged from the date each claim was submitted."}
          </p>
        </div>
        {(view === "patients" ? data.patients.length : data.funds.length) === 0 ? (
          <div className="p-5">
            <Empty
              title="Nothing outstanding"
              detail={view === "patients" ? "No patient has an open invoice balance." : "No submitted claim is waiting for payment."}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead>
                <tr className="border-b border-border">
                  <th className="px-4">{view === "patients" ? "Patient" : "Fund"}</th>
                  {buckets.map((bucket) => (
                    <th key={bucket} className="px-3 text-right">
                      {bucket}
                    </th>
                  ))}
                  <th className="px-3 text-right">Total</th>
                  {view === "patients" ? <th className="px-4" /> : null}
                </tr>
              </thead>
              <tbody>
                {view === "patients"
                  ? data.patients.map((row) => (
                      <tr key={row.patientId} className="border-b border-border">
                        <td className="px-4">
                          <Link href={`/patients/${row.patientId}`} className="font-bold hover:text-primary">
                            {row.patientName}
                          </Link>
                          <span className="block text-xs text-muted-foreground">
                            {row.invoices} invoice{row.invoices === 1 ? "" : "s"} · {row.phone}
                          </span>
                        </td>
                        {row.buckets.map((cents, index) => (
                          <td
                            key={index}
                            className={`px-3 text-right ${cents && index >= 2 ? "text-red-700" : cents ? "" : "text-muted-foreground/50"}`}
                          >
                            {cents ? nad(cents) : "–"}
                          </td>
                        ))}
                        <td className="px-3 text-right font-bold">{nad(row.total)}</td>
                        <td className="px-4 text-right">
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/debtors/${row.patientId}`}>
                              <FileText />
                              Statement
                            </Link>
                          </Button>
                        </td>
                      </tr>
                    ))
                  : data.funds.map((row) => (
                      <tr key={row.fund} className="border-b border-border">
                        <td className="px-4">
                          <span className="font-bold">{row.fund}</span>
                          <span className="block text-xs text-muted-foreground">
                            {row.claims} open claim{row.claims === 1 ? "" : "s"}
                          </span>
                        </td>
                        {row.buckets.map((cents, index) => (
                          <td
                            key={index}
                            className={`px-3 text-right ${cents && index >= 2 ? "text-red-700" : cents ? "" : "text-muted-foreground/50"}`}
                          >
                            {cents ? nad(cents) : "–"}
                          </td>
                        ))}
                        <td className="px-3 text-right font-bold">{nad(row.total)}</td>
                      </tr>
                    ))}
              </tbody>
              <tfoot>
                <tr className="bg-muted/50">
                  <td className="px-4 font-bold">Total</td>
                  {totals.map((item) => (
                    <td key={item.label} className="px-3 text-right font-bold">
                      {nad(item.total)}
                    </td>
                  ))}
                  <td className="px-3 text-right font-bold">
                    {nad(view === "patients" ? data.patientTotal : data.fundTotal)}
                  </td>
                  {view === "patients" ? <td /> : null}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
