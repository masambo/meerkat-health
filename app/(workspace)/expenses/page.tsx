"use client";

import { FormEvent, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { Plus, ReceiptText, TriangleAlert, Truck } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Doc, Id } from "@/convex/_generated/dataModel";
import { OtherSelect } from "@/components/custom/other-select";
import { Empty, Field, PageHeader, StatCard, StatusPill, selectClass } from "@/components/bits";
import { Method, MethodSelect } from "@/components/finance/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { addDays, errorText, formatDay, localToday, METHOD_LABEL, nad, parseNad } from "@/lib/format";
import { useMe } from "@/lib/session";

export default function ExpensesPage() {
  const { token } = useMe();
  return (
    <div>
      <PageHeader
        eyebrow="Money out"
        title="Expenses and suppliers"
        description="Supplier bills, petty cash and running costs, with the VAT you can claim back."
      />
      {token ? (
        <Tabs defaultValue="bills">
          <TabsList>
            <TabsTrigger value="bills">Bills and expenses</TabsTrigger>
            <TabsTrigger value="suppliers">Suppliers</TabsTrigger>
          </TabsList>
          <TabsContent value="bills" className="mt-4">
            <Bills token={token} />
          </TabsContent>
          <TabsContent value="suppliers" className="mt-4">
            <Suppliers token={token} />
          </TabsContent>
        </Tabs>
      ) : null}
    </div>
  );
}

