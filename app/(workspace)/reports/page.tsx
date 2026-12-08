"use client";

import { useConvex, useQuery } from "convex/react";
import { useState } from "react";
import {
  BookOpen,
  ChartColumn,
  CircleAlert,
  Download,
  FileText,
  Printer,
  Wallet,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Empty, LoadingState, PageHeader, StatCard } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, errorText, formatDay, label, localToday, nad } from "@/lib/format";
import { downloadCsv } from "@/lib/csv";
import { toast } from "sonner";
import { useMe } from "@/lib/session";

export default function ReportsPage() {
  const { token } = useMe();
  const today = localToday();
  const [from, setFrom] = useState(addDays(today, -90));
  const [to, setTo] = useState(today);
  const validRange = Boolean(from && to && from <= to);
  const report = useQuery(
    api.reports.summary,
    token && validRange ? { token, from, to } : "skip",
  );
  const convex = useConvex();
  async function exportJournal() {
    if (!token || !validRange) return;
    try {
      const rows = await convex.query(api.accounts.journal, { token, from, to });
      downloadCsv(`meerkat-journal-${from}-to-${to}.csv`, [
        ["Date", "Type", "Reference", "Patient", "Account", "Debit (NAD)", "Credit (NAD)"],
        ...rows.map((row) => [
          row.date,
          row.type,
          row.reference,
          row.patient,
          row.account,
          row.debit ? (row.debit / 100).toFixed(2) : "",
          row.credit ? (row.credit / 100).toFixed(2) : "",
        ]),
      ]);
    } catch (error) {
      toast.error(errorText(error));
    }
  }
  const max = Math.max(1, ...(report?.byStatus.map((row) => row.count) ?? [1]));
  const totalValue =
    report?.byStatus.reduce((sum, row) => sum + row.total, 0) ?? 0;
  const rejectionCount =
    report?.rejections.reduce((sum, row) => sum + row.count, 0) ?? 0;
  const colors: Record<string, string> = {
    paid: "#2a9e7e",
    rejected: "#dc8562",
    draft: "#b5c5e7",
    part_paid: "#7699e9",
    written_off: "#a4afc0",
  };

  function exportReport() {
    if (!report) return;
    const rows = [
      ["Meerkat Health practice report", from, to],
      ["Claims by service date", "Count", "Amount (NAD)"],
      ...report.byStatus.map((row) => [
        label(row.status),
        String(row.count),
        (row.total / 100).toFixed(2),
      ]),
      [],
      ["Rejection events by claim service date", "Count"],
      ...report.rejections.map((row) => [row.reason, String(row.count)]),
      [],
      ["Income by payment date", "Amount (NAD)"],
      ...report.income.map((row) => [
        label(row.source),
        (row.amount / 100).toFixed(2),
      ]),
    ];
    const csv = rows
      .map((row) =>
        row
          .map(
            (value) =>
              `"${(/^[=+@\-]/.test(value) ? "'" + value : value).replaceAll('"', '""')}"`,
          )
          .join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `meerkat-report-${from}-to-${to}.csv`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div>
      <PageHeader
        eyebrow="Practice insights"
        title="A clearer picture of your practice"
        description="Understand your claims, collections, and the things that need a closer look."
        action={
          <div className="no-print flex gap-2">
            <Button
              variant="outline"
              size="icon"
              aria-label="Print report"
              onClick={() => window.print()}
              disabled={!report || !validRange}
            >
              <Printer />
            </Button>
            <Button
              variant="outline"
              onClick={() => void exportJournal()}
              disabled={!validRange || !token}
              title="Every charge, payment and write-off in the period, for your accountant"
            >
              <BookOpen />
              Accountant export
            </Button>
            <Button onClick={exportReport} disabled={!report || !validRange}>
              <Download />
              Export report
            </Button>
          </div>
        }
      />
      <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-white p-4">
        <div className="flex flex-wrap gap-1">
          {[
            ["This month", `${today.slice(0, 7)}-01`],
            ["Last 30 days", addDays(today, -30)],
            ["Last 90 days", addDays(today, -90)],
          ].map(([title, start]) => (
            <button
              key={title}
              aria-pressed={from === start && to === today}
              onClick={() => {
                setFrom(start);
                setTo(today);
              }}
              className={`rounded-lg px-3 py-2 text-xs ${from === start && to === today ? "bg-secondary font-bold text-primary" : "text-muted-foreground hover:bg-muted"}`}
            >
              {title}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="report-from">
            Report start date
          </label>
          <Input
            id="report-from"
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className="h-9 w-auto text-xs"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <label className="sr-only" htmlFor="report-to">
            Report end date
          </label>
          <Input
            id="report-to"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
            className="h-9 w-auto text-xs"
          />
        </div>
      </div>
      {!validRange ? (
        <p
          role="alert"
          className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"
        >
          Choose a start and end date. The end date must be on or after the
          start date.
        </p>
      ) : !report ? (
        <LoadingState label="Preparing your practice report…" />
      ) : (
        <>
          <p className="mb-4 text-xs text-muted-foreground">
            {formatDay(from)} – {formatDay(to)}
          </p>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                title: "Claims in period",
                value: String(report.claimCount),
                Icon: FileText,
                color: "bg-secondary text-primary",
              },
              {
                title: "Total claim value",
                value: nad(totalValue),
                Icon: ChartColumn,
                color: "bg-secondary text-primary",
              },
              {
                title: "Payments received",
                value: nad(report.incomeTotal),
                Icon: Wallet,
                color: "bg-emerald-50 text-emerald-600",
              },
              {
                title: "Rejection events",
                value: String(rejectionCount),
                Icon: CircleAlert,
                color: "bg-amber-50 text-amber-600",
              },
            ].map(({ title, value, Icon, color }) => (
              <StatCard
                key={title}
                title={title}
                value={value}
                Icon={Icon}
                tone={color.includes("emerald") ? "good" : color.includes("amber") ? "warn" : "default"}
              />
            ))}
          </div>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
            <section className="rounded-xl border border-border bg-white p-6">
              <h2 className="text-sm font-bold">Where your claims stand</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                Current status of claims with a service date in this period.
              </p>
              {report.byStatus.length === 0 ? (
                <div className="mt-5">
                  <Empty
                    title="No claims in this period"
                    detail="Choose a longer date range to see more of your practice’s activity."
                  />
                </div>
              ) : (
                <ul className="mt-7 space-y-6">
                  {report.byStatus.map((row) => (
                    <li key={row.status}>
                      <div className="mb-2 flex flex-wrap justify-between gap-2 text-xs">
                        <span className="font-medium">{label(row.status)}</span>
                        <span className="text-xs text-muted-foreground">
                          {row.count} {row.count === 1 ? "claim" : "claims"}
                          <span className="mx-2 text-border">|</span>
                          <span className="font-medium text-foreground">
                            {nad(row.total)}
                          </span>
                        </span>
                      </div>
                      <div
                        className="h-2.5 overflow-hidden rounded-full bg-muted"
                        role="img"
                        aria-label={`${label(row.status)}: ${row.count} claims, ${nad(row.total)}`}
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${(row.count / max) * 100}%`,
                            backgroundColor: colors[row.status] ?? "var(--primary)",
                          }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <div className="grid content-start gap-5">
              <section className="rounded-xl border border-border bg-white p-6">
                <h2 className="text-sm font-bold">Payments by source</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Recorded by payment date in this period.
                </p>
                <p className="mt-5 text-3xl font-bold tracking-tight tabular-nums">
                  {nad(report.incomeTotal)}
                </p>
                <div className="mt-5 divide-y divide-border">
                  {report.income.map((row, index) => (
                    <div
                      key={row.source}
                      className="flex items-center gap-3 py-3 text-xs"
                    >
                      <span
                        className={`size-2 rounded-full ${index === 0 ? "bg-primary" : index === 1 ? "bg-chart-3" : "bg-[#2a9e7e]"}`}
                      />
                      <span className="text-muted-foreground">
                        {label(row.source)}
                      </span>
                      <span className="ml-auto font-medium tabular-nums">
                        {nad(row.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
              <section className="rounded-xl border border-border bg-white p-6">
                <h2 className="text-sm font-bold">Why claims were rejected</h2>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Rejection events for claims serviced in this period.
                </p>
                {report.rejections.length === 0 ? (
                  <p className="mt-5 rounded-lg bg-emerald-50 p-4 text-xs text-emerald-800">
                    No rejection events for these claims.
                  </p>
                ) : (
                  <ul className="mt-4 divide-y divide-border">
                    {report.rejections.map((row) => (
                      <li
                        key={row.reason}
                        className="flex items-start justify-between gap-4 py-3 text-xs"
                      >
                        <span className="leading-6 text-muted-foreground">
                          {row.reason}
                        </span>
                        <span className="rounded-md bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800">
                          {row.count}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
          <p className="mt-5 text-xs leading-5 text-muted-foreground">
            Claim values use service dates; collections use payment dates. These
            totals describe different activity and may not match.
          </p>
        </>
      )}
    </div>
  );
}
