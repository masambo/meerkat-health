"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Field } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorText, localToday, nad, parseNad } from "@/lib/format";
import { Method, MethodButtons } from "./bits";

export type PayTarget = { id: Id<"invoices">; number: string; patient: string; balance: number };

/** Take money against an invoice. Cash shows change due; other methods need a reference. */
export function TakePaymentDialog({ token, target, onClose }: { token: string; target: PayTarget | null; onClose: () => void }) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="sm:max-w-md">
        {target ? <PaymentForm key={target.id} token={token} target={target} onClose={onClose} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function PaymentForm({ token, target, onClose }: { token: string; target: PayTarget; onClose: () => void }) {
  const router = useRouter();
  const takePayment = useMutation(api.finance.takePayment);
  const [method, setMethod] = useState<Method>("cash");
  const [amount, setAmount] = useState((target.balance / 100).toFixed(2));
  const [tendered, setTendered] = useState("");
  const [reference, setReference] = useState("");
  const [date, setDate] = useState(localToday());
  const [busy, setBusy] = useState(false);
  const cents = parseNad(amount);
  const given = parseNad(tendered);
  const change = method === "cash" && cents !== null && given !== null ? given - cents : null;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (cents === null) return toast.error("Enter the amount, for example 250.00.");
    if (change !== null && change < 0) return toast.error("The cash handed over is less than the amount.");
    setBusy(true);
    try {
      const result = await takePayment({ token, invoiceId: target.id, amount: cents, method, date, reference: reference || undefined });
      toast.success(`${result.receipt} issued${result.settled ? ". Invoice paid in full." : "."}`);
      onClose();
      router.push(`/receipts/${result.paymentId}`);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Take payment</DialogTitle>
        <DialogDescription>
          {target.number} · {target.patient} · {nad(target.balance)} outstanding
        </DialogDescription>
      </DialogHeader>
      <MethodButtons value={method} onChange={setMethod} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (N$)">
          <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required />
        </Field>
        <Field label="Date">
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
        </Field>
        {method === "cash" ? (
          <Field label="Cash handed over (N$)" hint={change !== null && change >= 0 ? `Change due ${nad(change)}` : undefined}>
            <Input inputMode="decimal" value={tendered} onChange={(event) => setTendered(event.target.value)} placeholder="Optional" />
          </Field>
        ) : (
          <Field label={method === "cheque" ? "Cheque number" : method === "card" ? "Card slip number" : "Transaction reference"}>
            <Input value={reference} onChange={(event) => setReference(event.target.value)} required={method !== "card"} />
          </Field>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Take payment and print receipt"}
        </Button>
      </div>
    </form>
  );
}
