"use client";

import { FormEvent, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Field, PageHeader, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText, formatDay, localToday, nad } from "@/lib/format";
import { useMe } from "@/lib/session";

export default function DispensePage() {
  const { token } = useMe();
  const today = localToday();
  const router = useRouter();
  const patients = useQuery(api.patients.list, token ? { token } : "skip");
  const shelf = useQuery(api.stock.list, token ? { token, today } : "skip");
  const dispense = useMutation(api.stock.dispense);
  const prepare = useMutation(api.claims.prepare);
  const [batchId, setBatchId] = useState("");
  const [billing, setBilling] = useState<"cash" | "medical_aid">("cash");
  const [quantity, setQuantity] = useState("1");
  const [busy, setBusy] = useState(false);

  const available = (shelf?.batches ?? []).filter(
    (batch) => batch.flag !== "expired" && batch.quantity > 0,
  );
  const selected = available.find((batch) => batch.id === batchId);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !selected) return;
    const data = new FormData(event.currentTarget);
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > selected.quantity) {
      toast.error(`Enter a quantity from 1 to ${selected.quantity}.`);
      return;
    }
    setBusy(true);
    try {
      const result = await dispense({
        token,
        patientId: String(data.get("patient")) as Id<"patients">,
        batchId: selected.id,
        quantity: qty,
        billing,
        icd10:
          billing === "medical_aid"
            ? String(data.get("icd10") ?? "")
            : undefined,
        today,
      });
      if (result.billing === "medical_aid") {
        const claim = await prepare({ token, visitId: result.visitId, today });
        toast.success(
          claim.errors
            ? "Dispensed. The claim still needs a fix."
            : "Dispensed and checked",
        );
        router.push(`/claims/${claim.claimId}`);
        return;
      }
      toast.success("Dispensed. Cash invoice issued.");
      router.push("/invoices");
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
        title="Dispense"
        description="Take from the earliest usable batch. Cash raises an invoice. Medical aid starts a claim with the medicine code, not a consultation tariff."
      />
      <form
        onSubmit={onSubmit}
        className="grid max-w-xl gap-4 rounded-xl bg-white p-5 border border-border"
      >
        <Field label="Patient">
          <select
            name="patient"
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
        <Field
          label="Batch"
          hint={
            selected
              ? `${selected.quantity} on hand · ${nad(selected.unitPrice)} each · expires ${formatDay(selected.expiry)}`
              : "Expired batches are hidden."
          }
        >
          <select
            className={selectClass}
            required
            value={batchId}
            onChange={(event) => setBatchId(event.target.value)}
          >
            <option value="">Choose</option>
            {available.map((batch) => (
              <option key={batch.id} value={batch.id}>
                {batch.description} · {batch.batchNumber}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Quantity">
          <Input
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
            className="h-9"
          />
        </Field>
        <Field label="How the patient pays">
          <select
            className={selectClass}
            value={billing}
            onChange={(event) =>
              setBilling(
                event.target.value === "medical_aid" ? "medical_aid" : "cash",
              )
            }
          >
            <option value="cash">Cash, invoice today</option>
            <option value="medical_aid">Medical aid</option>
          </select>
        </Field>
        {billing === "medical_aid" ? (
          <Field label="ICD-10">
            <select
              name="icd10"
              className={selectClass}
              required
              defaultValue=""
            >
              <option value="" disabled>
                Choose
              </option>
              {(shelf?.diagnoses ?? []).map((item) => (
                <option key={item.code} value={item.code}>
                  {item.code} · {item.description}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        <p className="text-sm text-muted-foreground">
          {selected
            ? `Amount ${nad(selected.unitPrice * (Number(quantity) || 0))}`
            : "Choose a batch to see the amount."}
        </p>
        <Button
          type="submit"
          disabled={busy || !selected}
          className="h-10 w-fit"
        >
          Dispense
        </Button>
      </form>
    </div>
  );
}