function Bills({ token }: { token: string }) {
  const expenses = useQuery(api.finance.expenses, { token });
  const suppliers = useQuery(api.inventory.suppliers, { token });
  const payExpense = useMutation(api.finance.payExpense);
  const voidExpense = useMutation(api.finance.voidExpense);
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<Doc<"expenses"> | null>(null);
  const [filter, setFilter] = useState<"unpaid" | "paid" | "all">("unpaid");
  const today = localToday();
  const unpaid = expenses?.filter((row) => row.status === "unpaid") ?? [];
  const late = unpaid.filter((row) => row.dueDate && row.dueDate < today);
  const month = today.slice(0, 7);
  const thisMonth = expenses?.filter((row) => row.status !== "void" && row.date.startsWith(month)) ?? [];
  const shown = (expenses ?? []).filter((row) => (filter === "all" ? row.status !== "void" : row.status === filter));

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard title="Unpaid bills" value={nad(unpaid.reduce((sum, row) => sum + row.amount, 0))} hint={`${unpaid.length} bills`} Icon={ReceiptText} />
        <StatCard title="Overdue to suppliers" value={nad(late.reduce((sum, row) => sum + row.amount, 0))} hint={`${late.length} bills`} Icon={TriangleAlert} tone={late.length ? "warn" : "default"} />
        <StatCard title="Spent this month" value={nad(thisMonth.reduce((sum, row) => sum + row.amount, 0))} hint={`VAT ${nad(thisMonth.reduce((sum, row) => sum + row.vat, 0))}`} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(["unpaid", "paid", "all"] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full border px-3 py-1 text-xs ${filter === key ? "border-primary bg-primary text-primary-foreground" : "bg-white hover:bg-muted"}`}
          >
            {key === "unpaid" ? "Unpaid" : key === "paid" ? "Paid" : "All"}
          </button>
        ))}
        <Button className="ml-auto" onClick={() => setAdding(true)}>
          <Plus /> Record a bill or expense
        </Button>
      </div>
      {expenses === undefined ? (
        <p className="text-sm">Loading…</p>
      ) : shown.length === 0 ? (
        <Empty title="Nothing here" detail="Record supplier invoices, rent, salaries, utilities and petty cash so the books and VAT are complete." />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full text-left text-[13px] tabular-nums">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Paid to</th>
                <th className="px-4 py-2.5">Category</th>
                <th className="px-4 py-2.5">Their reference</th>
                <th className="px-4 py-2.5 text-right">VAT</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const overdue = row.status === "unpaid" && row.dueDate && row.dueDate < today;
                return (
                  <tr key={row._id} className="border-b last:border-0">
                    <td className="px-4 py-2 whitespace-nowrap">{formatDay(row.date, "short")}</td>
                    <td className="px-4 py-2 font-bold">{row.payee}</td>
                    <td className="px-4 py-2 text-muted-foreground">{row.category}</td>
                    <td className="px-4 py-2 text-muted-foreground">{row.reference}</td>
                    <td className="px-4 py-2 text-right">{row.vat ? nad(row.vat) : "—"}</td>
                    <td className="px-4 py-2 text-right font-bold">{nad(row.amount)}</td>
                    <td className="px-4 py-2">
                      {row.status === "paid" ? (
                        <span className="text-xs text-muted-foreground">
                          Paid {row.paidOn ? formatDay(row.paidOn, "short") : ""} · {METHOD_LABEL[row.method ?? "eft"]}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-2">
                          <StatusPill status={overdue ? "overdue" : row.status} />
                          {row.dueDate ? <span className="text-xs text-muted-foreground">due {formatDay(row.dueDate, "short")}</span> : null}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      {row.status === "unpaid" ? (
                        <Button size="sm" onClick={() => setPaying(row)}>
                          Pay
                        </Button>
                      ) : null}
                      {!row.cashUpId ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-muted-foreground"
                          onClick={() => {
                            if (!window.confirm(`Void this ${nad(row.amount)} entry for ${row.payee}?`)) return;
                            void voidExpense({ token, expenseId: row._id })
                              .then(() => toast.success("Voided"))
                              .catch((error) => toast.error(errorText(error)));
                          }}
                        >
                          Void
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <ExpenseDialog token={token} open={adding} suppliers={suppliers ?? []} onClose={() => setAdding(false)} />
      <PayBillDialog
        bill={paying}
        onClose={() => setPaying(null)}
        onPay={(method, date) =>
          paying &&
          void payExpense({ token, expenseId: paying._id, method, date })
            .then(() => {
              toast.success("Bill paid");
              setPaying(null);
            })
            .catch((error) => toast.error(errorText(error)))
        }
      />
    </div>
  );
}

function ExpenseDialog({
  token,
  open,
  suppliers,
  onClose,
}: {
  token: string;
  open: boolean;
  suppliers: { _id: Id<"suppliers">; name: string; paymentTermsDays: number; vatNumber?: string }[];
  onClose: () => void;
}) {
  const save = useMutation(api.finance.saveExpense);
  const today = localToday();
  const [supplierId, setSupplierId] = useState("");
  const [payee, setPayee] = useState("");
  const accounts = useQuery(api.ledger.categories, { token });
  const addAccount = useMutation(api.ledger.saveAccount);
  const [category, setCategory] = useState<string>("Rent");
  const [date, setDate] = useState(today);
  const [dueDate, setDueDate] = useState(addDays(today, 30));
  const [reference, setReference] = useState("");
  const [amount, setAmount] = useState("");
  const [vat, setVat] = useState("");
  const [vatTouched, setVatTouched] = useState(false);
  const [paidNow, setPaidNow] = useState(false);
  const [method, setMethod] = useState<Method>("eft");
  const [busy, setBusy] = useState(false);
  const gross = parseNad(amount);
  const suggestedVat = gross !== null ? Math.round((gross * 15) / 115) : null;
  const vatValue = vatTouched ? vat : suggestedVat !== null ? (suggestedVat / 100).toFixed(2) : "";

  function chooseSupplier(id: string) {
    setSupplierId(id);
    const supplier = suppliers.find((row) => row._id === id);
    if (supplier) {
      setPayee(supplier.name);
      setDueDate(addDays(date, supplier.paymentTermsDays));
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const vatCents = parseNad(vatValue || "0");
    if (gross === null) return toast.error("Enter the total, VAT included.");
    if (vatCents === null) return toast.error("Enter the VAT, or 0.");
    setBusy(true);
    try {
      const names = (accounts ?? []).map((account) => account.name);
      if (category.trim() && !names.some((name) => name.toLowerCase() === category.trim().toLowerCase())) {
        await addAccount({ token, name: category.trim(), type: "expense", category: true, active: true });
      }
      await save({
        token,
        supplierId: supplierId ? (supplierId as Id<"suppliers">) : undefined,
        payee,
        category,
        date,
        dueDate: paidNow ? undefined : dueDate,
        reference: reference || undefined,
        amount: gross,
        vat: vatCents,
        paid: paidNow ? { method, date } : undefined,
      });
      toast.success(paidNow ? "Expense recorded" : "Bill recorded");
      setAmount("");
      setReference("");
      setVatTouched(false);
      onClose();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Record a bill or expense</DialogTitle>
            <DialogDescription>Keep the supplier&apos;s tax invoice. You need it to claim the VAT back.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Supplier">
              <select className={selectClass} value={supplierId} onChange={(event) => chooseSupplier(event.target.value)}>
                <option value="">Not a listed supplier</option>
                {suppliers.map((supplier) => (
                  <option key={supplier._id} value={supplier._id}>
                    {supplier.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Paid to">
              <Input value={payee} onChange={(event) => setPayee(event.target.value)} required placeholder="NamPower, landlord…" />
            </Field>
            <Field label="Category">
              <OtherSelect
                ariaLabel="Category"
                options={(accounts ?? []).map((account) => account.name)}
                value={category}
                onChange={setCategory}
                placeholder="New expense account, e.g. Security"
              />
            </Field>
            <Field label="Their invoice number">
              <Input value={reference} onChange={(event) => setReference(event.target.value)} />
            </Field>
            <Field label="Invoice date">
              <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} required />
            </Field>
            <Field label="Total incl. VAT (N$)">
              <Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required />
            </Field>
            <Field label="VAT in the total (N$)" hint="Worked out at 15%. Set 0 for no VAT, for example salaries or bank charges.">
              <Input
                inputMode="decimal"
                value={vatValue}
                onChange={(event) => {
                  setVatTouched(true);
                  setVat(event.target.value);
                }}
              />
            </Field>
            {!paidNow ? (
              <Field label="Due">
                <Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
              </Field>
            ) : (
              <Field label="Paid by">
                <MethodSelect value={method} onChange={setMethod} />
              </Field>
            )}
          </div>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" className="size-4 accent-primary" checked={paidNow} onChange={(event) => setPaidNow(event.target.checked)} />
            Already paid (petty cash, debit order, card)
          </label>
          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PayBillDialog({ bill, onClose, onPay }: { bill: Doc<"expenses"> | null; onClose: () => void; onPay: (method: Method, date: string) => void }) {
  const [method, setMethod] = useState<Method>("eft");
  const [date, setDate] = useState(localToday());
  return (
    <Dialog open={bill !== null} onOpenChange={(next) => (next ? null : onClose())}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Pay {bill?.payee}</DialogTitle>
          <DialogDescription>
            {bill ? nad(bill.amount) : ""}
            {bill?.reference ? ` · ${bill.reference}` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Paid by">
            <MethodSelect value={method} onChange={setMethod} />
          </Field>
          <Field label="Date paid">
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
        </div>
        <div className="flex justify-end gap-2 border-t pt-4">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onPay(method, date)}>Mark paid</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type SupplierRow = Doc<"suppliers"> & { owing: number };

function Suppliers({ token }: { token: string }) {
  const suppliers = useQuery(api.inventory.suppliers, { token });
  const save = useMutation(api.inventory.saveSupplier);
  const [editing, setEditing] = useState<SupplierRow | "new" | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "");
    try {
      await save({
        token,
        supplierId: editing && editing !== "new" ? editing._id : undefined,
        name: text("name"),
        contact: text("contact"),
        phone: text("phone"),
        email: text("email"),
        vatNumber: text("vatNumber"),
        accountNumber: text("accountNumber"),
        paymentTermsDays: Number(text("terms") || "30"),
        active: data.get("active") === "on",
      });
      toast.success("Supplier saved");
      setEditing(null);
    } catch (error) {
      toast.error(errorText(error));
    }
  }
  const current = editing && editing !== "new" ? editing : null;

  return (
    <div className="grid gap-4">
      <div className="flex justify-end">
        <Button onClick={() => setEditing("new")}>
          <Truck /> Add supplier
        </Button>
      </div>
      {suppliers === undefined ? (
        <p className="text-sm">Loading…</p>
      ) : suppliers.length === 0 ? (
        <Empty title="No suppliers yet" detail="Add your wholesalers, labs and service providers to order stock and track what you owe." />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="px-4 py-2.5">Supplier</th>
                <th className="px-4 py-2.5">Contact</th>
                <th className="px-4 py-2.5">Your account</th>
                <th className="px-4 py-2.5">Terms</th>
                <th className="px-4 py-2.5 text-right">You owe</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {suppliers.map((supplier) => (
                <tr key={supplier._id} className={`border-b last:border-0 ${supplier.active ? "" : "opacity-50"}`}>
                  <td className="px-4 py-2 font-bold">
                    {supplier.name}
                    {supplier.vatNumber ? <span className="block text-xs font-normal text-muted-foreground">VAT {supplier.vatNumber}</span> : null}
                  </td>
                  <td className="px-4 py-2">
                    {supplier.contact}
                    <span className="block text-xs text-muted-foreground">{[supplier.phone, supplier.email].filter(Boolean).join(" · ")}</span>
                  </td>
                  <td className="px-4 py-2 text-muted-foreground">{supplier.accountNumber}</td>
                  <td className="px-4 py-2">{supplier.paymentTermsDays} days</td>
                  <td className="px-4 py-2 text-right font-bold tabular-nums">{supplier.owing ? nad(supplier.owing) : "—"}</td>
                  <td className="px-4 py-2 text-right">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(supplier)}>
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={editing !== null} onOpenChange={(next) => (next ? null : setEditing(null))}>
        <DialogContent className="sm:max-w-lg">
          <form key={current?._id ?? "new"} onSubmit={submit} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>{current ? current.name : "New supplier"}</DialogTitle>
              <DialogDescription>Used for purchase orders, bills and what you owe.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <Field label="Name">
                  <Input name="name" required defaultValue={current?.name} />
                </Field>
              </div>
              <Field label="Contact person">
                <Input name="contact" defaultValue={current?.contact} />
              </Field>
              <Field label="Phone">
                <Input name="phone" defaultValue={current?.phone} />
              </Field>
              <Field label="Email for orders">
                <Input name="email" type="email" defaultValue={current?.email} />
              </Field>
              <Field label="Their VAT number">
                <Input name="vatNumber" defaultValue={current?.vatNumber} />
              </Field>
              <Field label="Your account number with them">
                <Input name="accountNumber" defaultValue={current?.accountNumber} />
              </Field>
              <Field label="Payment terms (days)">
                <Input name="terms" inputMode="numeric" defaultValue={String(current?.paymentTermsDays ?? 30)} />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-[13px]">
              <input type="checkbox" name="active" className="size-4 accent-primary" defaultChecked={current?.active ?? true} />
              Active
            </label>
            <div className="flex justify-end gap-2 border-t pt-4">
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit">Save supplier</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
