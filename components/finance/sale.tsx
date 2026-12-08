"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Field, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorText, localToday, nad } from "@/lib/format";
import { Method, MethodButtons, PatientPicker } from "./bits";

type Line = { itemId: string; quantity: string };

/** Sell stock over the counter: medicines, consumables, frames, retail items. */
export function SaleDialog({ token, open, onClose }: { token: string; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="sm:max-w-2xl">{open ? <SaleForm token={token} onClose={onClose} /> : null}</DialogContent>
    </Dialog>
  );
}

function SaleForm({ token, onClose }: { token: string; onClose: () => void }) {
  const router = useRouter();
  const today = localToday();
  const stock = useQuery(api.inventory.items, { token, today });
  const sell = useMutation(api.inventory.sell);
  const [patient, setPatient] = useState<{ id: Id<"patients">; name: string } | null>(null);
  const [lines, setLines] = useState<Line[]>([{ itemId: "", quantity: "1" }]);
  const [payNow, setPayNow] = useState(true);
  const [method, setMethod] = useState<Method>("cash");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const available = stock?.items.filter((item) => item.active && item.onHand > 0) ?? [];
  const byId = new Map(available.map((item) => [item.id as string, item]));
  const total = lines.reduce((sum, line) => sum + (byId.get(line.itemId)?.sellPrice ?? 0) * (Number(line.quantity) || 0), 0);
  const update = (index: number, patch: Partial<Line>) => setLines((rows) => rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!patient) return toast.error("Choose the patient or customer.");
    const chosen = lines.filter((line) => line.itemId);
    if (!chosen.length) return toast.error("Add at least one item.");
    setBusy(true);
    try {
      const result = await sell({
        token,
        patientId: patient.id,
        date: today,
        lines: chosen.map((line) => ({ itemId: line.itemId as Id<"stockItems">, quantity: Number(line.quantity) })),
        pay: payNow ? { method, reference: reference || undefined } : undefined,
      });
      toast.success(`${result.number} issued`);
      onClose();
      router.push(result.paymentId ? `/receipts/${result.paymentId}` : `/invoices/${result.invoiceId}`);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>New counter sale</DialogTitle>
        <DialogDescription>Stock comes off the shelf earliest expiry first. Expired batches are never sold.</DialogDescription>
      </DialogHeader>
      <Field label="Patient or customer">
        <PatientPicker token={token} value={patient} onChange={setPatient} />
      </Field>
      <div className="grid gap-2">
        {lines.map((line, index) => {
          const item = byId.get(line.itemId);
          return (
            <div key={index} className="grid grid-cols-[1fr_5rem_6.5rem_2rem] items-center gap-2">
              <select className={selectClass} aria-label="Item" value={line.itemId} onChange={(event) => update(index, { itemId: event.target.value })}>
                <option value="">{stock === undefined ? "Loading stock…" : available.length ? "Choose an item" : "Nothing in stock"}</option>
                {available.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name} · {nad(option.sellPrice)} · {option.onHand} {option.unit} left
                  </option>
                ))}
              </select>
              <Input aria-label="Quantity" inputMode="numeric" value={line.quantity} onChange={(event) => update(index, { quantity: event.target.value })} />
              <span className="text-right text-[13px] tabular-nums">{item ? nad(item.sellPrice * (Number(line.quantity) || 0)) : "—"}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Remove line"
                disabled={lines.length === 1}
                onClick={() => setLines((rows) => rows.filter((_, at) => at !== index))}
              >
                <Trash2 />
              </Button>
            </div>
          );
        })}
        <div className="flex items-center justify-between">
          <Button type="button" variant="outline" size="sm" onClick={() => setLines((rows) => [...rows, { itemId: "", quantity: "1" }])}>
            <Plus /> Add item
          </Button>
          <span className="text-[13px]">
            Total <b className="tabular-nums">{nad(total)}</b>
          </span>
        </div>
      </div>
      <label className="flex items-center gap-2 text-[13px]">
        <input type="checkbox" className="size-4 accent-primary" checked={payNow} onChange={(event) => setPayNow(event.target.checked)} />
        Paid now
      </label>
      {payNow ? (
        <div className="grid gap-3">
          <MethodButtons value={method} onChange={setMethod} />
          {method !== "cash" ? (
            <Field label="Reference">
              <Input value={reference} onChange={(event) => setReference(event.target.value)} required={method !== "card"} />
            </Field>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">An invoice will be issued and show on the patient&apos;s account.</p>
      )}
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : payNow ? "Complete sale" : "Issue invoice"}
        </Button>
      </div>
    </form>
  );
}
