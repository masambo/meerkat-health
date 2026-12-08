"use client";

import { ChangeEvent, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Check, Link2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { StatCard, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { mapColumns, parseCsv, toCents, toIsoDate } from "@/lib/csv";
import { errorText, formatDay, nad } from "@/lib/format";

/** Reads a bank CSV export. Handles one amount column or separate money in and money out columns. */
function readStatement(text: string) {
  const rows = parseCsv(text).filter((row) => row.some((cell) => cell.trim()));
  const headerAt = rows.findIndex((row) => row.some((cell) => /date/i.test(cell)));
  if (headerAt < 0) throw new Error("No header row with a Date column was found.");
  const columns = mapColumns(rows[headerAt], {
    date: ["Date", "Transaction date", "Posting date", "Value date"],
    description: ["Description", "Details", "Narrative", "Transaction description", "Reference", "Memo"],
    amount: ["Amount", "Amount (N$)", "Value"],
    credit: ["Credit", "Money in", "Deposits", "Credit amount"],
    debit: ["Debit", "Money out", "Withdrawals", "Debit amount"],
  });
  if (columns.date < 0 || (columns.amount < 0 && columns.credit < 0 && columns.debit < 0)) {
    throw new Error("The file needs a Date column and an Amount column (or Debit and Credit).");
  }
  const lines: { date: string; description: string; amount: number }[] = [];
  let skipped = 0;
  for (const row of rows.slice(headerAt + 1)) {
    const date = toIsoDate(row[columns.date] ?? "");
    let amount: number | null = null;
    if (columns.amount >= 0 && (row[columns.amount] ?? "").trim()) amount = toCents(row[columns.amount]);
    else {
      const credit = columns.credit >= 0 && (row[columns.credit] ?? "").trim() ? toCents(row[columns.credit]) : 0;
      const debit = columns.debit >= 0 && (row[columns.debit] ?? "").trim() ? toCents(row[columns.debit]) : 0;
      amount = credit === null || debit === null ? null : Math.abs(credit) - Math.abs(debit);
    }
    if (!date || amount === null || amount === 0) {
      skipped += 1;
      continue;
    }
    lines.push({ date, description: columns.description >= 0 ? (row[columns.description] ?? "") : "", amount });
  }
  return { lines, skipped };
}

export function BankReconciliation({ token }: { token: string }) {
  const data = useQuery(api.ledger.bank, { token });
  const chart = useQuery(api.ledger.chart, { token });
  const importBank = useMutation(api.ledger.importBank);
  const match = useMutation(api.ledger.matchBankLine);
  const post = useMutation(api.ledger.postBankLine);
  const [filter, setFilter] = useState<"open" | "all">("open");
  const [account, setAccount] = useState<Record<string, string>>({});

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const { lines, skipped } = readStatement(await file.text());
      const result = await importBank({ token, batch: file.name, lines });
      toast.success(
        `${result.added} lines imported, ${result.auto} matched automatically${result.duplicates ? `, ${result.duplicates} already imported` : ""}${skipped ? `, ${skipped} rows skipped` : ""}.`,
      );
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  const run = (promise: Promise<unknown>, message: string) =>
    void promise.then(() => toast.success(message)).catch((error) => toast.error(errorText(error)));
  const lines = (data?.lines ?? []).filter((line) => filter === "all" || !line.match);
  const accounts = (chart ?? []).filter((row) => row.active && row.code !== "1010");

  return (
    <div className="grid gap-4">
      <div className="grid min-w-0 gap-3 sm:grid-cols-4">
        <StatCard title="Statement balance" value={nad(data?.statementBalance ?? 0)} hint="Sum of imported lines" />
        <StatCard title="Bank in the books" value={nad(data?.ledgerBalance ?? 0)} />
        <StatCard title="Difference" value={nad((data?.statementBalance ?? 0) - (data?.ledgerBalance ?? 0))} hint={data?.unmatchedLedger.length ? `${data.unmatchedLedger.length} book entries not on a statement yet` : undefined} tone={data && data.statementBalance === data.ledgerBalance ? "good" : "warn"} />
        <StatCard title="Lines to match" value={String(data?.unmatchedLines ?? 0)} tone={data?.unmatchedLines ? "warn" : "good"} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-[13px] text-muted-foreground">
          Import the CSV statement from your bank (FNB, Bank Windhoek, Standard Bank and Nedbank exports all work). Lines are matched to payments, deposits and
          bills in the books. Bank charges, interest and debit orders can be posted straight to an account. Importing the same file twice is safe.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setFilter(filter === "open" ? "all" : "open")}>
            {filter === "open" ? "Show matched too" : "Only unmatched"}
          </Button>
          <Button asChild>
            <label className="cursor-pointer">
              <Upload /> Import statement
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => void onFile(event)} />
            </label>
          </Button>
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border bg-white">
        <table className="w-full text-[13px]">
          <thead className="bg-muted/40 text-xs text-muted-foreground">
            <tr className="text-left">
              <th className="px-4 py-2 font-normal">Date</th>
              <th className="py-2 font-normal">Statement</th>
              <th className="py-2 text-right font-normal">Amount</th>
              <th className="px-4 py-2 font-normal">In the books</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {lines.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                  {data?.lines.length ? "Everything is matched." : "No statement imported yet."}
                </td>
              </tr>
            ) : (
              lines.map((line) => (
                <tr key={line._id} className="align-top">
                  <td className="px-4 py-2 whitespace-nowrap">{formatDay(line.date, "short")}</td>
                  <td className="py-2">{line.description || "—"}</td>
                  <td className={`py-2 text-right tabular-nums ${line.amount < 0 ? "text-red-700" : ""}`}>{nad(line.amount)}</td>
                  <td className="px-4 py-2">
                    {line.match ? (
                      <span className="flex items-center gap-2">
                        <Check className="size-4 text-emerald-600" />
                        <span>{line.matchedTo ?? "Matched"}</span>
                        {line.journalId ? null : (
                          <Button size="icon-sm" variant="ghost" aria-label="Unmatch" onClick={() => run(match({ token, lineId: line._id }), "Unmatched")}>
                            <X />
                          </Button>
                        )}
                      </span>
                    ) : (
                      <div className="grid gap-1.5">
                        {line.suggestions.map((suggestion) => (
                          <Button
                            key={suggestion.key}
                            size="sm"
                            variant="outline"
                            className="h-auto justify-start py-1 text-left"
                            onClick={() => run(match({ token, lineId: line._id, key: suggestion.key }), "Matched")}
                          >
                            <Link2 /> {formatDay(suggestion.date, "short")} · {suggestion.description}
                            {suggestion.reference ? ` · ${suggestion.reference}` : ""}
                          </Button>
                        ))}
                        <div className="flex gap-1.5">
                          <select
                            aria-label="Post to account"
                            className={`${selectClass} h-8 text-xs`}
                            value={account[line._id] ?? ""}
                            onChange={(event) => setAccount((current) => ({ ...current, [line._id]: event.target.value }))}
                          >
                            <option value="">{line.amount < 0 ? "Bank charge, debit order…" : "Interest, deposit…"} post to</option>
                            {accounts.map((row) => (
                              <option key={row.code} value={row.code}>
                                {row.code} {row.name}
                              </option>
                            ))}
                          </select>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={!account[line._id]}
                            onClick={() => run(post({ token, lineId: line._id as Id<"bankLines">, account: account[line._id] }), "Posted to the books")}
                          >
                            Post
                          </Button>
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {data?.unmatchedLedger.length ? (
        <details className="rounded-xl border bg-white px-4 py-3 text-[13px]">
          <summary className="cursor-pointer font-bold">Bank entries in the books not yet on a statement ({data.unmatchedLedger.length})</summary>
          <ul className="mt-2 divide-y">
            {data.unmatchedLedger.map((entry) => (
              <li key={entry.key} className="flex justify-between gap-3 py-1.5">
                <span>
                  {formatDay(entry.date, "short")} · {entry.description}
                  {entry.reference ? ` · ${entry.reference}` : ""}
                </span>
                <span className="tabular-nums">{nad(entry.amount)}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
