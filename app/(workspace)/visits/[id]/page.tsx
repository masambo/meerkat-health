"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Field, PageHeader, StatusPill, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorText, formatDay, localToday, nad, parseNad } from "@/lib/format";
import { useMe } from "@/lib/session";
import { ClinicalPanel } from "@/components/clinical/panel";
import { DispensePanel } from "@/components/visits/dispense";
import { CustomFieldsCard } from "@/components/custom/fields";

type DiagnosisOption = { code: string; description: string };

function DiagnosisFields({
  options,
  primary,
  secondary,
  onPrimary,
  onSecondary,
}: {
  options: DiagnosisOption[];
  primary: string;
  secondary: string[];
  onPrimary: (value: string) => void;
  onSecondary: (value: string[]) => void;
}) {
  const remaining = options.filter(
    ({ code }) => code !== primary && !secondary.includes(code),
  );
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Primary ICD-10">
        <select
          className={selectClass}
          value={primary}
          onChange={(event) => onPrimary(event.target.value)}
          required
        >
          <option value="">Choose diagnosis</option>
          {primary && !options.some(({ code }) => code === primary) && (
            <option>{primary}</option>
          )}
          {options
            .filter(({ code }) => !secondary.includes(code))
            .map(({ code, description }) => (
              <option key={code} value={code}>
                {code} · {description}
              </option>
            ))}
        </select>
      </Field>
      <div className="grid content-start gap-2">
        <Field label={`Secondary diagnoses (${secondary.length}/9)`}>
          <select
            className={selectClass}
            value=""
            disabled={!primary || !remaining.length || secondary.length >= 9}
            onChange={(event) =>
              onSecondary([...secondary, event.target.value])
            }
          >
            <option value="">Add diagnosis</option>
            {remaining.map(({ code, description }) => (
              <option key={code} value={code}>
                {code} · {description}
              </option>
            ))}
          </select>
        </Field>
        <ol className="flex flex-wrap gap-1">
          {secondary.map((code) => (
            <li key={code}>
              <button
                type="button"
                className="rounded-md bg-secondary px-2 py-1 text-xs text-primary"
                aria-label={`Remove secondary diagnosis ${code}`}
                onClick={() =>
                  onSecondary(secondary.filter((value) => value !== code))
                }
              >
                {code} ×
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export default function VisitPage() {
  const params = useParams<{ id: string }>();
  const visitId = params.id as Id<"visits">;
  const router = useRouter();
  const { token } = useMe();
  const visit = useQuery(api.visits.get, token ? { token, visitId } : "skip");
  const addItem = useMutation(api.visits.addItem);
  const updateDiagnoses = useMutation(api.visits.updateDiagnoses);
  const removeItem = useMutation(api.visits.removeItem);
  const saveNotes = useMutation(api.visits.saveNotes);
  const prepare = useMutation(api.claims.prepare);
  const issueCash = useMutation(api.invoices.issueCash);
  const [tariff, setTariff] = useState("");
  const [icd, setIcd] = useState("");
  const [secondary, setSecondary] = useState<string[]>([]);
  const [editing, setEditing] = useState<{
    id: Id<"visitItems">;
    primary: string;
    secondary: string[];
  } | null>(null);
  const [quantity, setQuantity] = useState("1");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);

  if (visit === undefined) return <p className="text-sm">Loading the visit…</p>;
  if (!visit?.patient || !visit.doctor || !token)
    return <p className="text-sm">Visit not found.</p>;

  const selected = visit.tariffs.find((item) => item.code === tariff);

  function chooseTariff(code: string) {
    setTariff(code);
    const match = visit?.tariffs.find((item) => item.code === code);
    if (match) setAmount((match.price / 100).toFixed(2));
  }

  async function onAdd(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    const cents = parseNad(amount);
    const qty = Number(quantity);
    if (cents === null) {
      toast.error("Enter an amount like 450.00");
      return;
    }
    setBusy(true);
    try {
      await addItem({
        token,
        visitId,
        tariffCode: tariff,
        icd10: icd,
        secondaryIcd10: secondary,
        quantity: qty,
        amount: cents * qty,
      });
      toast.success("Service added");
      setSecondary([]);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function runChecks() {
    if (!token) return;
    setBusy(true);
    try {
      const result = await prepare({ token, visitId, today: localToday() });
      toast.success(
        result.errors ? "Checks found items to fix" : "Checks passed",
      );
      router.push(`/claims/${result.claimId}`);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow={formatDay(visit.visit.date)}
        title={`${visit.patient.firstName} ${visit.patient.lastName}`}
        description={`${visit.doctor.name} · ${visit.doctor.qualification} · ${visit.visit.billing === "cash" ? "Cash visit" : (visit.coverage?.fund ?? "Medical aid")}`}
        action={
          visit.claim ? (
            <StatusPill status={visit.claim.status} />
          ) : (
            <StatusPill status={visit.visit.status} />
          )
        }
      />
      <p className="mb-4 max-w-3xl text-sm leading-6 text-muted-foreground">
        Tariff and ICD-10 lists in this pilot are samples, not Namaf’s licensed
        coding structure. A person approves every claim.
      </p>
      {!visit.hasBillingConsent ? (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          Billing consent is missing. Record it on the patient before preparing
          a claim.
        </p>
      ) : null}
      <div className="overflow-x-auto rounded-xl bg-white border border-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-primary/4 text-xs tracking-wide text-muted-foreground uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Tariff</th>
              <th className="px-4 py-3 font-medium">ICD-10</th>
              <th className="px-4 py-3 font-medium">Qty</th>
              <th className="px-4 py-3 font-medium">Amount</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {visit.items.map((item) => (
              <tr key={item._id} className="border-t border-primary/10">
                <td className="px-4 py-3">
                  <span className="font-bold">{item.tariffCode}</span>
                  <span className="block text-xs text-muted-foreground">
                    {item.description}
                  </span>
                </td>
                <td className="px-4 py-3">
                  {item.icd10}
                  <span className="block text-xs text-muted-foreground">
                    {item.icdDescription}
                  </span>
                  {Boolean(item.secondaryIcd10?.length) && (
                    <span className="block text-xs">
                      Secondary · {item.secondaryIcd10?.join(", ")}
                    </span>
                  )}
                  {!visit.locked && (
                    <button
                      type="button"
                      className="mt-1 text-xs font-medium text-primary hover:underline"
                      onClick={() =>
                        setEditing({
                          id: item._id,
                          primary: item.icd10,
                          secondary: item.secondaryIcd10 ?? [],
                        })
                      }
                    >
                      Edit diagnoses
                    </button>
                  )}
                </td>
                <td className="px-4 py-3">{item.quantity}</td>
                <td className="px-4 py-3">{nad(item.amount)}</td>
                <td className="px-4 py-3 text-right">
                  {visit.locked ? null : (
                    <button
                      className="text-sm text-red-700"
                      onClick={() =>
                        void removeItem({ token, itemId: item._id })
                          .then(() => {
                            if (editing?.id === item._id) setEditing(null);
                          })
                          .catch((error) => toast.error(errorText(error)))
                      }
                    >
                      Remove
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing &&
        !visit.locked &&
        visit.items.some((item) => item._id === editing.id) && (
          <form
            className="mt-4 grid gap-3 rounded-xl border border-border bg-white p-4"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              try {
                await updateDiagnoses({
                  token,
                  itemId: editing.id,
                  icd10: editing.primary,
                  secondaryIcd10: editing.secondary,
                });
                setEditing(null);
                toast.success("Diagnoses saved");
              } catch (error) {
                toast.error(errorText(error));
              } finally {
                setBusy(false);
              }
            }}
          >
            <h2 className="font-bold">
              Edit diagnoses ·{" "}
              {visit.items.find((item) => item._id === editing.id)?.tariffCode}
            </h2>
            <DiagnosisFields
              options={visit.diagnoses}
              primary={editing.primary}
              secondary={editing.secondary}
              onPrimary={(primary) => setEditing({ ...editing, primary })}
              onSecondary={(secondary) => setEditing({ ...editing, secondary })}
            />
            <div className="flex gap-2">
              <Button disabled={busy}>Save diagnoses</Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditing(null)}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
      {visit.locked ? (
        <p className="mt-4 text-sm text-muted-foreground">
          This visit is locked because the claim has been sent.
        </p>
      ) : visit.tariffs.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          No sample services match {visit.doctor.qualification}. Load the sample
          list from this workplace’s own page.
        </p>
      ) : (
        <form
          onSubmit={onAdd}
          className="mt-4 grid gap-3 rounded-xl bg-white p-4 border border-border lg:grid-cols-4"
        >
          <Field label="Tariff">
            <select
              className={selectClass}
              value={tariff}
              onChange={(event) => chooseTariff(event.target.value)}
              required
            >
              <option value="">Choose</option>
              {visit.tariffs.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.code} · {item.description}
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
          <Field
            label="Unit price"
            hint={
              selected ? `Practice price ${nad(selected.price)}` : undefined
            }
          >
            <Input
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="h-9"
            />
          </Field>
          <div className="lg:col-span-4">
            <DiagnosisFields
              options={visit.diagnoses}
              primary={icd}
              secondary={secondary}
              onPrimary={setIcd}
              onSecondary={setSecondary}
            />
          </div>
          <Button
            type="submit"
            disabled={busy}
            className="h-9 lg:col-span-4 w-fit"
          >
            Add service
          </Button>
        </form>
      )}
      <DispensePanel
        token={token}
        visitId={visitId}
        cash={visit.visit.billing === "cash"}
        locked={visit.locked}
        available={visit.stock.available}
        used={visit.stock.used}
        defaultIcd10={visit.items[0]?.icd10}
      />
      {visit.customFields.length ? (
        <div className="mt-6">
          <CustomFieldsCard
            token={token}
            title="Visit details"
            fields={visit.customFields.map((field) => ({ key: field.key, label: field.label, type: field.type, options: field.options, required: field.required }))}
            values={visit.visit.custom}
            target={{ visitId }}
            readOnly={visit.locked}
          />
        </div>
      ) : null}
      <ClinicalPanel
        token={token}
        visitId={visitId}
        patientId={visit.patient._id}
        tariffs={visit.tariffs}
        visitDate={visit.visit.date}
        diagnosis={visit.items[0] ? `${visit.items[0].icd10} ${visit.items[0].icdDescription}`.trim() : undefined}
      />
      <div className="mt-6" />
      <Field
        label="Visit note"
        hint="Kept in the practice. It is not sent to the fund."
      >
        <Textarea
          className="mt-3 bg-white"
          defaultValue={visit.visit.notes ?? ""}
          onBlur={(event) => {
            if (!visit.locked)
              void saveNotes({ token, visitId, notes: event.target.value });
          }}
        />
      </Field>
      <div className="mt-4 flex flex-wrap gap-2">
        {visit.visit.billing === "medical_aid" ? (
          <Button
           
            disabled={busy || visit.locked}
            onClick={() => void runChecks()}
          >
            Run claim checks
          </Button>
        ) : (
          <Button
           
            disabled={busy}
            onClick={() =>
              void issueCash({
                token,
                visitId,
                today: localToday(),
                dueDate: localToday(),
              })
                .then(() => {
                  toast.success("Cash invoice issued");
                  router.push("/invoices");
                })
                .catch((error) => toast.error(errorText(error)))
            }
          >
            Issue cash invoice
          </Button>
        )}
        {visit.claim ? (
          <Button variant="secondary" asChild>
            <Link href={`/claims/${visit.claim.id}`}>
              Open {visit.claim.reference}
            </Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
