"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { Boxes, CalendarX, ClipboardList, PackagePlus, Plus, ShoppingCart, Trash2, TriangleAlert } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { OtherSelect } from "@/components/custom/other-select";
import { FieldInputs } from "@/components/custom/fields";
import { Empty, Field, PageHeader, StatCard, StatusPill, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { downloadCsv } from "@/lib/csv";
import { errorText, formatDay, formatWhen, label, localToday, nad, parseNad } from "@/lib/format";
import { useMe } from "@/lib/session";

type Item = NonNullable<ReturnType<typeof useItems>>["items"][number];
function useItems(token: string) {
  return useQuery(api.inventory.items, { token, today: localToday() });
}

export default function StockPage() {
  const { token, me } = useMe();
  const billing = me?.user.role === "practice_admin" || me?.user.role === "secretary";
  return (
    <div>
      <PageHeader
        eyebrow="Inventory"
        title="Stock"
        description="Medicines, consumables and materials: what is on hand, what expires, what to reorder, and purchase orders to suppliers."
      />
      {token ? (
        <Tabs defaultValue="items">
          <TabsList>
            <TabsTrigger value="items">Items</TabsTrigger>
            {billing ? <TabsTrigger value="orders">Purchase orders</TabsTrigger> : null}
          </TabsList>
          <TabsContent value="items" className="mt-4">
            <Items token={token} billing={billing} />
          </TabsContent>
          {billing ? (
            <TabsContent value="orders" className="mt-4">
              <Orders token={token} />
            </TabsContent>
          ) : null}
        </Tabs>
      ) : null}
    </div>
  );
}

/* ---------------- Items ---------------- */

function Items({ token, billing }: { token: string; billing: boolean }) {
  const data = useItems(token);
  const linkShelf = useMutation(api.inventory.linkShelf);
  const draftReorders = useMutation(api.inventory.draftReorders);
  const [filter, setFilter] = useState<"all" | "attention">("all");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const [receiving, setReceiving] = useState<Item | null>(null);
  const [adjusting, setAdjusting] = useState<Item | null>(null);
  const [history, setHistory] = useState<Item | null>(null);

  if (data === undefined) return <p className="text-sm">Loading stock…</p>;
  const shown = data.items
    .filter((item) => filter === "all" || item.status !== "ok" || item.expired > 0)
    .filter((item) => !search.trim() || `${item.name} ${item.code} ${item.category}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="grid gap-4">
      {data.unlinked > 0 && billing ? (
        <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
          <span>{data.unlinked} batches on the pharmacy shelf are not in the stock list yet.</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void linkShelf({ token })
                .then((count) => toast.success(`${count} batches added to stock`))
                .catch((error) => toast.error(errorText(error)))
            }
          >
            Add them
          </Button>
        </div>
      ) : null}
      <div className="grid min-w-0 gap-3 sm:grid-cols-4">
        <StatCard title="Stock value at cost" value={nad(data.totals.value)} Icon={Boxes} />
        <StatCard title="To reorder" value={data.totals.low} hint="At or below reorder level" Icon={ShoppingCart} tone={data.totals.low ? "warn" : "default"} />
        <StatCard title="Expiring in 90 days" value={data.totals.expiring} hint="Items with short-dated batches" Icon={TriangleAlert} tone={data.totals.expiring ? "warn" : "default"} />
        <StatCard title="Expired on the shelf" value={data.totals.expired} hint="Write these off" Icon={CalendarX} tone={data.totals.expired ? "warn" : "default"} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "attention"] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full border px-3 py-1 text-xs ${filter === key ? "border-primary bg-primary text-primary-foreground" : "bg-white hover:bg-muted"}`}
          >
            {key === "all" ? `All items (${data.items.length})` : "Needs attention"}
          </button>
        ))}
        <Input className="w-56" placeholder="Search items" value={search} onChange={(event) => setSearch(event.target.value)} />
        <div className="ml-auto flex gap-2">
          <Button
            variant="outline"
            onClick={() =>
              downloadCsv(`stock-${localToday()}.csv`, [
                ["Item", "Code", "Category", "Unit", "On hand", "Reorder level", "Unit cost", "Value at cost", "Selling price", "Next expiry"],
                ...data.items.map((item) => [
                  item.name,
                  item.code,
                  item.category,
                  item.unit,
                  item.onHand,
                  item.reorderLevel,
                  (item.lastCost / 100).toFixed(2),
                  (item.value / 100).toFixed(2),
                  (item.sellPrice / 100).toFixed(2),
                  item.nextExpiry ?? "",
                ]),
              ])
            }
          >
            Stock sheet
          </Button>
          {billing ? (
            <>
              <Button
                variant="outline"
                onClick={() =>
                  void draftReorders({ token, today: localToday() })
                    .then((result) =>
                      result.orders.length
                        ? toast.success(`Drafted ${result.orders.join(", ")}. Check them under Purchase orders.`)
                        : toast.info(result.skipped ? `${result.skipped} low items have no supplier set.` : "Nothing needs reordering."),
                    )
                    .catch((error) => toast.error(errorText(error)))
                }
              >
                <ShoppingCart /> Draft reorders
              </Button>
              <Button onClick={() => setEditing("new")}>
                <Plus /> Add item
              </Button>
            </>
          ) : null}
        </div>
      </div>
      {shown.length === 0 ? (
        <Empty title="No stock items" detail="Add the medicines, consumables and materials you keep, with a reorder level for each." />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full text-left text-[13px] tabular-nums">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="px-4 py-2.5">Item</th>
                <th className="px-4 py-2.5 text-right">On hand</th>
                <th className="px-4 py-2.5 text-right">Reorder at</th>
                <th className="px-4 py-2.5">Next expiry</th>
                <th className="px-4 py-2.5 text-right">Cost</th>
                <th className="px-4 py-2.5 text-right">Price</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {shown.map((item) => (
                <tr key={item.id} className={`border-b last:border-0 ${item.active ? "" : "opacity-50"}`}>
                  <td className="px-4 py-2">
                    <button type="button" className="text-left font-bold hover:underline" onClick={() => setHistory(item)}>
                      {item.name}
                    </button>
                    <span className="block text-xs text-muted-foreground">
                      {[item.code, item.category, item.supplier].filter(Boolean).join(" · ")}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right font-bold">
                    {item.onHand} <span className="font-normal text-muted-foreground">{item.unit}</span>
                    {item.expired ? <span className="block text-xs font-normal text-red-700">+{item.expired} expired</span> : null}
                  </td>
                  <td className="px-4 py-2 text-right text-muted-foreground">{item.reorderLevel}</td>
                  <td className="px-4 py-2">{item.nextExpiry ? formatDay(item.nextExpiry, "short") : "—"}</td>
                  <td className="px-4 py-2 text-right">{item.lastCost ? nad(item.lastCost) : "—"}</td>
                  <td className="px-4 py-2 text-right">{nad(item.sellPrice)}</td>
                  <td className="px-4 py-2">
                    <StatusPill status={item.status} />
                  </td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    {billing ? (
                      <Button size="sm" variant="ghost" onClick={() => setReceiving(item)}>
                        Receive
                      </Button>
                    ) : null}
                    <Button size="sm" variant="ghost" onClick={() => setAdjusting(item)} disabled={!item.batches.length}>
                      Adjust
                    </Button>
                    {billing ? (
                      <Button size="sm" variant="ghost" onClick={() => setEditing(item)}>
                        Edit
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ItemDialog token={token} editing={editing} onClose={() => setEditing(null)} />
      <ReceiveDialog token={token} item={receiving} onClose={() => setReceiving(null)} />
      <AdjustDialog token={token} item={adjusting} onClose={() => setAdjusting(null)} />
      <HistoryDialog token={token} item={history} onClose={() => setHistory(null)} />
    </div>
  );
}

function ItemDialog({ token, editing, onClose }: { token: string; editing: Item | "new" | null; onClose: () => void }) {
  const save = useMutation(api.inventory.saveItem);
  const suppliers = useQuery(api.inventory.suppliers, editing ? { token } : "skip");
  const current = editing && editing !== "new" ? editing : null;
  const categories = useQuery(api.inventory.categories, editing ? { token } : "skip");
  const extraFields = useQuery(api.custom.fields, editing ? { token, entity: "stock_item" } : "skip");
  const [category, setCategory] = useState("");
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const key = editing === null ? null : (current?.id ?? "new");
  if (key !== openedFor) {
    setOpenedFor(key);
    setCategory(current?.category ?? "Medicine");
    setExtra(current?.custom ?? {});
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "");
    const price = parseNad(text("sellPrice") || "0");
    if (price === null) return toast.error("Enter the selling price, for example 45.00.");
    try {
      await save({
        token,
        itemId: current?.id,
        name: text("name"),
        code: text("code"),
        category,
        unit: text("unit"),
        reorderLevel: Number(text("reorderLevel") || "0"),
        reorderQuantity: Number(text("reorderQuantity") || "0"),
        sellPrice: price,
        vatable: data.get("vatable") === "on",
        tracksExpiry: data.get("tracksExpiry") === "on",
        supplierId: text("supplierId") ? (text("supplierId") as Id<"suppliers">) : undefined,
        active: data.get("active") === "on",
        custom: extraFields?.length ? extra : undefined,
      });
      toast.success("Item saved");
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <Dialog open={editing !== null} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <form key={current?.id ?? "new"} onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{current ? current.name : "New stock item"}</DialogTitle>
            <DialogDescription>Receive the first delivery after saving.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Field label="Name">
                <Input name="name" required defaultValue={current?.name} placeholder="Lidocaine 2% cartridges" />
              </Field>
            </div>
            <Field label="Code (NAPPI or your own)">
              <Input name="code" defaultValue={current?.code} />
            </Field>
            <Field label="Category">
              <OtherSelect
                ariaLabel="Category"
                options={categories ?? [category]}
                value={category}
                onChange={setCategory}
                placeholder="New category"
              />
            </Field>
            <Field label="Unit">
              <Input name="unit" defaultValue={current?.unit ?? "each"} placeholder="each, box, tablet, ml" />
            </Field>
            <Field label="Selling price incl. VAT (N$)" hint="Leave 0 for items used in the practice and not sold.">
              <Input name="sellPrice" inputMode="decimal" defaultValue={current ? (current.sellPrice / 100).toFixed(2) : ""} />
            </Field>
            <Field label="Reorder when at or below">
              <Input name="reorderLevel" inputMode="numeric" defaultValue={String(current?.reorderLevel ?? 10)} />
            </Field>
            <Field label="Order this many">
              <Input name="reorderQuantity" inputMode="numeric" defaultValue={String(current?.reorderQuantity ?? 50)} />
            </Field>
            <div className="col-span-2">
              <Field label="Usual supplier">
                <select name="supplierId" className={selectClass} defaultValue={current?.supplierId ?? ""}>
                  <option value="">None</option>
                  {suppliers?.map((supplier) => (
                    <option key={supplier._id} value={supplier._id}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          </div>
          {extraFields?.length ? (
            <FieldInputs
              fields={extraFields.map((field) => ({ key: field.key, label: field.label, type: field.type, options: field.options, required: field.required }))}
              values={extra}
              onChange={setExtra}
            />
          ) : null}
          <div className="grid gap-2 text-[13px]">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="tracksExpiry" className="size-4 accent-primary" defaultChecked={current?.tracksExpiry ?? true} />
              Track batch numbers and expiry dates
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="vatable" className="size-4 accent-primary" defaultChecked={current?.vatable ?? true} />
              VAT applies to this item
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="active" className="size-4 accent-primary" defaultChecked={current?.active ?? true} />
              Active
            </label>
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Save item</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ReceiveDialog({ token, item, onClose }: { token: string; item: Item | null; onClose: () => void }) {
  const receive = useMutation(api.inventory.receive);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item) return;
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "");
    const cost = parseNad(text("unitCost"));
    if (cost === null) return toast.error("Enter the unit cost, for example 12.50.");
    try {
      await receive({
        token,
        itemId: item.id,
        quantity: Number(text("quantity")),
        unitCost: cost,
        batchNumber: text("batchNumber") || undefined,
        expiry: text("expiry") || undefined,
        date: text("date"),
        reference: text("reference") || undefined,
      });
      toast.success(`${text("quantity")} ${item.unit} of ${item.name} received`);
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    }
  }
  return (
    <Dialog open={item !== null} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="sm:max-w-md">
        <form key={item?.id} onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Receive {item?.name}</DialogTitle>
            <DialogDescription>For deliveries against an order, receive them on the purchase order instead, so the supplier bill is booked too.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Quantity (${item?.unit})`}>
              <Input name="quantity" inputMode="numeric" required />
            </Field>
            <Field label="Unit cost excl. VAT (N$)">
              <Input name="unitCost" inputMode="decimal" required defaultValue={item?.lastCost ? (item.lastCost / 100).toFixed(2) : ""} />
            </Field>
            <Field label="Batch number">
              <Input name="batchNumber" />
            </Field>
            <Field label="Expiry">
              <Input name="expiry" type="date" required={item?.tracksExpiry} />
            </Field>
            <Field label="Date received">
              <Input name="date" type="date" defaultValue={localToday()} required />
            </Field>
            <Field label="Delivery note or reference">
              <Input name="reference" />
            </Field>
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">
              <PackagePlus /> Receive
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AdjustDialog({ token, item, onClose }: { token: string; item: Item | null; onClose: () => void }) {
  const adjust = useMutation(api.inventory.adjust);
  const [kind, setKind] = useState<"use" | "write_off" | "count" | "return">("use");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "");
    try {
      const change = await adjust({
        token,
        batchId: text("batchId") as Id<"stockBatches">,
        kind,
        quantity: Number(text("quantity")),
        date: localToday(),
        note: text("note") || undefined,
      });
      toast.success(`Stock ${change > 0 ? "increased" : "reduced"} by ${Math.abs(change)}`);
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    }
  }
  return (
    <Dialog open={item !== null} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="sm:max-w-md">
        <form key={item?.id} onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Adjust {item?.name}</DialogTitle>
            <DialogDescription>Every change is kept in the item&apos;s history with your name.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["use", "Used in practice"],
                ["write_off", "Write off"],
                ["return", "Return to supplier"],
                ["count", "Stock count"],
              ] as const
            ).map(([key, text]) => (
              <button
                key={key}
                type="button"
                onClick={() => setKind(key)}
                className={`rounded-md border px-3 py-1.5 text-[13px] ${kind === key ? "border-primary bg-primary text-primary-foreground" : "bg-white hover:bg-muted"}`}
              >
                {text}
              </button>
            ))}
          </div>
          <Field label="Batch">
            <select name="batchId" className={selectClass} required>
              {item?.batches.map((batch) => (
                <option key={batch.id} value={batch.id}>
                  {batch.batchNumber} · {batch.quantity} left{batch.expiry ? ` · expires ${formatDay(batch.expiry, "short")}` : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label={kind === "count" ? "Quantity counted on the shelf" : "Quantity"}>
            <Input name="quantity" inputMode="numeric" required />
          </Field>
          <Field label={kind === "write_off" ? "Reason (expired, damaged, broken cold chain…)" : kind === "count" ? "Why it differs" : "Note"}>
            <Input name="note" required={kind === "write_off" || kind === "count"} />
          </Field>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Save adjustment</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function HistoryDialog({ token, item, onClose }: { token: string; item: Item | null; onClose: () => void }) {
  const moves = useQuery(api.inventory.moves, item ? { token, itemId: item.id } : "skip");
  return (
    <Dialog open={item !== null} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item?.name}</DialogTitle>
          <DialogDescription>
            {item?.onHand} {item?.unit} on hand · value {nad(item?.value ?? 0)} at cost
          </DialogDescription>
        </DialogHeader>
        {item?.batches.length ? (
          <div className="flex flex-wrap gap-1.5 text-xs">
            {item.batches.map((batch) => (
              <span key={batch.id} className="rounded border px-2 py-1">
                {batch.batchNumber} · {batch.quantity}
                {batch.expiry ? ` · ${formatDay(batch.expiry, "short")}` : ""}
              </span>
            ))}
          </div>
        ) : null}
        <div className="max-h-[50svh] overflow-y-auto">
          {moves === undefined ? (
            <p className="text-sm">Loading…</p>
          ) : moves.length === 0 ? (
            <p className="text-sm text-muted-foreground">No movements yet.</p>
          ) : (
            <table className="w-full text-left text-[13px] tabular-nums">
              <tbody>
                {moves.map((move) => (
                  <tr key={move._id} className="border-b last:border-0">
                    <td className="py-1.5 pr-3 whitespace-nowrap text-muted-foreground">{formatWhen(move.time)}</td>
                    <td className="py-1.5 pr-3">{label(move.kind)}</td>
                    <td className={`py-1.5 pr-3 text-right font-bold ${move.quantity < 0 ? "text-red-700" : "text-emerald-700"}`}>
                      {move.quantity > 0 ? "+" : ""}
                      {move.quantity}
                    </td>
                    <td className="py-1.5 pr-3 text-muted-foreground">{[move.reference, move.note].filter(Boolean).join(" · ")}</td>
                    <td className="py-1.5 text-muted-foreground">{move.who}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Purchase orders ---------------- */

type Order = NonNullable<ReturnType<typeof useOrders>>[number];
function useOrders(token: string) {
  return useQuery(api.inventory.orders, { token });
}

function Orders({ token }: { token: string }) {
  const orders = useOrders(token);
  const setStatus = useMutation(api.inventory.setOrderStatus);
  const [creating, setCreating] = useState(false);
  const [receiving, setReceiving] = useState<Order | null>(null);

  return (
    <div className="grid gap-4">
      <div className="flex justify-end">
        <Button onClick={() => setCreating(true)}>
          <ClipboardList /> New purchase order
        </Button>
      </div>
      {orders === undefined ? (
        <p className="text-sm">Loading…</p>
      ) : orders.length === 0 ? (
        <Empty title="No purchase orders" detail="Order from a supplier, then receive the delivery here. The stock and the supplier's bill are booked in one step." />
      ) : (
        <div className="grid gap-3">
          {orders.map((order) => (
            <article key={order.id} className="rounded-xl border bg-white">
              <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
                <span className="font-bold">{order.number}</span>
                <span className="text-[13px]">{order.supplier}</span>
                <StatusPill status={order.status} />
                <span className="text-xs text-muted-foreground">
                  {order.orderedOn ? `Ordered ${formatDay(order.orderedOn, "short")}` : "Not sent yet"}
                  {order.expectedOn ? ` · expected ${formatDay(order.expectedOn, "short")}` : ""}
                </span>
                <span className="ml-auto flex gap-1">
                  <Button size="sm" variant="ghost" asChild>
                    <Link href={`/stock/orders/${order.id}`}>Print</Link>
                  </Button>
                  {order.status === "draft" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void setStatus({ token, orderId: order.id, status: "ordered", today: localToday() })
                          .then(() => toast.success(`${order.number} marked as sent`))
                          .catch((error) => toast.error(errorText(error)))
                      }
                    >
                      Mark sent
                    </Button>
                  ) : null}
                  {["draft", "ordered", "part_received"].includes(order.status) ? (
                    <Button size="sm" onClick={() => setReceiving(order)}>
                      Receive delivery
                    </Button>
                  ) : null}
                  {["draft", "ordered"].includes(order.status) ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-muted-foreground"
                      onClick={() => {
                        if (!window.confirm(`Cancel ${order.number}?`)) return;
                        void setStatus({ token, orderId: order.id, status: "cancelled", today: localToday() })
                          .then(() => toast.success("Order cancelled"))
                          .catch((error) => toast.error(errorText(error)));
                      }}
                    >
                      Cancel
                    </Button>
                  ) : null}
                </span>
              </header>
              <table className="w-full text-[13px] tabular-nums">
                <tbody>
                  {order.lines.map((line, index) => (
                    <tr key={index} className="border-b last:border-0">
                      <td className="px-4 py-1.5">{line.name}</td>
                      <td className="px-4 py-1.5 text-right text-muted-foreground">
                        {line.received}/{line.quantity} {line.unit} received
                      </td>
                      <td className="px-4 py-1.5 text-right">{nad(line.unitCost)}</td>
                      <td className="px-4 py-1.5 text-right">{nad(line.unitCost * line.quantity)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={3} className="px-4 py-2 text-right text-muted-foreground">
                      Total excl. VAT
                    </td>
                    <td className="px-4 py-2 text-right font-bold">{nad(order.total)}</td>
                  </tr>
                </tbody>
              </table>
            </article>
          ))}
        </div>
      )}
      <NewOrderDialog token={token} open={creating} onClose={() => setCreating(false)} />
      <ReceiveOrderDialog token={token} order={receiving} onClose={() => setReceiving(null)} />
    </div>
  );
}

function NewOrderDialog({ token, open, onClose }: { token: string; open: boolean; onClose: () => void }) {
  const suppliers = useQuery(api.inventory.suppliers, open ? { token } : "skip");
  const stock = useQuery(api.inventory.items, open ? { token, today: localToday() } : "skip");
  const create = useMutation(api.inventory.createOrder);
  const [supplierId, setSupplierId] = useState("");
  const [lines, setLines] = useState<{ itemId: string; quantity: string; cost: string }[]>([{ itemId: "", quantity: "", cost: "" }]);
  const [expectedOn, setExpectedOn] = useState("");
  const items = stock?.items.filter((item) => item.active) ?? [];
  const update = (index: number, patch: Partial<(typeof lines)[number]>) => setLines((rows) => rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  const total = lines.reduce((sum, line) => sum + (parseNad(line.cost || "0") ?? 0) * (Number(line.quantity) || 0), 0);

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const chosen = lines.filter((line) => line.itemId);
      const result = await create({
        token,
        supplierId: supplierId as Id<"suppliers">,
        expectedOn: expectedOn || undefined,
        today: localToday(),
        lines: chosen.map((line) => ({
          itemId: line.itemId as Id<"stockItems">,
          quantity: Number(line.quantity),
          unitCost: parseNad(line.cost || "0") ?? -1,
        })),
      });
      toast.success(`${result.number} drafted`);
      setLines([{ itemId: "", quantity: "", cost: "" }]);
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="sm:max-w-2xl">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>New purchase order</DialogTitle>
            <DialogDescription>Saved as a draft. Print it or email it to the supplier, then mark it sent.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Supplier">
              <select className={selectClass} value={supplierId} onChange={(event) => setSupplierId(event.target.value)} required>
                <option value="">{suppliers?.length === 0 ? "Add a supplier under Expenses first" : "Choose"}</option>
                {suppliers?.filter((supplier) => supplier.active).map((supplier) => (
                  <option key={supplier._id} value={supplier._id}>
                    {supplier.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Expected delivery">
              <Input type="date" value={expectedOn} onChange={(event) => setExpectedOn(event.target.value)} />
            </Field>
          </div>
          <div className="grid gap-2">
            <div className="grid grid-cols-[1fr_5rem_7rem_2rem] gap-2 text-xs text-muted-foreground">
              <span>Item</span>
              <span>Qty</span>
              <span>Unit cost (N$)</span>
              <span />
            </div>
            {lines.map((line, index) => (
              <div key={index} className="grid grid-cols-[1fr_5rem_7rem_2rem] items-center gap-2">
                <select
                  className={selectClass}
                  aria-label="Item"
                  value={line.itemId}
                  onChange={(event) => {
                    const item = items.find((row) => row.id === event.target.value);
                    update(index, {
                      itemId: event.target.value,
                      quantity: line.quantity || String(item?.reorderQuantity || ""),
                      cost: line.cost || (item?.lastCost ? (item.lastCost / 100).toFixed(2) : ""),
                    });
                  }}
                >
                  <option value="">Choose an item</option>
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} · {item.onHand} on hand
                    </option>
                  ))}
                </select>
                <Input aria-label="Quantity" inputMode="numeric" value={line.quantity} onChange={(event) => update(index, { quantity: event.target.value })} />
                <Input aria-label="Unit cost" inputMode="decimal" value={line.cost} onChange={(event) => update(index, { cost: event.target.value })} />
                <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove" disabled={lines.length === 1} onClick={() => setLines((rows) => rows.filter((_, at) => at !== index))}>
                  <Trash2 />
                </Button>
              </div>
            ))}
            <div className="flex items-center justify-between">
              <Button type="button" variant="outline" size="sm" onClick={() => setLines((rows) => [...rows, { itemId: "", quantity: "", cost: "" }])}>
                <Plus /> Add line
              </Button>
              <span className="text-[13px]">
                Total excl. VAT <b className="tabular-nums">{nad(total)}</b>
              </span>
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">Save draft</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ReceiveOrderDialog({ token, order, onClose }: { token: string; order: Order | null; onClose: () => void }) {
  const receive = useMutation(api.inventory.receiveOrder);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!order) return;
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "");
    try {
      const result = await receive({
        token,
        orderId: order.id,
        date: text("date"),
        supplierInvoice: text("supplierInvoice") || undefined,
        createBill: data.get("createBill") === "on",
        lines: order.lines.map((line, index) => ({
          index,
          quantity: Number(text(`qty-${index}`) || "0"),
          unitCost: parseNad(text(`cost-${index}`) || "0") ?? -1,
          batchNumber: text(`batch-${index}`) || undefined,
          expiry: text(`expiry-${index}`) || undefined,
        })),
      });
      toast.success(`${result.complete ? "Order complete" : "Part delivery received"} · ${nad(result.total)}${result.expenseId ? " booked as a bill" : ""}`);
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    }
  }
  return (
    <Dialog open={order !== null} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="sm:max-w-3xl">
        <form key={order?.id} onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Receive {order?.number}</DialogTitle>
            <DialogDescription>{order?.supplier}. Enter what actually arrived. Anything short stays open on the order.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <div className="grid grid-cols-[1fr_4.5rem_6rem_7rem_9rem] gap-2 text-xs text-muted-foreground">
              <span>Item</span>
              <span>Qty</span>
              <span>Unit cost</span>
              <span>Batch</span>
              <span>Expiry</span>
            </div>
            {order?.lines.map((line, index) => {
              const left = line.quantity - line.received;
              return (
                <div key={index} className="grid grid-cols-[1fr_4.5rem_6rem_7rem_9rem] items-center gap-2">
                  <span className="text-[13px]">
                    {line.name}
                    <span className="block text-xs text-muted-foreground">{left} still to come</span>
                  </span>
                  <Input name={`qty-${index}`} inputMode="numeric" defaultValue={left > 0 ? String(left) : "0"} aria-label={`${line.name} quantity`} />
                  <Input name={`cost-${index}`} inputMode="decimal" defaultValue={(line.unitCost / 100).toFixed(2)} aria-label={`${line.name} cost`} />
                  <Input name={`batch-${index}`} aria-label={`${line.name} batch`} />
                  <Input name={`expiry-${index}`} type="date" aria-label={`${line.name} expiry`} required={line.tracksExpiry && left > 0} />
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date received">
              <Input name="date" type="date" defaultValue={localToday()} required />
            </Field>
            <Field label="Supplier's invoice number">
              <Input name="supplierInvoice" />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" name="createBill" className="size-4 accent-primary" defaultChecked />
            Book the supplier&apos;s bill (with VAT) under Expenses
          </label>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">
              <PackagePlus /> Receive into stock
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
