"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Field, PageHeader, StatusPill, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText, formatDay, label, localToday } from "@/lib/format";
import { useMe } from "@/lib/session";
import { useDemoAllowed } from "@/lib/demo";

export default function OrdersPage() {
  const { token } = useMe();
  const demoOn = useDemoAllowed();
  const today = localToday();
  const orders = useQuery(api.orders.list, token ? { token } : "skip");
  const patients = useQuery(
    api.patients.list,
    token ? { token, search: "" } : "skip",
  );
  const create = useMutation(api.orders.create);
  const advance = useMutation(api.orders.advance);
  const loadOrders = useMutation(api.orders.ensureSamples);
  const [busy, setBusy] = useState(false);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    const item = String(data.get("item") ?? "");
    if (item !== "spectacles" && item !== "contacts") return;
    setBusy(true);
    try {
      await create({
        token,
        patientId: String(data.get("patientId") ?? "") as Id<"patients">,
        item,
        description: String(data.get("description") ?? ""),
        supplier: String(data.get("supplier") ?? ""),
        today,
      });
      toast.success("Order placed");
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
        eyebrow="Optometry practice"
        title="Orders"
        description="Spectacles and contact lenses that are still with the supplier, or ready for the patient to collect. Bill the eye test on a visit. These codes are pilot samples, not Namaf’s structure."
        action={
          demoOn ? (
            <Button
              variant="secondary"
              className="h-9"
              onClick={() => {
                if (!token) return;
                void loadOrders({ token, today })
                  .then(() => toast.success("Sample orders loaded"))
                  .catch((error) => toast.error(errorText(error)));
              }}
            >
              Load samples
            </Button>
          ) : undefined
        }
      />
      {orders === undefined ? (
        <p className="text-sm">Loading orders…</p>
      ) : orders.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No spectacles or contact lenses are on order yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white border border-border">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-primary/4 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Order</th>
                <th className="px-4 py-3 font-medium">Patient</th>
                <th className="px-4 py-3 font-medium">Supplier</th>
                <th className="px-4 py-3 font-medium">Ordered</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr key={order.id} className="border-t border-primary/10">
                  <td className="px-4 py-3">
                    <span className="font-bold">{order.description}</span>
                    <span className="block text-xs text-muted-foreground">
                      {label(order.item)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/patients/${order.patientId}`}
                      className="hover:text-primary"
                    >
                      {order.patientName}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{order.supplier}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatDay(order.orderedDate)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill status={order.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {order.status === "collected" ? null : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (!token) return;
                          void advance({ token, orderId: order.id })
                            .then(() =>
                              toast.success(
                                order.status === "on_order"
                                  ? "Marked ready"
                                  : "Marked collected",
                              ),
                            )
                            .catch((error) => toast.error(errorText(error)));
                        }}
                      >
                        {order.status === "on_order"
                          ? "Mark ready"
                          : "Mark collected"}
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form
        onSubmit={onCreate}
        className="mt-6 grid gap-3 rounded-xl bg-white p-4 border border-border sm:grid-cols-2"
      >
        <h2 className="font-bold sm:col-span-2">Place an order</h2>
        <Field label="Patient">
          <select
            name="patientId"
            className={selectClass}
            required
            defaultValue=""
          >
            <option value="" disabled>
              Choose
            </option>
            {(patients ?? []).map((patient) => (
              <option key={patient.id} value={patient.id}>
                {patient.lastName}, {patient.firstName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Type">
          <select name="item" className={selectClass} defaultValue="spectacles">
            <option value="spectacles">Spectacles</option>
            <option value="contacts">Contact lenses</option>
          </select>
        </Field>
        <Field label="Description">
          <Input
            name="description"
            placeholder="Progressive spectacles"
            className="h-9"
            required
          />
        </Field>
        <Field label="Supplier">
          <Input name="supplier" className="h-9" required />
        </Field>
        <Button type="submit" disabled={busy} className="h-9 w-fit">
          Place order
        </Button>
      </form>
    </div>
  );
}
