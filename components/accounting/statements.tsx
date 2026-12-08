"use client";

import { useState } from "react";
import { useQuery } from "convex/react";
import { Download, Printer } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { StatCard } from "@/components/bits";
import { cents } from "@/components/finance/bits";
import { Button } from "@/components/ui/button";
import { downloadCsv } from "@/lib/csv";
import { formatDay, localToday, nad } from "@/lib/format";
import { AsAt, financialYear, Heading, Line, monthToDate, Range } from "./shared";

export function IncomeStatement({ token, yearEndMonth, onOpen }: { token: string; yearEndMonth: number; onOpen: (code: string) => void }) {
  const today = localToday();
  const [range, setRange] = useState(monthToDate(today));
  const data = useQuery(api.ledger.incomeStatement, { token, ...range });
  const rows = (list: { code: string; name: string; amount: number }[]) =>
    list.map((row) => (
      <tr key={row.code} className="cursor-pointer hover:bg-muted/50" onClick={() => onOpen(row.code)}>
        <td className="py-1.5 pl-4">
          <span className="mr-2 text-xs text-muted-foreground tabular-nums">{row.code}</span>
          {row.name}
        </td>
        <td className="py-1.5 text-right tabular-nums">{nad(row.amount)}</td>
      </tr>
    ));
  return (
    <div className="grid gap-4">
      <Range
        {...range}
        onChange={setRange}
        presets={[
          ["This month", monthToDate(today)],
          ["Financial year to date", { from: financialYear(today, yearEndMonth).from, to: today }],
        ]}
      >
        <Button
          variant="outline"
          disabled={!data}
          onClick={() =>
            data &&
            downloadCsv(`profit-and-loss-${range.from}-to-${range.to}.csv`, [
              ["Section", "Code", "Account", "Amount"],
              ...data.income.map((row) => ["Income", row.code, row.name, cents(row.amount)]),
              ...data.cost.map((row) => ["Cost of sales", row.code, row.name, cents(row.amount)]),
              ...data.overheads.map((row) => ["Expenses", row.code, row.name, cents(row.amount)]),
              ["Net profit", "", "", cents(data.netProfit)],
            ])
          }
        >
          <Download /> CSV
        </Button>
        <Button variant="outline" onClick={() => window.print()}>
          <Printer /> Print
        </Button>
      </Range>
      {data === undefined ? (
        <p className="text-sm">Working it out…</p>
      ) : (
        <>
          <div className="no-print grid gap-3 sm:grid-cols-4">
            <StatCard title="Income" value={nad(data.totalIncome)} />
            <StatCard title="Gross profit" value={nad(data.grossProfit)} hint={data.totalIncome ? `${Math.round((data.grossProfit / data.totalIncome) * 100)}% margin` : undefined} />
            <StatCard title="Expenses" value={nad(data.totalOverheads)} />
            <StatCard title="Net profit" value={nad(data.netProfit)} tone={data.netProfit >= 0 ? "good" : "warn"} />
          </div>
          <article className="max-w-2xl rounded-xl border bg-white p-6 print:border-0 print:p-0">
            <h2 className="text-base font-bold">Income statement</h2>
            <p className="mb-4 text-[13px] text-muted-foreground">
              {formatDay(range.from)} to {formatDay(range.to)} · accrual basis, excluding VAT · click a line to see its entries
            </p>
            <table className="w-full text-[13px]">
              <tbody>
                <Heading first>Income</Heading>
                {rows(data.income)}
                <Line name="Total income" value={data.totalIncome} strong />
                <Heading>Cost of sales</Heading>
                {rows(data.cost)}
                <Line name="Gross profit" value={data.grossProfit} strong />
                <Heading>Expenses</Heading>
                {data.overheads.length ? rows(data.overheads) : <Line name="None recorded" value={0} indent />}
                <Line name="Total expenses" value={data.totalOverheads} strong />
                <tr className="border-t-2 border-foreground text-base font-bold">
                  <td className="py-2">Net profit before tax</td>
                  <td className={`py-2 text-right tabular-nums ${data.netProfit < 0 ? "text-red-700" : ""}`}>{nad(data.netProfit)}</td>
                </tr>
              </tbody>
            </table>
          </article>
        </>
      )}
    </div>
  );
}

