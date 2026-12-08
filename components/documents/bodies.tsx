"use client";

import { ReactNode } from "react";
import { formatDay, METHOD_LABEL, nad } from "@/lib/format";
import { BankBox, DocBrand, DocNote, DocTable, DocTotals, DocumentPaper, Signatures, useDocStyle } from "./paper";

const method = (value: string) => METHOD_LABEL[value as keyof typeof METHOD_LABEL] ?? value;

export type InvoiceData = {
  number: string;
  status: string;
  issued: string;
  dueDate: string;
  amount: number;
  vat: number;
  paid: number;
  balance: number;
  lines: { code?: string; description: string; quantity: number; unitPrice: number; vat: number; total: number }[];
  payments: { id: string; date: string; amount: number; method: string; receipt: string }[];
  patient: { name: string; address: string; phone: string } | null;
};

export function InvoiceDocument({ brand, data, receiptLink }: { brand: DocBrand; data: InvoiceData; receiptLink?: (id: string, label: string) => ReactNode }) {
  const taxed = data.vat > 0;
  const due = Math.max(data.balance, 0);
  return (
    <DocumentPaper
      brand={brand}
      title={taxed ? "Tax invoice" : "Invoice"}
      number={data.number}
      watermark={data.status === "void" ? "VOID" : undefined}
      party={{ label: "Billed to", name: data.patient?.name ?? "", lines: [data.patient?.address ?? "", data.patient?.phone ?? ""] }}
      meta={[
        ["Invoice date", formatDay(data.issued)],
        ["Due date", formatDay(data.dueDate)],
        ["Amount due", nad(due)],
      ]}
    >
      <DocTable
        columns={[
          { label: "Code", width: "6.5rem" },
          { label: "Description" },
          { label: "Qty", align: "right", width: "3.5rem" },
          { label: "Unit price", align: "right" },
          ...(taxed ? [{ label: "VAT incl.", align: "right" as const }] : []),
          { label: "Total", align: "right" },
        ]}
        rows={data.lines.map((line) => [
          <span key="c" className="text-muted-foreground">
            {line.code ?? ""}
          </span>,
          line.description,
          line.quantity,
          nad(line.unitPrice),
          ...(taxed ? [line.vat ? nad(line.vat) : "—"] : []),
          nad(line.total),
        ])}
      />
      <DocTotals
        rows={[
          ...(taxed
            ? ([
                ["Excluding VAT", nad(data.amount - data.vat)],
                ["VAT", nad(data.vat)],
              ] as [string, ReactNode][])
            : []),
          ["Total", nad(data.amount)],
          ...(data.paid ? ([["Paid", `−${nad(data.paid)}`]] as [string, ReactNode][]) : []),
        ]}
        due={[data.status === "paid" || (data.paid && due === 0) ? "Paid in full" : "Amount due", nad(due)]}
      />
      {data.payments.length ? (
        <section className="mt-6">
          <p className="doc-label mb-1">Payments received</p>
          {data.payments.map((payment) => (
            <p key={payment.id}>
              {formatDay(payment.date, "short")} · {method(payment.method)} · {nad(payment.amount)}
              {payment.receipt ? (receiptLink ? receiptLink(payment.id, payment.receipt) : ` · ${payment.receipt}`) : null}
            </p>
          ))}
        </section>
      ) : null}
      {brand.settings.bankOnInvoice && due > 0 && data.status !== "void" ? <BankBox details={brand.bankDetails} reference={data.number} /> : null}
      <DocNote>{data.status !== "void" ? brand.settings.invoiceNote : ""}</DocNote>
    </DocumentPaper>
  );
}

export type ReceiptData = {
  number: string;
  patient: string;
  amount: number;
  method: string;
  reference: string;
  date: string;
  invoice: { number: string; amount: number } | null;
  balance: number | null;
  clerk: string;
};

export function ReceiptDocument({ brand, data }: { brand: DocBrand; data: ReceiptData }) {
  return (
    <DocumentPaper brand={brand} title="Receipt" number={data.number} narrow>
      <ReceiptAmount data={data} />
      <dl className="grid grid-cols-2 gap-y-1 border-t border-border pt-4 tabular-nums">
        {data.invoice ? (
          <>
            <dt className="text-muted-foreground">For invoice</dt>
            <dd className="text-right">{data.invoice.number}</dd>
            <dt className="text-muted-foreground">Invoice total</dt>
            <dd className="text-right">{nad(data.invoice.amount)}</dd>
          </>
        ) : null}
        {data.balance !== null ? (
          <>
            <dt className="font-bold">Balance still due</dt>
            <dd className="text-right font-bold">{nad(Math.max(data.balance, 0))}</dd>
          </>
        ) : null}
        {data.clerk ? (
          <>
            <dt className="text-muted-foreground">Received by</dt>
            <dd className="text-right">{data.clerk}</dd>
          </>
        ) : null}
      </dl>
      {brand.settings.receiptNote ? <p className="mt-6 text-center whitespace-pre-wrap text-muted-foreground">{brand.settings.receiptNote}</p> : null}
    </DocumentPaper>
  );
}

function ReceiptAmount({ data }: { data: ReceiptData }) {
  const style = useDocStyle();
  return (
    <div className="py-6 text-center">
      <p className="text-muted-foreground">Received from</p>
      <p className="text-lg font-bold">{data.patient}</p>
      <p className="mt-3 text-3xl font-bold tabular-nums" style={{ color: style.accent }}>
        {nad(data.amount)}
      </p>
      <p className="mt-1 text-muted-foreground">
        {method(data.method)}
        {data.reference ? ` · ${data.reference}` : ""} · {formatDay(data.date)}
      </p>
    </div>
  );
}

