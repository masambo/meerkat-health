"use client";

import { FormEvent, useState } from "react";
import { useMutation } from "convex/react";
import { Package } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Field, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText, nad } from "@/lib/format";

type Available = { id: Id<"stockItems">; name: string; code?: string; unit: string; sellPrice: number; category: string; onHand: number };
type Used = { id: string; name: string; quantity: number; unit: string };

/** Medicine and consumables given from the practice's own stock during a visit. */
export function DispensePanel({
  token,
  visitId,
  cash,
  locked,
  available,
  used,
  defaultIcd10,
}: {
  token: string;
  visitId: Id<"visits">;
  cash: boolean;
  locked: boolean;
  available: Available[];
  used: Used[];
  defaultIcd10?: string;
}) {
  const dispense = useMutation(api.visits.dispense);
  const [itemId, setItemId] = useState("");
  const [busy, setBusy] = useState(false);
  const item = available.find((row) => row.id === itemId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    try {
      await dispense({
        token,
        visitId,
        itemId: item.id,
        quantity: Number(data.get("quantity") ?? 0),
        bill: data.get("bill") === "on",
        icd10: String(data.get("icd10") ?? "").trim() || undefined,
      });
      toast.success(`${item.name} given and taken off stock`);
      setItemId("");
      form.reset();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6 rounded-xl border bg-white" aria-label="Medicine and stock">
      <header className="border-b px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-bold">
          <Package className="size-4 text-primary" /> Medicine and stock given
        </h2>
        <p className="text-xs text-muted-foreground">
          Taken from your stock, earliest expiry first. Billed items appear with the services above
          {cash ? "" : " and go on the claim (a NAPPI code is needed)"}. Removing a billed item puts it back on the shelf.
        </p>
      </header>
      {!locked ? (
        available.length ? (
          <form onSubmit={submit} className="grid items-end gap-3 px-4 py-3 sm:grid-cols-[2fr_6rem_8rem_auto_auto]">
            <Field label="Item">
              <select className={selectClass} value={itemId} onChange={(event) => setItemId(event.target.value)} required>
                <option value="">Choose from stock</option>
                {available.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name} · {row.onHand} {row.unit} on hand · {nad(row.sellPrice)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Quantity">
              <Input name="quantity" type="number" min={1} max={item?.onHand} defaultValue={1} required />
            </Field>
            <Field label="ICD-10">
              <Input name="icd10" defaultValue={defaultIcd10} placeholder={cash ? "Optional" : "J06.9"} />
            </Field>
            <label className="flex h-9 items-center gap-2 text-[13px]">
              <input type="checkbox" name="bill" defaultChecked className="size-4 accent-primary" />
              Bill the patient
            </label>
            <Button type="submit" disabled={busy || !item} className="h-9">
              Give
            </Button>
          </form>
        ) : (
          <p className="px-4 py-3 text-[13px] text-muted-foreground">Nothing in stock. Receive stock on the Stock page first.</p>
        )
      ) : null}
      {used.length ? (
        <div className="border-t">
          <p className="px-4 pt-2 text-xs font-bold text-muted-foreground">Used without a charge</p>
          <ul className="divide-y">
            {used.map((row) => (
              <li key={row.id} className="flex justify-between px-4 py-2 text-[13px]">
                <span>{row.name}</span>
                <span className="text-muted-foreground">
                  {row.quantity} {row.unit}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
