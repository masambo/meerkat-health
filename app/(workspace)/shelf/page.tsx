"use client";

import { FormEvent, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Field, PageHeader, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText, formatDay, localToday, nad, parseNad } from "@/lib/format";
import { useMe } from "@/lib/session";
import { useDemoAllowed } from "@/lib/demo";

export default function ShelfPage() {
  const { token } = useMe();
  const demoOn = useDemoAllowed();
  const today = localToday();
  const shelf = useQuery(api.stock.list, token ? { token, today } : "skip");
  const receive = useMutation(api.stock.receive);
  const loadShelf = useMutation(api.stock.ensureSamples);
  const [busy, setBusy] = useState(false);

  async function onReceive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    const price = parseNad(String(data.get("price") ?? ""));
    if (price === null) {
      toast.error("Enter a unit price like 25.00");
      return;
    }
    setBusy(true);
    try {
      await receive({
        token,
        code: String(data.get("code") ?? ""),
        batchNumber: String(data.get("batch") ?? ""),
        expiry: String(data.get("expiry") ?? ""),
        quantity: Number(data.get("quantity") ?? 0),
        unitPrice: price,
      });
      toast.success("Batch received");
      formElement.reset();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Pharmacy"
        title="Shelf"
        description="Each line is a batch. Expired stock stays visible and cannot be dispensed. These medicine codes are pilot samples, not a licensed file."
        action={
          demoOn ? (
            <Button
              variant="secondary"
              className="h-9"
              onClick={() => {
                if (!token) return;
                void loadShelf({ token, today })
                  .then(() => toast.success("Sample shelf loaded"))
                  .catch((error) => toast.error(errorText(error)));
              }}
            >
              Load samples
            </Button>
          ) : undefined
        }
      />
      {!shelf ? (
        <p className="text-sm">Loading the shelf…</p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white border border-border">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-primary/4 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Medicine</th>
                <th className="px-4 py-3 font-medium">Batch</th>
                <th className="px-4 py-3 font-medium">Expiry</th>
                <th className="px-4 py-3 font-medium">On hand</th>
                <th className="px-4 py-3 font-medium">Unit price</th>
                <th className="px-4 py-3 font-medium">Flag</th>
              </tr>
            </thead>
            <tbody>
              {shelf.batches.map((batch) => (
                <tr key={batch.id} className="border-t border-primary/10">
                  <td className="px-4 py-3">
                    <span className="font-bold">{batch.description}</span>
                    <span className="block text-xs text-muted-foreground">
                      {batch.code}
                    </span>
                  </td>
                  <td className="px-4 py-3">{batch.batchNumber}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatDay(batch.expiry)}
                  </td>
                  <td className="px-4 py-3">{batch.quantity}</td>
                  <td className="px-4 py-3">{nad(batch.unitPrice)}</td>
                  <td className="px-4 py-3">
                    {batch.flag === "ok"
                      ? "In date"
                      : batch.flag === "low"
                        ? "Low"
                        : batch.flag === "expiring"
                          ? "Expiring"
                          : "Expired"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form
        onSubmit={onReceive}
        className="mt-6 grid gap-3 rounded-xl bg-white p-4 border border-border sm:grid-cols-2"
      >
        <h2 className="font-bold sm:col-span-2">Receive a batch</h2>
        <Field label="Medicine">
          <select name="code" className={selectClass} required defaultValue="">
            <option value="" disabled>
              Choose
            </option>
            {(shelf?.medicines ?? []).map((item) => (
              <option key={item.code} value={item.code}>
                {item.description}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Batch number">
          <Input name="batch" className="h-9" required />
        </Field>
        <Field label="Expiry">
          <Input name="expiry" type="date" className="h-9" required />
        </Field>
        <Field label="Quantity">
          <Input
            name="quantity"
            type="number"
            min={1}
            defaultValue={1}
            className="h-9"
            required
          />
        </Field>
        <Field label="Unit price">
          <Input name="price" placeholder="25.00" className="h-9" required />
        </Field>
        <Button type="submit" disabled={busy} className="h-9 w-fit">
          Receive
        </Button>
      </form>
    </div>
  );
}
