"use client";

import { useMutation } from "convex/react";
import { ChangeEvent, useMemo, useState } from "react";
import { toast } from "sonner";
import { FileUp } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Field } from "@/components/bits";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { mapColumns, parseCsv, toCents, toIsoDate } from "@/lib/csv";
import { errorText, localToday, nad, parseNad } from "@/lib/format";

const FIELDS = {
  claimReference: ["claim", "claimreference", "claimref", "claimno", "claimnumber", "reference", "ref", "accountreference", "yourreference", "practicereference"],
  memberNumber: ["member", "membernumber", "memberno", "membershipnumber", "medicalaidnumber"],
  serviceDate: ["servicedate", "dateofservice", "treatmentdate", "date"],
  amount: ["amount", "paid", "amountpaid", "paidamount", "payment", "benefitpaid", "schemepaid", "nett", "net"],
  adjustment: ["reason", "adjustment", "message", "remark", "remarks", "comment", "rejectionreason", "narrative"],
};

type Parsed = {
  lines: { claimReference?: string; memberNumber?: string; serviceDate?: string; amount: number; adjustment?: string }[];
  problems: string[];
  hasHeader: boolean;
};

function parse(text: string): Parsed {
  const rows = parseCsv(text);
  if (!rows.length) return { lines: [], problems: [], hasHeader: false };
  const columns = mapColumns(rows[0], FIELDS);
  const hasHeader = columns.amount >= 0;
  // Without a header, accept the simple "reference,amount" layout.
  const map = hasHeader
    ? columns
    : { claimReference: 0, amount: 1, memberNumber: -1, serviceDate: -1, adjustment: 2 };
  const body = hasHeader ? rows.slice(1) : rows;
  const problems: string[] = [];
  const lines: Parsed["lines"] = [];
  body.forEach((row, index) => {
    const lineNo = index + (hasHeader ? 2 : 1);
    const cell = (column: number) => (column >= 0 ? (row[column] ?? "").trim() : "");
    const amount = toCents(cell(map.amount));
    if (amount === null) {
      problems.push(`Line ${lineNo}: "${cell(map.amount)}" is not an amount.`);
      return;
    }
    if (amount < 0) {
      problems.push(`Line ${lineNo}: negative amounts (reversals) must be handled on the claim.`);
      return;
    }
    const rawDate = cell(map.serviceDate);
    const serviceDate = rawDate ? toIsoDate(rawDate) : null;
    if (rawDate && !serviceDate) {
      problems.push(`Line ${lineNo}: "${rawDate}" is not a date.`);
      return;
    }
    const claimReference = cell(map.claimReference);
    const memberNumber = cell(map.memberNumber);
    if (!claimReference && !memberNumber) {
      problems.push(`Line ${lineNo}: needs a claim reference or a member number.`);
      return;
    }
    lines.push({
      claimReference: claimReference || undefined,
      memberNumber: memberNumber || undefined,
      serviceDate: serviceDate ?? undefined,
      amount,
      adjustment: cell(map.adjustment) || undefined,
    });
  });
  return { lines, problems, hasHeader };
}

export function RemittanceImport({
  token,
  open,
  onOpenChange,
}: {
  token: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const importFile = useMutation(api.remittances.importFile);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState("");
  const [reference, setReference] = useState("");
  const [fund, setFund] = useState("");
  const [date, setDate] = useState(localToday());
  const [control, setControl] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(() => parse(text), [text]);
  const total = parsed.lines.reduce((sum, line) => sum + line.amount, 0);
  const controlCents = control.trim() ? parseNad(control) : null;
  const controlMismatch = controlCents !== null && controlCents !== total;

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setText(await file.text());
    if (!reference) setReference(file.name.replace(/\.[^.]+$/, ""));
  }

  function reset() {
    setText("");
    setFileName("");
    setReference("");
    setFund("");
    setControl("");
  }

  async function submit() {
    if (!parsed.lines.length || parsed.problems.length || controlMismatch) return;
    setBusy(true);
    try {
      const result = await importFile({
        token,
        reference,
        fund: fund || undefined,
        date,
        controlTotal: controlCents ?? undefined,
        lines: parsed.lines,
      });
      toast.success(
        `${result.matched} posted automatically${result.exceptions ? `, ${result.exceptions} need a person` : ""}${result.duplicates ? `, ${result.duplicates} already posted` : ""}.`,
      );
      reset();
      onOpenChange(false);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import a remittance</DialogTitle>
          <DialogDescription>
            Upload the administrator&apos;s remittance or payrun as CSV. Lines are matched by claim reference, or by
            member number and service date. Anything uncertain goes to the exceptions list. Nothing is posted twice.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Remittance reference">
              <Input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="NMC-2026-12-05" />
            </Field>
            <Field label="Fund or administrator (optional)">
              <Input value={fund} onChange={(event) => setFund(event.target.value)} placeholder="PSEMAS" />
            </Field>
            <Field label="Payment date">
              <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
            </Field>
            <Field label="Remittance total (optional)" hint="If given, the lines must add up to it.">
              <Input value={control} onChange={(event) => setControl(event.target.value)} placeholder="1 350.00" inputMode="decimal" />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" asChild>
              <label className="cursor-pointer">
                <FileUp />
                Choose CSV file
                <input type="file" accept=".csv,.txt,text/csv" className="sr-only" onChange={onFile} />
              </label>
            </Button>
            <span className="text-xs text-muted-foreground">{fileName || "or paste the lines below"}</span>
          </div>
          <Textarea
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              setFileName("");
            }}
            placeholder={"Claim,Member number,Service date,Paid,Reason\nCLM-1002,PSEMAS445566,2026-12-01,450.00,"}
            className="min-h-28 font-mono text-xs"
          />
          {text.trim() ? (
            <div className="rounded-md border border-border bg-muted/50 px-3 py-2 text-[13px]">
              <p>
                <span className="font-bold">{parsed.lines.length}</span> payment line{parsed.lines.length === 1 ? "" : "s"} ·
                total <span className="font-bold">{nad(total)}</span>
                {parsed.hasHeader ? "" : " · no header row, read as reference, amount, reason"}
              </p>
              {controlMismatch ? (
                <p className="mt-1 text-red-700">
                  The lines add up to {nad(total)}, not {nad(controlCents ?? 0)}. Check the file before importing.
                </p>
              ) : null}
              {parsed.problems.length ? (
                <ul className="mt-1 list-disc pl-4 text-red-700">
                  {parsed.problems.slice(0, 6).map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                  {parsed.problems.length > 6 ? <li>and {parsed.problems.length - 6} more</li> : null}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => void submit()}
            disabled={busy || !reference.trim() || !parsed.lines.length || parsed.problems.length > 0 || controlMismatch}
          >
            {busy ? "Importing…" : `Import ${parsed.lines.length || ""} lines`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