export type StatementData = {
  date: string;
  patient: { name: string; address: string; phone: string; cover: string };
  balance: number;
  lines: { date: string; description: string; reference: string; debit: number; credit: number; balance: number }[];
  ageing: { label: string; total: number }[];
  atAid: { reference: string; fund: string; outstanding: number }[];
};

export function StatementDocument({ brand, data }: { brand: DocBrand; data: StatementData }) {
  return (
    <DocumentPaper
      brand={brand}
      title="Statement"
      number={formatDay(data.date)}
      party={{ label: "Account holder", name: data.patient.name, lines: [data.patient.address, data.patient.phone, data.patient.cover] }}
      meta={[
        ["Statement date", formatDay(data.date)],
        ["Amount due", nad(Math.max(data.balance, 0))],
        ...(data.balance < 0 ? ([["In credit", nad(-data.balance)]] as [string, ReactNode][]) : []),
      ]}
    >
      <DocTable
        columns={[
          { label: "Date", width: "6.5rem" },
          { label: "Description" },
          { label: "Reference" },
          { label: "Charges", align: "right" },
          { label: "Payments", align: "right" },
          { label: "Balance", align: "right" },
        ]}
        empty="No charges or payments on this account."
        rows={data.lines.map((line) => [
          formatDay(line.date, "short"),
          line.description,
          line.reference,
          line.debit ? nad(line.debit) : "",
          line.credit ? nad(line.credit) : "",
          <b key="b">{nad(line.balance)}</b>,
        ])}
      />
      <Ageing ageing={data.ageing} />
      <DocTotals rows={[]} due={["Amount due", nad(Math.max(data.balance, 0))]} />
      {data.atAid.length ? (
        <section className="mt-6">
          <p className="font-bold">Still with your medical aid</p>
          <p className="text-muted-foreground">These amounts are claimed from your medical aid and are not yet due from you.</p>
          <ul className="mt-2 space-y-1">
            {data.atAid.map((claim) => (
              <li key={claim.reference} className="flex justify-between border-b border-border/70 py-1">
                <span>
                  {claim.reference} · {claim.fund}
                </span>
                <span className="tabular-nums">{nad(claim.outstanding)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {brand.settings.bankOnStatement && data.balance > 0 ? <BankBox details={brand.bankDetails} reference={data.patient.name} /> : null}
      <DocNote>{brand.settings.statementNote}</DocNote>
    </DocumentPaper>
  );
}

function Ageing({ ageing }: { ageing: { label: string; total: number }[] }) {
  const style = useDocStyle();
  return (
    <section className="mt-6 grid grid-cols-5 overflow-hidden rounded-md border border-border text-center text-[12px]">
      {ageing.map((bucket, index) => (
        <div key={bucket.label} className={`px-2 py-2 ${index ? "border-l border-border" : ""}`} style={index === 0 ? { background: style.tint } : undefined}>
          <p className="text-muted-foreground">{bucket.label === "Not yet due" ? "Current" : bucket.label}</p>
          <p className="mt-0.5 font-bold tabular-nums">{nad(bucket.total)}</p>
        </div>
      ))}
    </section>
  );
}

export type QuoteData = {
  reference: string;
  date: string;
  validUntil: string;
  patient: { name: string; lines: string[] };
  items: { tooth?: number; tariffCode?: string; description: string; fee: number; done?: boolean }[];
  note?: string;
  provider: { name: string; qualification: string; providerNumber: string };
  /** VAT included in the total, when the practice charges it. */
  vat?: number;
};

export function QuoteDocument({ brand, data, watermark }: { brand: DocBrand; data: QuoteData; watermark?: string }) {
  const total = data.items.reduce((sum, item) => sum + item.fee, 0);
  const teeth = data.items.some((item) => item.tooth);
  return (
    <DocumentPaper
      brand={brand}
      title="Quotation"
      number={data.reference}
      watermark={watermark}
      party={{ label: "Prepared for", name: data.patient.name, lines: data.patient.lines }}
      meta={[
        ["Date", formatDay(data.date)],
        ["Valid until", formatDay(data.validUntil)],
        ["Provider", data.provider.name],
      ]}
    >
      <DocTable
        columns={[
          ...(teeth ? [{ label: "Tooth", width: "4rem" }] : []),
          { label: "Code", width: "6rem" },
          { label: "Treatment" },
          { label: "Fee", align: "right" as const },
        ]}
        rows={data.items.map((item) => [
          ...(teeth ? [item.tooth ?? "—"] : []),
          <span key="c" className="text-muted-foreground">
            {item.tariffCode ?? ""}
          </span>,
          item.description,
          nad(item.fee),
        ])}
      />
      <DocTotals rows={data.vat ? [["Includes VAT", nad(data.vat)]] : []} due={["Estimated total", nad(total)]} />
      {data.note ? <p className="mt-6 whitespace-pre-wrap">{data.note}</p> : null}
      {brand.settings.bankOnQuote ? <BankBox details={brand.bankDetails} reference={data.reference} /> : null}
      <DocNote>{brand.settings.quoteNote}</DocNote>
      <p className="mt-6 text-[12px]">
        <b>{data.provider.name}</b>
        <span className="text-muted-foreground">
          {[data.provider.qualification, data.provider.providerNumber && `Practice no. ${data.provider.providerNumber}`].filter(Boolean).map((part) => ` · ${part}`)}
        </span>
      </p>
      {brand.settings.signature ? <Signatures left="Accepted by the patient" right="Date" /> : null}
    </DocumentPaper>
  );
}
