"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "convex/react";
import { Download, Printer } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { PageHeader } from "@/components/bits";
import { cents } from "@/components/finance/bits";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { TileTabs } from "@/components/hub";
import { Overview } from "@/components/accounting/overview";
import { BalanceSheet, IncomeStatement, TrialBalance } from "@/components/accounting/statements";
import { ChartOfAccounts, GeneralLedger, Journals } from "@/components/accounting/books";
import { FixedAssets } from "@/components/accounting/assets";
import { BankReconciliation } from "@/components/accounting/bank";
import { Line, Range } from "@/components/accounting/shared";
import { downloadCsv } from "@/lib/csv";
import { formatDay, localToday, nad } from "@/lib/format";
import { useMe } from "@/lib/session";

/** Namibian VAT returns run over two-month periods. */
function vatPeriod(today: string) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const start = month % 2 === 0 ? month - 1 : month;
  const end = start + 1;
  const last = new Date(year, end, 0).getDate();
  const pad = (value: number) => String(value).padStart(2, "0");
  return { from: `${year}-${pad(start)}-01`, to: `${year}-${pad(end)}-${pad(last)}` };
}

export default function AccountsPage() {
  const { token, me } = useMe();
  const [tab, setTab] = useState("overview");
  const [code, setCode] = useState("");
  const admin = me?.user.role === "practice_admin";
  const yearEndMonth = me?.practice?.yearEndMonth ?? 2;
  const open = (account: string) => {
    setCode(account);
    setTab("ledger");
  };
  return (
    <div>
      <PageHeader
        eyebrow="Accounting and tax"
        title="Accounts"
        description="Double-entry books kept for you from the invoices, payments, bills, stock and cash-ups the practice already records. Statements, VAT, provisional tax and a bank reconciliation, ready for your accountant."
      />
      {token ? (
        <Tabs value={tab} onValueChange={setTab}>
          <TileTabs
            value={tab}
            onChange={setTab}
            groups={[
              {
                title: "Tax and statements",
                tiles: [
                  { value: "overview", label: "Tax and overview", hint: "Income tax, provisional tax and the year so far", icon: "tax" },
                  { value: "pl", label: "Income statement", hint: "Income and expenses for a period", icon: "reports" },
                  { value: "bs", label: "Balance sheet", hint: "What the practice owns and owes", icon: "accounts" },
                  { value: "tb", label: "Trial balance", hint: "Every account's balance, checked to zero", icon: "audit" },
                  { value: "vat", label: "VAT", hint: "VAT on sales and purchases for the return", icon: "expense" },
                ],
              },
              {
                title: "Books",
                tiles: [
                  { value: "ledger", label: "General ledger", hint: "Every entry in one account", icon: "cashbook" },
                  { value: "journals", label: "Journals", hint: "Manual entries and corrections", icon: "documents" },
                  { value: "bank", label: "Bank", hint: "Match the bank statement to the books", icon: "payment" },
                  { value: "assets", label: "Fixed assets", hint: "Equipment and depreciation", icon: "practice" },
                  { value: "chart", label: "Chart of accounts", hint: "The accounts the books use", icon: "customise" },
                ],
              },
            ]}
          />
          <TabsContent value="overview" className="mt-6">
            <Overview token={token} admin={admin} />
          </TabsContent>
          <TabsContent value="pl" className="mt-6">
            <IncomeStatement token={token} yearEndMonth={yearEndMonth} onOpen={open} />
          </TabsContent>
          <TabsContent value="bs" className="mt-6">
            <BalanceSheet token={token} onOpen={open} />
          </TabsContent>
          <TabsContent value="tb" className="mt-6">
            <TrialBalance token={token} onOpen={open} />
          </TabsContent>
          <TabsContent value="vat" className="mt-6">
            <Vat token={token} />
          </TabsContent>
          <TabsContent value="ledger" className="mt-6">
            <GeneralLedger token={token} yearEndMonth={yearEndMonth} code={code} onCode={setCode} />
          </TabsContent>
          <TabsContent value="journals" className="mt-6">
            <Journals token={token} admin={admin} />
          </TabsContent>
          <TabsContent value="bank" className="mt-6">
            <BankReconciliation token={token} />
          </TabsContent>
          <TabsContent value="assets" className="mt-6">
            <FixedAssets token={token} admin={admin} />
          </TabsContent>
          <TabsContent value="chart" className="mt-6">
            <ChartOfAccounts token={token} onOpen={open} />
          </TabsContent>
        </Tabs>
      ) : null}
    </div>
  );
}

