"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { ArrowLeft, Check, Pencil, Plus, Printer, Receipt, Send, Trash2, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { addDays } from "@/convex/lib/reference";
import { Field, LoadingState, selectClass, StatusPill } from "@/components/bits";
import { PatientPicker } from "@/components/finance/bits";
import { QuoteDocument } from "@/components/documents/bodies";
import { useDocumentBrand } from "@/components/documents/paper";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorText, localToday, nad } from "@/lib/format";
import { useMe } from "@/lib/session";

type Line = { key: number; description: string; code: string; tooth: string; quantity: string; price: string; vatable: boolean };
type Form = {
  patient: { id: Id<"patients">; name: string } | null;
  doctorId: string;
  date: string;
  validUntil: string;
  lines: Line[];
  note: string;
};

let nextKey = 1;
const blankLine = (): Line => ({ key: nextKey++, description: "", code: "", tooth: "", quantity: "1", price: "", vatable: false });
const toCents = (text: string) => Math.round(Number(text.replace(/[^\d.]/g, "") || "0") * 100);
const vatIn = (gross: number, rate: number) => Math.round((gross * rate) / (10_000 + rate));

export default function QuotePage() {
  const params = useParams<{ id: string }>();
  const isNew = params.id === "new";
  const quoteId = params.id as Id<"quotes">;
  const router = useRouter();
  const { token, me } = useMe();
  const today = localToday();
  const brand = useDocumentBrand();
  const quote = useQuery(api.quotes.get, token && !isNew ? { token, quoteId, today } : "skip");
  const doctors = useQuery(api.practice.doctors, token ? { token } : "skip");
  const prices = useQuery(api.practice.prices, token ? { token } : "skip");
  const save = useMutation(api.quotes.save);
  const setStatus = useMutation(api.quotes.setStatus);
  const toInvoice = useMutation(api.quotes.toInvoice);
  const remove = useMutation(api.quotes.remove);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);

  if (!token || !me || brand === undefined || (!isNew && quote === undefined)) return <LoadingState label="Opening the quote…" />;
  if (brand === null || (!isNew && quote === null)) return <p className="text-sm">This quote was not found.</p>;

  const hasTeeth = (form?.lines ?? []).some((item) => item.tooth) || (!form && (quote?.lines ?? []).some((item) => item.tooth));
  const dental = me.practice?.kind === "dental" || hasTeeth;
  const vatRegistered = Boolean(me.practice?.vatRegistered);
  const vatRate = me.practice?.vatRate ?? 1500;
  const practiceName = me.practice?.name ?? "";
  const editing: Form | null =
    form ??
    (isNew
      ? {
          patient: null,
          doctorId: "",
          date: today,
          validUntil: addDays(today, brand.settings.quoteValidDays || 30),
          lines: [blankLine()],
          note: "",
        }
      : null);

  function startEditing() {
    if (!quote) return;
    setForm({
      patient: quote.patient ? { id: quote.patient.id, name: quote.patient.name } : null,
      doctorId: quote.doctorId ?? "",
      date: quote.date,
      validUntil: quote.validUntil,
      lines: quote.lines.map((item) => ({
        key: nextKey++,
        description: item.description,
        code: item.code ?? "",
        tooth: item.tooth ? String(item.tooth) : "",
        quantity: String(item.quantity),
        price: (item.unitPrice / 100).toFixed(2),
        vatable: Boolean(item.vatable),
      })),
      note: quote.note ?? "",
    });
  }

  const update = (patch: Partial<Form>) => editing && setForm({ ...editing, ...patch });
  const updateLine = (key: number, patch: Partial<Line>) =>
    editing && update({ lines: editing.lines.map((item) => (item.key === key ? { ...item, ...patch } : item)) });

  function act(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    void work()
      .then(() => toast.success(done))
      .catch((error) => toast.error(errorText(error)))
      .finally(() => setBusy(false));
  }

  function submit() {
    if (!editing || !token) return;
    if (!editing.patient) {
      toast.error("Choose the patient this quote is for.");
      return;
    }
    const lines = editing.lines
      .filter((item) => item.description.trim() || toCents(item.price))
      .map((item) => ({
        description: item.description,
        code: item.code || undefined,
        tooth: dental && item.tooth ? Number(item.tooth) : undefined,
        quantity: Number(item.quantity) || 0,
        unitPrice: toCents(item.price),
        vatable: vatRegistered ? item.vatable : undefined,
      }));
    setBusy(true);
    void save({
      token,
      quoteId: isNew ? undefined : quoteId,
      patientId: editing.patient.id,
      doctorId: (editing.doctorId || undefined) as Id<"doctors"> | undefined,
      date: editing.date,
      validUntil: editing.validUntil,
      lines,
      note: editing.note || undefined,
    })
      .then((id) => {
        toast.success(isNew ? "Quote saved" : "Quote updated");
        setForm(null);
        if (isNew) router.replace(`/quotes/${id}`);
      })
      .catch((error) => toast.error(errorText(error)))
      .finally(() => setBusy(false));
  }

  // The document shows what is being edited, so the preview is live.
  const doctor = doctors?.find((item) => item._id === (editing ? editing.doctorId : quote?.doctorId));
  const source = editing
    ? editing.lines.map((item) => ({
        description: item.description,
        code: item.code,
        tooth: item.tooth ? Number(item.tooth) : undefined,
        quantity: Number(item.quantity) || 0,
        unitPrice: toCents(item.price),
        vatable: item.vatable,
      }))
    : (quote?.lines ?? []);
  const items = source
    .filter((item) => item.description.trim() || item.unitPrice)
    .map((item) => ({
      tooth: dental ? item.tooth : undefined,
      tariffCode: item.code || undefined,
      description: `${item.description || "—"}${item.quantity > 1 ? ` × ${item.quantity}` : ""}`,
      fee: item.quantity * item.unitPrice,
    }));
  const vat = vatRegistered
    ? source.reduce((sum, item) => sum + (item.vatable ? vatIn(item.quantity * item.unitPrice, vatRate) : 0), 0)
    : 0;
  const document = (
    <QuoteDocument
      brand={brand}
      watermark={quote?.state === "declined" ? "DECLINED" : quote?.state === "expired" ? "EXPIRED" : undefined}
      data={{
        reference: quote?.number ?? "QUO-NEW",
        date: editing?.date ?? quote?.date ?? today,
        validUntil: editing?.validUntil ?? quote?.validUntil ?? today,
        patient: editing
          ? { name: editing.patient?.name ?? "Choose a patient", lines: [] }
          : { name: quote?.patient?.name ?? "", lines: quote?.patient?.lines ?? [] },
        items,
        note: (editing ? editing.note : quote?.note) || undefined,
        provider: doctor
          ? { name: doctor.name, qualification: doctor.qualification, providerNumber: doctor.providerNumber }
          : { name: practiceName, qualification: "", providerNumber: "" },
        vat,
      }}
    />
  );

  const back = (
    <Link href="/quotes" className="inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-3.5" /> Quotes
    </Link>
  );

  if (editing) {
    const total = items.reduce((sum, item) => sum + item.fee, 0);
    return (
      <div className="animate-in fade-in-0 duration-300">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {back}
          <div className="flex gap-2">
            {!isNew ? (
              <Button variant="outline" onClick={() => setForm(null)} disabled={busy}>
                Cancel
              </Button>
            ) : null}
            <Button onClick={submit} disabled={busy}>
              <Check /> {isNew ? "Save quote" : "Save changes"}
            </Button>
          </div>
        </div>
        <h1 className="mb-5 text-[1.5rem] font-bold tracking-[-0.02em]">{isNew ? "New quote" : `Edit ${quote?.number}`}</h1>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,430px)]">
          <div className="min-w-0 space-y-5">
            <section className="grid gap-4 rounded-xl border bg-white p-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="Patient">
                  <PatientPicker token={token} value={editing.patient} onChange={(patient) => update({ patient })} />
                </Field>
              </div>
              <Field label="Provider">
                <select className={selectClass} value={editing.doctorId} onChange={(event) => update({ doctorId: event.target.value })}>
                  <option value="">The practice (no named provider)</option>
                  {(doctors ?? [])
                    .filter((item) => item.active)
                    .map((item) => (
                      <option key={item._id} value={item._id}>
                        {item.name}
                      </option>
                    ))}
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Date">
                  <Input type="date" value={editing.date} onChange={(event) => update({ date: event.target.value })} />
                </Field>
                <Field label="Valid until">
                  <Input type="date" value={editing.validUntil} min={editing.date} onChange={(event) => update({ validUntil: event.target.value })} />
                </Field>
              </div>
            </section>

            <section className="rounded-xl border bg-white p-5">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold">What you are quoting for</h2>
                  <p className="text-[13px] text-muted-foreground">Pick from your price list or type your own line.</p>
                </div>
                <select
                  aria-label="Add from your price list"
                  className={`${selectClass} max-w-72`}
                  value=""
                  onChange={(event) => {
                    const price = prices?.find((item) => item.tariffCode === event.target.value);
                    if (!price) return;
                    const line = { ...blankLine(), description: price.description, code: price.tariffCode, price: (price.price / 100).toFixed(2) };
                    const empty = editing.lines.findIndex((item) => !item.description.trim() && !item.price);
                    update({ lines: empty >= 0 ? editing.lines.map((item, index) => (index === empty ? line : item)) : [...editing.lines, line] });
                  }}
                >
                  <option value="">+ Add from your price list</option>
                  {(prices ?? []).map((item) => (
                    <option key={item._id} value={item.tariffCode}>
                      {item.tariffCode} · {item.description} · {nad(item.price)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-[13px]">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      {dental ? <th className="w-16 pb-2 font-medium">Tooth</th> : null}
                      <th className="w-20 pb-2 font-medium">Code</th>
                      <th className="pb-2 font-medium">Description</th>
                      <th className="w-14 pb-2 font-medium">Qty</th>
                      <th className="w-24 pb-2 font-medium">Price (N$)</th>
                      {vatRegistered ? <th className="w-12 pb-2 text-center font-medium">VAT</th> : null}
                      <th className="w-24 pb-2 text-right font-medium whitespace-nowrap">Total</th>
                      <th className="w-8" />
                    </tr>
                  </thead>
                  <tbody>
                    {editing.lines.map((item) => (
                      <tr key={item.key} className="animate-in fade-in-0 slide-in-from-top-1 duration-300 [&>td]:py-1 [&>td]:pr-2">
                        {dental ? (
                          <td>
                            <Input inputMode="numeric" aria-label="Tooth" placeholder="—" value={item.tooth} onChange={(event) => updateLine(item.key, { tooth: event.target.value.replace(/\D/g, "").slice(0, 2) })} />
                          </td>
                        ) : null}
                        <td>
                          <Input aria-label="Code" value={item.code} onChange={(event) => updateLine(item.key, { code: event.target.value })} />
                        </td>
                        <td>
                          <Input aria-label="Description" placeholder="What is being done" value={item.description} onChange={(event) => updateLine(item.key, { description: event.target.value })} />
                        </td>
                        <td>
                          <Input inputMode="numeric" aria-label="Quantity" value={item.quantity} onChange={(event) => updateLine(item.key, { quantity: event.target.value.replace(/\D/g, "").slice(0, 5) })} />
                        </td>
                        <td>
                          <Input inputMode="decimal" aria-label="Price" placeholder="0.00" value={item.price} onChange={(event) => updateLine(item.key, { price: event.target.value })} />
                        </td>
                        {vatRegistered ? (
                          <td className="text-center">
                            <input type="checkbox" aria-label="Charge VAT" className="size-4 accent-[var(--primary)]" checked={item.vatable} onChange={(event) => updateLine(item.key, { vatable: event.target.checked })} />
                          </td>
                        ) : null}
                        <td className="text-right font-bold tabular-nums">{nad((Number(item.quantity) || 0) * toCents(item.price))}</td>
                        <td>
                          <button
                            type="button"
                            aria-label="Remove line"
                            className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-red-700"
                            onClick={() => update({ lines: editing.lines.length > 1 ? editing.lines.filter((line) => line.key !== item.key) : [blankLine()] })}
                          >
                            <X className="size-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                <Button variant="outline" size="sm" onClick={() => update({ lines: [...editing.lines, blankLine()] })}>
                  <Plus /> Add a line
                </Button>
                <p className="text-sm">
                  Estimated total <b className="ml-2 text-lg tabular-nums">{nad(total)}</b>
                </p>
              </div>
            </section>

            <section className="rounded-xl border bg-white p-5">
              <Field label="Note for the patient" hint={`Printed above your standard quote note: “${brand.settings.quoteNote.slice(0, 80)}${brand.settings.quoteNote.length > 80 ? "…" : ""}”`}>
                <Textarea rows={3} value={editing.note} onChange={(event) => update({ note: event.target.value })} placeholder="For example: treatment over two visits, a deposit of half is due on the first." />
              </Field>
            </section>
          </div>

          <aside className="min-w-0">
            <div className="sticky top-20">
              <p className="mb-2 text-xs font-bold text-muted-foreground">Live preview</p>
              <div className="max-h-[calc(100svh-8rem)] overflow-auto rounded-xl border bg-muted/40 p-3">
                <div style={{ zoom: 0.5 }}>{document}</div>
              </div>
            </div>
          </aside>
        </div>
      </div>
    );
  }

  if (!quote) return null;
  const state = quote.state;
  const answerable = state === "draft" || state === "sent" || state === "expired";
  return (
    <div className="animate-in fade-in-0 duration-300">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {back}
          <StatusPill status={state} />
        </div>
        <div className="flex flex-wrap gap-2">
          {state === "draft" ? (
            <Button variant="outline" disabled={busy} onClick={() => act(() => setStatus({ token, quoteId, status: "sent" }), "Marked as sent")}>
              <Send /> Mark sent
            </Button>
          ) : null}
          {answerable || state === "declined" ? (
            <Button variant="outline" disabled={busy} onClick={() => act(() => setStatus({ token, quoteId, status: "accepted" }), "Quote accepted")}>
              <Check /> Accepted
            </Button>
          ) : null}
          {answerable || state === "accepted" ? (
            <Button variant="outline" disabled={busy} onClick={() => act(() => setStatus({ token, quoteId, status: "declined" }), "Marked as declined")}>
              <X /> Declined
            </Button>
          ) : null}
          {state !== "invoiced" ? (
            <Button variant="outline" disabled={busy} onClick={startEditing}>
              <Pencil /> Edit
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => window.print()}>
            <Printer /> Print or PDF
          </Button>
          {state === "invoiced" && quote.invoiceId ? (
            <Button asChild>
              <Link href={`/invoices/${quote.invoiceId}`}>
                <Receipt /> Open {quote.invoiceNumber}
              </Link>
            </Button>
          ) : state !== "declined" ? (
            <Button
              disabled={busy}
              onClick={() => {
                if (!window.confirm(`Turn ${quote.number} into an invoice for ${nad(quote.total)}?`)) return;
                setBusy(true);
                void toInvoice({ token, quoteId, today, dueDate: addDays(today, 14) })
                  .then((invoiceId) => {
                    toast.success("Invoice issued from the quote");
                    router.push(`/invoices/${invoiceId}`);
                  })
                  .catch((error) => toast.error(errorText(error)))
                  .finally(() => setBusy(false));
              }}
            >
              <Receipt /> Turn into invoice
            </Button>
          ) : null}
        </div>
      </div>
      {state === "expired" ? (
        <p className="no-print mx-auto mb-3 max-w-[820px] rounded-md bg-amber-50 px-4 py-2 text-[13px] text-amber-900">
          This quote lapsed on its valid-until date. Edit it to give a new date, or mark the patient&apos;s answer.
        </p>
      ) : null}
      {document}
      {state !== "invoiced" ? (
        <div className="no-print mx-auto mt-4 flex max-w-[820px] justify-end">
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground hover:text-red-700"
            disabled={busy}
            onClick={() => {
              if (!window.confirm(`Delete ${quote.number}? This cannot be undone.`)) return;
              void remove({ token, quoteId })
                .then(() => {
                  toast.success("Quote deleted");
                  router.replace("/quotes");
                })
                .catch((error) => toast.error(errorText(error)));
            }}
          >
            <Trash2 /> Delete quote
          </Button>
        </div>
      ) : null}
    </div>
  );
}
