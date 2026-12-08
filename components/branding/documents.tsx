"use client";

import { ReactNode, useState } from "react";
import { useMutation } from "convex/react";
import { Check, Printer } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { documentProblem, DocumentSettings, isHex, PALETTES, TEMPLATES } from "@/convex/lib/brand";
import { InvoiceDocument, QuoteDocument, ReceiptDocument, StatementDocument } from "@/components/documents/bodies";
import { DocBrand } from "@/components/documents/paper";
import { sampleDocuments } from "@/components/documents/sample";
import { Field, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorText } from "@/lib/format";

type Kind = "invoice" | "quote" | "statement" | "receipt";
const KINDS: [Kind, string][] = [
  ["invoice", "Invoice"],
  ["quote", "Quote"],
  ["statement", "Statement"],
  ["receipt", "Receipt"],
];

function Preview({ kind, brand, vat }: { kind: Kind; brand: DocBrand; vat: boolean }) {
  const sample = sampleDocuments(vat);
  if (kind === "quote") return <QuoteDocument brand={brand} data={sample.quote} />;
  if (kind === "statement") return <StatementDocument brand={brand} data={sample.statement} />;
  if (kind === "receipt") return <ReceiptDocument brand={brand} data={sample.receipt} />;
  return <InvoiceDocument brand={brand} data={sample.invoice} />;
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (value: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-[13px]">
      <input type="checkbox" className="size-4 accent-primary" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {children}
    </label>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 rounded-xl border bg-white p-4">
      <h3 className="text-[13px] font-bold">{title}</h3>
      {children}
    </section>
  );
}