function Vat({ token }: { token: string }) {
  const today = localToday();
  const { me } = useMe();
  const [range, setRange] = useState(vatPeriod(today));
  const data = useQuery(api.finance.vatReport, { token, ...range });
  const previous = vatPeriod(`${range.from.slice(0, 4)}-${String(Math.max(Number(range.from.slice(5, 7)) - 1, 1)).padStart(2, "0")}-01`);

  return (
    <div className="grid gap-4">
      <Range
        {...range}
        onChange={setRange}
        presets={[
          ["This VAT period", vatPeriod(today)],
          ["Previous period", Number(range.from.slice(5, 7)) > 2 ? previous : vatPeriod(`${Number(range.from.slice(0, 4)) - 1}-12-01`)],
        ]}
      >
        <Button
          variant="outline"
          disabled={!data}
          onClick={() =>
            data &&
            downloadCsv(`vat-${range.from}-to-${range.to}.csv`, [
              ["Type", "Date", "Reference", "Party", "Total incl. VAT", "VAT"],
              ...data.output.map((row) => ["Output (sales)", row.date, row.reference, row.party, cents(row.gross), cents(row.vat)]),
              ...data.input.map((row) => ["Input (purchases)", row.date, row.reference, row.party, cents(row.gross), cents(row.vat)]),
            ])
          }
        >
          <Download /> VAT detail
        </Button>
        <Button variant="outline" onClick={() => window.print()}>
          <Printer /> Print
        </Button>
      </Range>
      {data === undefined ? (
        <p className="text-sm">Working it out…</p>
      ) : (
        <>
          {!data.registered ? (
            <p className="no-print rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
              The practice is not marked as VAT registered, so sales carry no VAT.{" "}
              {me?.user.role === "practice_admin" ? (
                <Link href="/settings/tax" className="font-bold underline">
                  Set VAT details under Practice → Tax and banking.
                </Link>
              ) : (
                "A practice admin can set VAT details under Practice."
              )}
            </p>
          ) : null}
          <article className="max-w-2xl rounded-xl border bg-white p-6 print:border-0 print:p-0">
            <h2 className="text-base font-bold">VAT summary</h2>
            <p className="mb-4 text-[13px] text-muted-foreground">
              {formatDay(range.from)} to {formatDay(range.to)}
              {data.vatNumber ? ` · VAT number ${data.vatNumber}` : ""} · standard rate {(data.rate / 100).toFixed(0)}%
            </p>
            <table className="w-full text-[13px]">
              <tbody>
                <Line name="Standard-rated sales, incl. VAT" value={data.sales.standardRated} />
                <Line name="Sales with no VAT charged" value={data.sales.other} />
                <Line name="Output VAT on sales" value={data.sales.vat} strong />
                <tr>
                  <td className="pt-4" />
                </tr>
                <Line name="Purchases and expenses, incl. VAT" value={data.purchases.gross} />
                <Line name="Input VAT you can claim" value={data.purchases.vat} strong />
                <tr className="border-t-2 border-foreground text-base font-bold">
                  <td className="py-2">{data.payable >= 0 ? "VAT payable to NamRA" : "VAT refund due from NamRA"}</td>
                  <td className="py-2 text-right tabular-nums">{nad(Math.abs(data.payable))}</td>
                </tr>
              </tbody>
            </table>
            <p className="mt-4 text-xs text-muted-foreground">
              Figures come from the invoices and bills recorded in Meerkat. Which medical services are exempt or standard-rated is set per item. Confirm the treatment with your
              accountant before filing the return on the NamRA portal. Input VAT needs a valid tax invoice from the supplier.
            </p>
          </article>
        </>
      )}
    </div>
  );
}
