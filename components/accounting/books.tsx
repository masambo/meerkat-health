"use client";

import { FormEvent, useState } from "react";
import { useConvex, useMutation, useQuery } from "convex/react";
import { Download, Plus, Trash2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Field, selectClass } from "@/components/bits";
import { cents } from "@/components/finance/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { downloadCsv } from "@/lib/csv";
import { errorText, formatDay, localToday, nad, parseNad } from "@/lib/format";
import { AccountType, financialYear, monthToDate, Range, TYPE_LABEL } from "./shared";

type ChartRow = { code: string; name: string; type: AccountType; category: boolean; system: boolean; active: boolean; balance: number };

/* ---------------- General ledger ---------------- */

export function GeneralLedger({
  token,
  yearEndMonth,
  code,
  onCode,
}: {
  token: string;
  yearEndMonth: number;
  code: string;
  onCode: (code: string) => void;
}) {
  const today = localToday();
  const convex = useConvex();
  const chart = useQuery(api.ledger.chart, { token });
  const [range, setRange] = useState({ from: financialYear(today, yearEndMonth).from, to: today });
  const data = useQuery(api.ledger.accountLedger, code ? { token, code, ...range } : "skip");

  async function exportAll() {
    try {
      const rows = await convex.query(api.ledger.generalLedger, { token, ...range });
      downloadCsv(`general-ledger-${range.from}-to-${range.to}.csv`, [
        ["Date", "Account code", "Account", "Description", "Reference", "Source", "Debit", "Credit"],
        ...rows.map((row) => [row.date, row.account, row.accountName, row.description, row.reference, row.source, cents(row.debit), cents(row.credit)]),
      ]);
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <div className="grid gap-4">
      <Range
        {...range}
        onChange={setRange}
        presets={[
          ["This month", monthToDate(today)],
          ["Financial year", { from: financialYear(today, yearEndMonth).from, to: today }],
        ]}
      >
        <Button variant="outline" onClick={() => void exportAll()}>
          <Download /> Whole ledger (CSV)
        </Button>
      </Range>
      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        <ul className="max-h-[32rem] overflow-auto rounded-xl border bg-white text-[13px]">
          {(chart ?? [])
            .filter((row) => row.active || row.balance)
            .map((row) => (
              <li key={row.code}>
                <button
                  type="button"
                  onClick={() => onCode(row.code)}
                  className={`flex w-full justify-between gap-2 px-3 py-1.5 text-left hover:bg-muted ${row.code === code ? "bg-primary/10 font-bold" : ""}`}
                >
                  <span className="truncate">
                    <span className="mr-1.5 text-xs text-muted-foreground tabular-nums">{row.code}</span>
                    {row.name}
                  </span>
                  <span className="tabular-nums text-muted-foreground">{row.balance ? nad(row.balance) : ""}</span>
                </button>
              </li>
            ))}
        </ul>
        <div className="rounded-xl border bg-white">
          {!code ? (
            <p className="p-6 text-[13px] text-muted-foreground">Choose an account to see every entry behind its balance.</p>
          ) : data === undefined ? (
            <p className="p-6 text-sm">Loading…</p>
          ) : (
            <>
              <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
                <div>
                  <h2 className="text-sm font-bold">
                    {data.account.code} {data.account.name}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {TYPE_LABEL[data.account.type]} · opening {nad(data.opening)} · closing {nad(data.closing)}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    downloadCsv(`ledger-${data.account.code}-${range.from}-to-${range.to}.csv`, [
                      ["Date", "Description", "Reference", "Debit", "Credit", "Balance"],
                      ["", "Opening balance", "", "", "", cents(data.opening)],
                      ...data.rows.map((row) => [row.date, row.description, row.reference, cents(row.debit), cents(row.credit), cents(row.balance)]),
                    ])
                  }
                >
                  <Download /> CSV
                </Button>
              </header>
              <div className="max-h-[28rem] overflow-auto">
                <table className="w-full text-[13px]">
                  <thead className="sticky top-0 bg-white text-xs text-muted-foreground">
                    <tr className="border-b text-left">
                      <th className="px-4 py-1.5 font-normal">Date</th>
                      <th className="py-1.5 font-normal">Description</th>
                      <th className="py-1.5 text-right font-normal">Debit</th>
                      <th className="py-1.5 text-right font-normal">Credit</th>
                      <th className="px-4 py-1.5 text-right font-normal">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {data.rows.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                          No entries in this period.
                        </td>
                      </tr>
                    ) : (
                      data.rows.map((row, index) => (
                        <tr key={`${row.key}-${row.account}-${index}`}>
                          <td className="px-4 py-1.5 whitespace-nowrap">{formatDay(row.date, "short")}</td>
                          <td className="py-1.5">
                            {row.description}
                            {row.reference ? <span className="text-muted-foreground"> · {row.reference}</span> : null}
                          </td>
                          <td className="py-1.5 text-right tabular-nums">{row.debit ? nad(row.debit) : ""}</td>
                          <td className="py-1.5 text-right tabular-nums">{row.credit ? nad(row.credit) : ""}</td>
                          <td className="px-4 py-1.5 text-right tabular-nums">{nad(row.balance)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Journals ---------------- */

type DraftLine = { account: string; debit: string; credit: string; description: string };
const blank = (): DraftLine => ({ account: "", debit: "", credit: "", description: "" });

export function Journals({ token, admin }: { token: string; admin: boolean }) {
  const rows = useQuery(api.ledger.journals, { token });
  const chart = useQuery(api.ledger.chart, { token });
  const reverse = useMutation(api.ledger.reverseJournal);
  const [open, setOpen] = useState(false);
  const name = new Map((chart ?? []).map((row) => [row.code, row.name]));
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-[13px] text-muted-foreground">
          For entries with no invoice or bill behind them: opening balances, owner&apos;s capital, loan repayments, salaries and PAYE, provisional tax payments
          and your accountant&apos;s year-end adjustments. A posted journal cannot be edited; reverse it and post a new one.
        </p>
        {admin ? (
          <Button onClick={() => setOpen(true)}>
            <Plus /> New journal
          </Button>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-xl border bg-white">
        {rows?.length ? (
          <ul className="divide-y">
            {rows.map((journal) => (
              <li key={journal._id} className={`px-4 py-3 text-[13px] ${journal.reversedBy ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{journal.number}</span>
                  <span className="text-muted-foreground">{formatDay(journal.date)}</span>
                  <span>{journal.memo}</span>
                  {journal.source === "bank" ? <span className="rounded bg-muted px-1.5 text-xs">from the bank statement</span> : null}
                  {journal.reversedBy ? <span className="rounded bg-muted px-1.5 text-xs">reversed</span> : null}
                  {admin && !journal.reversedBy && !journal.reversalOf ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="ml-auto"
                      onClick={() =>
                        void reverse({ token, journalId: journal._id, date: localToday() })
                          .then(() => toast.success("Journal reversed"))
                          .catch((error) => toast.error(errorText(error)))
                      }
                    >
                      <Undo2 /> Reverse
                    </Button>
                  ) : null}
                </div>
                <table className="mt-1.5 w-full max-w-2xl text-xs">
                  <tbody>
                    {journal.lines.map((line, index) => (
                      <tr key={index}>
                        <td className={`py-0.5 ${line.credit ? "pl-6" : ""}`}>
                          {line.account} {name.get(line.account) ?? ""}
                          {line.description ? <span className="text-muted-foreground"> · {line.description}</span> : null}
                        </td>
                        <td className="w-28 py-0.5 text-right tabular-nums">{line.debit ? nad(line.debit) : ""}</td>
                        <td className="w-28 py-0.5 text-right tabular-nums">{line.credit ? nad(line.credit) : ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-8 text-center text-[13px] text-muted-foreground">No journals yet.</p>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-3xl">{open ? <JournalForm token={token} chart={chart ?? []} onClose={() => setOpen(false)} /> : null}</DialogContent>
      </Dialog>
    </div>
  );
}

function JournalForm({ token, chart, onClose }: { token: string; chart: ChartRow[]; onClose: () => void }) {
  const post = useMutation(api.ledger.postJournal);
  const [date, setDate] = useState(localToday());
  const [memo, setMemo] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([blank(), blank()]);
  const [busy, setBusy] = useState(false);
  const amount = (value: string) => (value.trim() ? parseNad(value) : 0);
  const debit = lines.reduce((sum, line) => sum + (amount(line.debit) ?? 0), 0);
  const credit = lines.reduce((sum, line) => sum + (amount(line.credit) ?? 0), 0);
  const update = (index: number, patch: Partial<DraftLine>) => setLines((rows) => rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = lines
      .filter((line) => line.account || line.debit || line.credit)
      .map((line) => ({ account: line.account, debit: amount(line.debit), credit: amount(line.credit), description: line.description.trim() || undefined }));
    if (parsed.some((line) => line.debit === null || line.credit === null)) return toast.error("Enter amounts like 1500.00.");
    setBusy(true);
    try {
      await post({ token, date, memo, lines: parsed.map((line) => ({ ...line, debit: line.debit ?? 0, credit: line.credit ?? 0 })) });
      toast.success("Journal posted");
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>New journal</DialogTitle>
        <DialogDescription>Debits must equal credits. Each line goes to one side only.</DialogDescription>
      </DialogHeader>
      <div className="grid grid-cols-[10rem_1fr] gap-3">
        <Field label="Date">
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
        </Field>
        <Field label="What it is for">
          <Input value={memo} onChange={(event) => setMemo(event.target.value)} required placeholder="Opening balances at 1 March" />
        </Field>
      </div>
      <div className="grid gap-2">
        <div className="grid grid-cols-[1.4fr_1fr_7rem_7rem_2rem] gap-2 text-xs text-muted-foreground">
          <span>Account</span>
          <span>Line note</span>
          <span className="text-right">Debit</span>
          <span className="text-right">Credit</span>
          <span />
        </div>
        {lines.map((line, index) => (
          <div key={index} className="grid grid-cols-[1.4fr_1fr_7rem_7rem_2rem] gap-2">
            <select aria-label="Account" className={selectClass} value={line.account} onChange={(event) => update(index, { account: event.target.value })}>
              <option value="">Choose</option>
              {(["asset", "liability", "equity", "income", "expense"] as const).map((type) => (
                <optgroup key={type} label={TYPE_LABEL[type]}>
                  {chart
                    .filter((row) => row.type === type && row.active)
                    .map((row) => (
                      <option key={row.code} value={row.code}>
                        {row.code} {row.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
            <Input aria-label="Line note" value={line.description} onChange={(event) => update(index, { description: event.target.value })} />
            <Input aria-label="Debit" inputMode="decimal" className="text-right" value={line.debit} onChange={(event) => update(index, { debit: event.target.value, credit: "" })} />
            <Input aria-label="Credit" inputMode="decimal" className="text-right" value={line.credit} onChange={(event) => update(index, { credit: event.target.value, debit: "" })} />
            <Button type="button" size="icon-sm" variant="ghost" aria-label="Remove line" disabled={lines.length <= 2} onClick={() => setLines((rows) => rows.filter((_, at) => at !== index))}>
              <Trash2 />
            </Button>
          </div>
        ))}
        <div className="grid grid-cols-[1.4fr_1fr_7rem_7rem_2rem] gap-2 border-t pt-2 text-[13px] font-bold">
          <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => setLines((rows) => [...rows, blank()])}>
            <Plus /> Line
          </Button>
          <span className={`self-center text-right text-xs ${debit === credit ? "text-emerald-700" : "text-red-700"}`}>
            {debit === credit ? (debit ? "Balanced" : "") : `Out by ${nad(Math.abs(debit - credit))}`}
          </span>
          <span className="self-center text-right tabular-nums">{nad(debit)}</span>
          <span className="self-center text-right tabular-nums">{nad(credit)}</span>
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy || !debit || debit !== credit}>
          Post journal
        </Button>
      </div>
    </form>
  );
}

/* ---------------- Chart of accounts ---------------- */

export function ChartOfAccounts({ token, onOpen }: { token: string; onOpen: (code: string) => void }) {
  const chart = useQuery(api.ledger.chart, { token });
  const save = useMutation(api.ledger.saveAccount);
  const [editing, setEditing] = useState<ChartRow | "new" | null>(null);
  const current = editing && editing !== "new" ? editing : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    try {
      await save({
        token,
        code: current?.code ?? (String(data.get("code") ?? "").trim() || undefined),
        name: String(data.get("name") ?? ""),
        type: (current?.type ?? String(data.get("type"))) as AccountType,
        category: data.get("category") === "on",
        active: data.get("active") === "on",
      });
      toast.success("Account saved");
      setEditing(null);
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-[13px] text-muted-foreground">
          Codes follow the usual small-practice layout, so they map straight into Sage, Pastel or Xero. Accounts marked &quot;offered for money out&quot; appear as
          categories when recording expenses.
        </p>
        <Button onClick={() => setEditing("new")}>
          <Plus /> New account
        </Button>
      </div>
      <div className="overflow-hidden rounded-xl border bg-white">
        <table className="w-full text-[13px]">
          <thead className="bg-muted/40 text-xs text-muted-foreground">
            <tr className="text-left">
              <th className="px-4 py-2 font-normal">Code</th>
              <th className="py-2 font-normal">Account</th>
              <th className="py-2 font-normal">Type</th>
              <th className="py-2 text-right font-normal">Balance today</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {(chart ?? []).map((row) => (
              <tr key={row.code} className={row.active ? "" : "opacity-50"}>
                <td className="px-4 py-1.5 tabular-nums">{row.code}</td>
                <td className="py-1.5">
                  <button type="button" className="text-left hover:text-primary hover:underline" onClick={() => onOpen(row.code)}>
                    {row.name}
                  </button>
                  {row.category ? <span className="ml-2 text-xs text-muted-foreground">offered for money out</span> : null}
                  {row.system ? null : <span className="ml-2 text-xs text-muted-foreground">yours</span>}
                </td>
                <td className="py-1.5 text-muted-foreground">{TYPE_LABEL[row.type]}</td>
                <td className="py-1.5 text-right tabular-nums">{row.balance ? nad(row.balance) : ""}</td>
                <td className="px-4 py-1.5 text-right">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(row)}>
                    Edit
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog open={editing !== null} onOpenChange={(next) => (next ? null : setEditing(null))}>
        <DialogContent>
          <form key={current?.code ?? "new"} onSubmit={submit} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>{current ? `${current.code} ${current.name}` : "New account"}</DialogTitle>
              <DialogDescription>{current ? "The code and type stay the same once used." : "Leave the code blank to take the next free one."}</DialogDescription>
            </DialogHeader>
            <Field label="Name">
              <Input name="name" defaultValue={current?.name} required />
            </Field>
            {current ? null : (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Type">
                  <select name="type" className={selectClass} defaultValue="expense">
                    {(Object.keys(TYPE_LABEL) as AccountType[]).map((type) => (
                      <option key={type} value={type}>
                        {TYPE_LABEL[type]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Code (optional)">
                  <Input name="code" inputMode="numeric" maxLength={4} placeholder="6170" />
                </Field>
              </div>
            )}
            <div className="grid gap-2 text-[13px]">
              <label className="flex items-center gap-2">
                <input type="checkbox" name="category" className="size-4 accent-primary" defaultChecked={current?.category ?? true} />
                Offer it when recording money out
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="active" className="size-4 accent-primary" defaultChecked={current?.active ?? true} />
                In use
              </label>
            </div>
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit">Save account</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