export function DocumentDesigner({ token, brand: saved, vatRegistered }: { token: string; brand: DocBrand; vatRegistered: boolean }) {
  const save = useMutation(api.branding.saveDocuments);
  const [settings, setSettings] = useState<DocumentSettings>(saved.settings);
  const [bank, setBank] = useState(saved.bankDetails);
  const [kind, setKind] = useState<Kind>("invoice");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof DocumentSettings>(key: K, value: DocumentSettings[K]) => setSettings((current) => ({ ...current, [key]: value }));
  const draft: DocBrand = { ...saved, bankDetails: bank, settings };
  const problem = documentProblem(settings);
  const changed = JSON.stringify(settings) !== JSON.stringify(saved.settings) || bank !== saved.bankDetails;
  const sample = sampleDocuments(vatRegistered);

  function submit() {
    setBusy(true);
    void save({ token, settings, bankDetails: bank })
      .then(() => toast.success("Document design saved. Every invoice, quote, statement and receipt now uses it."))
      .catch((error) => toast.error(errorText(error)))
      .finally(() => setBusy(false));
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <section className="min-w-0 rounded-xl border bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold">Template</h2>
            <p className="mt-1 text-[13px] text-muted-foreground">One design for all your documents: invoices, quotes, statements, receipts, prescriptions and purchase orders.</p>
          </div>
          <div className="flex gap-2">
            {changed ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setSettings(saved.settings);
                  setBank(saved.bankDetails);
                }}
              >
                Undo changes
              </Button>
            ) : null}
            <Button onClick={submit} disabled={!changed || Boolean(problem) || busy}>
              Save design
            </Button>
          </div>
        </div>
        <div className="mt-4 flex gap-3 overflow-x-auto pb-2">
          {TEMPLATES.map((template) => {
            const active = settings.template === template.id;
            return (
              <button
                key={template.id}
                type="button"
                onClick={() => set("template", template.id)}
                className={`w-[168px] shrink-0 overflow-hidden rounded-lg border text-left transition-shadow hover:shadow-md ${active ? "border-foreground ring-2 ring-foreground/15" : "border-border"}`}
                aria-pressed={active}
                title={template.description}
              >
                <span className="block h-[200px] overflow-hidden bg-muted/40 p-2">
                  <span className="pointer-events-none block w-[820px]" style={{ zoom: 0.185 }} aria-hidden="true">
                    <InvoiceDocument brand={{ ...draft, settings: { ...settings, template: template.id } }} data={sample.invoice} />
                  </span>
                </span>
                <span className="flex items-center justify-between gap-1 border-t px-2.5 py-2 text-xs font-medium">
                  {template.name}
                  {active ? <Check className="size-3.5" /> : null}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{TEMPLATES.find((template) => template.id === settings.template)?.description}</p>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[23rem_minmax(0,1fr)]">
        <div className="grid gap-4">
          <Group title="Style">
            <div>
              <p className="mb-1.5 text-[13px]">Accent colour</p>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => set("accent", "")}
                  className={`h-7 rounded-full border px-2.5 text-xs ${settings.accent === "" ? "border-foreground" : ""}`}
                >
                  Same as the app
                </button>
                {PALETTES.map((palette) => (
                  <button
                    key={palette.id}
                    type="button"
                    title={palette.name}
                    aria-label={palette.name}
                    onClick={() => set("accent", palette.primary)}
                    className={`size-7 rounded-full border-2 ${settings.accent === palette.primary ? "border-foreground" : "border-white"} shadow-sm`}
                    style={{ background: palette.primary }}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Your own accent colour"
                  value={settings.accent || saved.primary}
                  onChange={(event) => set("accent", event.target.value)}
                  className="size-7 cursor-pointer rounded-full border bg-white p-0"
                />
              </div>
              {settings.accent && !isHex(settings.accent) ? <p className="mt-1 text-xs text-red-700">Use a colour like #123fb8.</p> : null}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Typeface">
                <select className={selectClass} value={settings.font} onChange={(event) => set("font", event.target.value as DocumentSettings["font"])}>
                  <option value="sans">Modern</option>
                  <option value="serif">Traditional</option>
                </select>
              </Field>
              <Field label="Logo size">
                <select className={selectClass} value={settings.logoSize} onChange={(event) => set("logoSize", event.target.value as DocumentSettings["logoSize"])} disabled={!settings.showLogo}>
                  <option value="small">Small</option>
                  <option value="medium">Medium</option>
                  <option value="large">Large</option>
                </select>
              </Field>
            </div>
            <Toggle checked={settings.showLogo} onChange={(value) => set("showLogo", value)}>
              Show the logo {saved.logoUrl ? "" : "(upload one under Look and feel)"}
            </Toggle>
          </Group>

          <Group title="Banking details">
            <Textarea rows={3} value={bank} onChange={(event) => setBank(event.target.value)} placeholder={"Bank Windhoek · Cheque account\nAccount 8000123456 · Branch 483872"} />
            <div className="grid gap-1.5">
              <Toggle checked={settings.bankOnInvoice} onChange={(value) => set("bankOnInvoice", value)}>
                On invoices with an amount due
              </Toggle>
              <Toggle checked={settings.bankOnStatement} onChange={(value) => set("bankOnStatement", value)}>
                On statements
              </Toggle>
              <Toggle checked={settings.bankOnQuote} onChange={(value) => set("bankOnQuote", value)}>
                On quotes (for deposits)
              </Toggle>
            </div>
          </Group>

          <Group title="Footer">
            <Textarea
              rows={3}
              value={settings.footer}
              onChange={(event) => set("footer", event.target.value)}
              placeholder="Open Monday to Friday 8:00 to 17:00 · After hours 081 000 0000 · www.yourpractice.com.na"
            />
            <p className="text-xs text-muted-foreground">Printed at the bottom of every document, above the practice and VAT numbers.</p>
          </Group>

          <Group title="Notes on each document">
            <Field label="Invoices">
              <Textarea rows={2} value={settings.invoiceNote} onChange={(event) => set("invoiceNote", event.target.value)} />
            </Field>
            <Field label="Quotes">
              <Textarea rows={3} value={settings.quoteNote} onChange={(event) => set("quoteNote", event.target.value)} />
            </Field>
            <div className="grid grid-cols-2 items-end gap-3">
              <Field label="Quotes valid for (days)">
                <Input type="number" min={1} max={365} value={settings.quoteValidDays} onChange={(event) => set("quoteValidDays", Number(event.target.value))} />
              </Field>
              <Toggle checked={settings.signature} onChange={(value) => set("signature", value)}>
                Signature lines on quotes
              </Toggle>
            </div>
            <Field label="Statements">
              <Textarea rows={2} value={settings.statementNote} onChange={(event) => set("statementNote", event.target.value)} />
            </Field>
            <Field label="Receipts">
              <Input value={settings.receiptNote} onChange={(event) => set("receiptNote", event.target.value)} />
            </Field>
          </Group>
          {problem ? <p className="rounded-md bg-amber-50 px-3 py-2 text-[13px] text-amber-900">{problem}</p> : null}
        </div>

        <section className="sticky top-20 grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1 rounded-lg bg-muted p-1">
              {KINDS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setKind(value)}
                  className={`rounded-md px-3 py-1 text-[13px] ${kind === value ? "bg-white font-bold shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Printer className="size-3.5" /> Live preview with example figures
            </span>
          </div>
          <div className="max-h-[calc(100svh-9rem)] overflow-auto rounded-xl bg-muted/60 p-4">
            <div style={{ zoom: 0.8 }}>
              <Preview kind={kind} brand={draft} vat={vatRegistered} />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
