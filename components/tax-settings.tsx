"use client";

import { FormEvent, useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Field } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorText } from "@/lib/format";

export function TaxSettings({
  token,
  practice,
}: {
  token: string;
  practice: { vatRegistered: boolean; vatNumber: string; vatRate: number; bankDetails: string };
}) {
  const save = useMutation(api.finance.taxSettings);
  const [registered, setRegistered] = useState(practice.vatRegistered);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const rate = Number(String(data.get("rate") ?? "15").replace(",", "."));
    setBusy(true);
    try {
      await save({
        token,
        vatRegistered: registered,
        vatNumber: String(data.get("vatNumber") ?? ""),
        vatRate: Math.round(rate * 100),
        bankDetails: String(data.get("bankDetails") ?? ""),
      });
      toast.success("Tax and banking details saved");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid max-w-xl gap-4 rounded-xl border bg-white p-5">
      <label className="flex items-center gap-2 text-[13px]">
        <input type="checkbox" className="size-4 accent-primary" checked={registered} onChange={(event) => setRegistered(event.target.checked)} />
        The practice is registered for VAT with NamRA
      </label>
      <div className="grid grid-cols-2 gap-3">
        <Field label="VAT registration number">
          <Input name="vatNumber" defaultValue={practice.vatNumber} required={registered} disabled={!registered} />
        </Field>
        <Field label="Standard rate (%)">
          <Input name="rate" inputMode="decimal" defaultValue={String(practice.vatRate / 100)} />
        </Field>
      </div>
      <Field label="Bank details for invoices" hint="Printed on invoices that still have a balance, so patients can pay by EFT.">
        <Textarea name="bankDetails" rows={4} defaultValue={practice.bankDetails} placeholder={"Bank Windhoek · Account 8000000000\nBranch code 483872 · Cheque account"} />
      </Field>
      <p className="text-xs text-muted-foreground">
        When registered, counter sales of items marked &quot;VAT applies&quot; carry VAT and print as tax invoices. Consultations and medical-aid claims carry no VAT. Check
        the treatment of your services with your accountant.
      </p>
      <Button type="submit" disabled={busy} className="w-fit">
        {busy ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
