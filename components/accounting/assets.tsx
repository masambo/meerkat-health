"use client";

import { FormEvent, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Field, StatCard, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorText, formatDay, localToday, nad, parseNad } from "@/lib/format";

const PAID_FROM = [
  ["1010", "Bank"],
  ["1000", "Cash"],
  ["2000", "On account with the supplier"],
  ["2300", "A loan"],
  ["3000", "The owner paid personally"],
] as const;

export function FixedAssets({ token, admin }: { token: string; admin: boolean }) {
  const today = localToday();
  const rows = useQuery(api.ledger.assets, { token, today });
  const add = useMutation(api.ledger.addAsset);
  const dispose = useMutation(api.ledger.disposeAsset);
  const [adding, setAdding] = useState(false);
  const [disposing, setDisposing] = useState<{ id: Id<"assets">; name: string } | null>(null);
  const live = (rows ?? []).filter((row) => !row.disposed);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const cost = parseNad(String(data.get("cost") ?? ""));
    const residual = parseNad(String(data.get("residual") || "0"));
    if (cost === null || residual === null) return toast.error("Enter amounts like 25000.00.");
    try {
      await add({
        token,
        name: String(data.get("name") ?? ""),
        acquired: String(data.get("acquired") ?? ""),
        cost,
        residual,
        lifeMonths: Math.round(Number(data.get("years") ?? 0) * 12),
        paidFrom: String(data.get("paidFrom") ?? ""),
        reference: String(data.get("reference") ?? "") || undefined,
      });
      toast.success("Asset added");
      setAdding(false);
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  async function submitDisposal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disposing) return;
    const data = new FormData(event.currentTarget);
    const proceeds = parseNad(String(data.get("proceeds") || "0"));
    if (proceeds === null) return toast.error("Enter what it was sold for, or 0.");
    try {
      await dispose({ token, assetId: disposing.id, date: String(data.get("date") ?? ""), proceeds });
      toast.success("Disposal recorded");
      setDisposing(null);
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard title="Cost of equipment in use" value={nad(live.reduce((sum, row) => sum + row.cost, 0))} />
        <StatCard title="Depreciated so far" value={nad(live.reduce((sum, row) => sum + row.depreciated, 0))} />
        <StatCard title="Book value" value={nad(live.reduce((sum, row) => sum + row.bookValue, 0))} hint={`${nad(live.reduce((sum, row) => sum + row.monthly, 0))} a month`} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-[13px] text-muted-foreground">
          Dental chairs, X-ray units, computers and furniture. Depreciation is straight-line and posts itself at each month end. Tax wear-and-tear allowances may
          differ; your accountant adjusts for them in the return.
        </p>
        {admin ? (
          <Button onClick={() => setAdding(true)}>
            <Plus /> Add equipment
          </Button>
        ) : null}
      </div>
      <div className="overflow-hidden rounded-xl border bg-white">
        <table className="w-full text-[13px]">
          <thead className="bg-muted/40 text-xs text-muted-foreground">
            <tr className="text-left">
              <th className="px-4 py-2 font-normal">Asset</th>
              <th className="py-2 font-normal">Bought</th>
              <th className="py-2 text-right font-normal">Cost</th>
              <th className="py-2 text-right font-normal">Depreciated</th>
              <th className="py-2 text-right font-normal">Book value</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows?.length ? (
              rows.map((row) => (
                <tr key={row._id} className={row.disposed ? "opacity-60" : ""}>
                  <td className="px-4 py-2">
                    <span className="font-bold">{row.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {row.lifeMonths / 12} years
                      {row.residual ? ` · ${nad(row.residual)} at the end` : ""}
                      {row.disposed ? ` · disposed of ${formatDay(row.disposed)} for ${nad(row.proceeds ?? 0)}` : ""}
                    </span>
                  </td>
                  <td className="py-2">{formatDay(row.acquired, "short")}</td>
                  <td className="py-2 text-right tabular-nums">{nad(row.cost)}</td>
                  <td className="py-2 text-right tabular-nums">{nad(row.depreciated)}</td>
                  <td className="py-2 text-right tabular-nums">{nad(row.bookValue)}</td>
                  <td className="px-4 py-2 text-right">
                    {admin && !row.disposed ? (
                      <Button size="sm" variant="ghost" onClick={() => setDisposing({ id: row._id, name: row.name })}>
                        Sold or scrapped
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  No equipment recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          <form onSubmit={submit} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Add equipment</DialogTitle>
              <DialogDescription>Record it once at cost. Depreciation follows automatically.</DialogDescription>
            </DialogHeader>
            <Field label="What it is">
              <Input name="name" required placeholder="Dental chair, Sirona C8" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date bought">
                <Input name="acquired" type="date" defaultValue={today} required />
              </Field>
              <Field label="Cost excl. VAT (N$)">
                <Input name="cost" inputMode="decimal" required />
              </Field>
              <Field label="Useful life (years)">
                <Input name="years" inputMode="decimal" defaultValue="5" required />
              </Field>
              <Field label="Worth at the end (N$)">
                <Input name="residual" inputMode="decimal" defaultValue="0" />
              </Field>
              <Field label="Paid from">
                <select name="paidFrom" className={selectClass} defaultValue="1010">
                  {PAID_FROM.map(([code, label]) => (
                    <option key={code} value={code}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Invoice number">
                <Input name="reference" />
              </Field>
            </div>
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button type="button" variant="outline" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button type="submit">Add</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={disposing !== null} onOpenChange={(next) => (next ? null : setDisposing(null))}>
        <DialogContent>
          <form onSubmit={submitDisposal} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>{disposing?.name}: sold or scrapped</DialogTitle>
              <DialogDescription>The profit or loss against book value goes to the income statement. Money received goes to the bank.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date">
                <Input name="date" type="date" defaultValue={today} required />
              </Field>
              <Field label="Sold for (N$)">
                <Input name="proceeds" inputMode="decimal" defaultValue="0" />
              </Field>
            </div>
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button type="button" variant="outline" onClick={() => setDisposing(null)}>
                Cancel
              </Button>
              <Button type="submit">Record</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