export function BalanceSheet({ token, onOpen }: { token: string; onOpen: (code: string) => void }) {
  const [asAt, setAsAt] = useState(localToday());
  const data = useQuery(api.ledger.balanceSheet, { token, asAt });
  const rows = (list: { code: string; name: string; amount: number }[]) =>
    list.map((row) => (
      <tr key={row.code || row.name} className={row.code ? "cursor-pointer hover:bg-muted/50" : ""} onClick={() => row.code && onOpen(row.code)}>
        <td className="py-1.5 pl-4">
          {row.code ? <span className="mr-2 text-xs text-muted-foreground tabular-nums">{row.code}</span> : null}
          {row.name}
        </td>
        <td className="py-1.5 text-right tabular-nums">{nad(row.amount)}</td>
      </tr>
    ));
  return (
    <div className="grid gap-4">
      <AsAt value={asAt} onChange={setAsAt}>
        <Button variant="outline" onClick={() => window.print()}>
          <Printer /> Print
        </Button>
      </AsAt>
      {data === undefined ? (
        <p className="text-sm">Working it out…</p>
      ) : (
        <article className="max-w-2xl rounded-xl border bg-white p-6 print:border-0 print:p-0">
          <h2 className="text-base font-bold">Balance sheet</h2>
          <p className="mb-4 text-[13px] text-muted-foreground">
            As at {formatDay(asAt)} · financial year from {formatDay(data.yearStart)}
          </p>
          <table className="w-full text-[13px]">
            <tbody>
              <Heading first>Assets</Heading>
              {rows(data.assets)}
              <Line name="Total assets" value={data.totalAssets} strong />
              <Heading>Liabilities</Heading>
              {data.liabilities.length ? rows(data.liabilities) : <Line name="None" value={0} indent />}
              <Line name="Total liabilities" value={data.totalLiabilities} strong />
              <Heading>Owner&apos;s equity</Heading>
              {rows(data.equity)}
              <Line name="Total equity" value={data.totalEquity} strong />
              <tr className="border-t-2 border-foreground text-base font-bold">
                <td className="py-2">Liabilities and equity</td>
                <td className="py-2 text-right tabular-nums">{nad(data.totalLiabilities + data.totalEquity)}</td>
              </tr>
            </tbody>
          </table>
          <p className={`mt-4 text-xs ${data.balanced ? "text-muted-foreground" : "font-bold text-red-700"}`}>
            {data.balanced ? "Assets equal liabilities plus equity." : "The balance sheet does not balance. Contact support."}
          </p>
        </article>
      )}
    </div>
  );
}

export function TrialBalance({ token, onOpen }: { token: string; onOpen: (code: string) => void }) {
  const [asAt, setAsAt] = useState(localToday());
  const data = useQuery(api.ledger.trialBalance, { token, asAt });
  return (
    <div className="grid gap-4">
      <AsAt value={asAt} onChange={setAsAt}>
        <Button
          variant="outline"
          disabled={!data}
          onClick={() =>
            data &&
            downloadCsv(`trial-balance-${asAt}.csv`, [
              ["Code", "Account", "Type", "Debit", "Credit"],
              ...data.rows.map((row) => [row.code, row.name, row.type, cents(row.debit), cents(row.credit)]),
              ["", "Total", "", cents(data.debit), cents(data.credit)],
            ])
          }
        >
          <Download /> CSV for the accountant
        </Button>
        <Button variant="outline" onClick={() => window.print()}>
          <Printer /> Print
        </Button>
      </AsAt>
      {data === undefined ? (
        <p className="text-sm">Working it out…</p>
      ) : (
        <article className="max-w-3xl rounded-xl border bg-white p-6 print:border-0 print:p-0">
          <h2 className="text-base font-bold">Trial balance</h2>
          <p className="mb-4 text-[13px] text-muted-foreground">
            As at {formatDay(asAt)} · income and expenses from {formatDay(data.yearStart)}; earlier years are in retained earnings
          </p>
          <table className="w-full text-[13px]">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b text-left">
                <th className="py-1.5 font-normal">Account</th>
                <th className="py-1.5 text-right font-normal">Debit</th>
                <th className="py-1.5 text-right font-normal">Credit</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.code} className="cursor-pointer hover:bg-muted/50" onClick={() => onOpen(row.code)}>
                  <td className="py-1.5">
                    <span className="mr-2 text-xs text-muted-foreground tabular-nums">{row.code}</span>
                    {row.name}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">{row.debit ? nad(row.debit) : ""}</td>
                  <td className="py-1.5 text-right tabular-nums">{row.credit ? nad(row.credit) : ""}</td>
                </tr>
              ))}
              <tr className="border-t-2 border-foreground font-bold">
                <td className="py-2">Total</td>
                <td className="py-2 text-right tabular-nums">{nad(data.debit)}</td>
                <td className="py-2 text-right tabular-nums">{nad(data.credit)}</td>
              </tr>
            </tbody>
          </table>
          {data.debit !== data.credit ? <p className="mt-3 text-xs font-bold text-red-700">Debits and credits do not agree. Contact support.</p> : null}
        </article>
      )}
    </div>
  );
}
