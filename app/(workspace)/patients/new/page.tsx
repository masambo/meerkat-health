"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { FieldInputs } from "@/components/custom/fields";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Field, PageHeader, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FUNDS } from "@/convex/lib/reference";
import { errorText, localToday } from "@/lib/format";
import { useMe } from "@/lib/session";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CreditCard,
  ShieldCheck,
  UserRound,
} from "lucide-react";

export default function NewPatientPage() {
  const { token } = useMe();
  const router = useRouter();
  const create = useMutation(api.patients.create);
  const [cash, setCash] = useState(false);
  const [billingConsent, setBillingConsent] = useState(false);
  const [smsConsent, setSmsConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const extraFields = useQuery(api.custom.fields, token ? { token, entity: "patient" } : "skip");
  const [extra, setExtra] = useState<Record<string, string>>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    try {
      const id = await create({
        token,
        firstName: String(data.get("firstName") ?? ""),
        lastName: String(data.get("lastName") ?? ""),
        idNumber: String(data.get("idNumber") ?? ""),
        dateOfBirth: String(data.get("dateOfBirth") ?? ""),
        gender: String(data.get("gender") ?? ""),
        phone: String(data.get("phone") ?? ""),
        email: String(data.get("email") ?? ""),
        address: String(data.get("address") ?? ""),
        cashPatient: cash,
        billingConsent,
        smsConsent,
        fund: String(data.get("fund") ?? ""),
        memberNumber: String(data.get("memberNumber") ?? ""),
        dependantCode: String(data.get("dependantCode") ?? ""),
        mainMemberName: String(data.get("mainMemberName") ?? ""),
        today: localToday(),
        custom: extra,
      });
      toast.success("Patient registered");
      router.push(`/patients/${id}`);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-4xl">
      <PageHeader
        eyebrow="Register"
        title="A new face at your practice"
        description="Start with the essentials. You can update cover and consent on the patient record any time."
        action={
          <Button variant="outline" asChild>
            <Link href="/patients">
              <ArrowLeft />
              Patient register
            </Link>
          </Button>
        }
      />
      <form onSubmit={onSubmit} className="grid gap-5">
        <section className="rounded-xl border border-border bg-white p-5 sm:p-7">
          <div className="mb-6 flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-xl bg-secondary text-primary">
              <UserRound className="size-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold">Personal details</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                The details that help you know and reach your patient.
              </p>
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="First name">
              <Input
                name="firstName"
                autoComplete="given-name"
                required
                className="h-10"
              />
            </Field>
            <Field label="Last name">
              <Input
                name="lastName"
                autoComplete="family-name"
                required
                className="h-10"
              />
            </Field>
            <Field label="ID number">
              <Input
                name="idNumber"
                inputMode="numeric"
                required
                className="h-10"
              />
            </Field>
            <Field label="Date of birth">
              <Input
                name="dateOfBirth"
                type="date"
                max={localToday()}
                autoComplete="bday"
                required
                className="h-10"
              />
            </Field>
            <Field label="Gender">
              <select
                name="gender"
                className={selectClass}
                defaultValue="Female"
              >
                <option>Female</option>
                <option>Male</option>
                <option>Unspecified</option>
              </select>
            </Field>
            <Field label="Phone">
              <Input
                name="phone"
                type="tel"
                autoComplete="tel"
                required
                className="h-10"
                placeholder="+264"
              />
            </Field>
            <Field label="Email (optional)">
              <Input
                name="email"
                type="email"
                autoComplete="email"
                className="h-10"
              />
            </Field>
            <Field label="Address (optional)">
              <Input
                name="address"
                autoComplete="street-address"
                className="h-10"
              />
            </Field>
          </div>
        </section>
        <section className="rounded-xl border border-border bg-white p-5 sm:p-7">
          <div className="mb-6 flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-xl bg-secondary text-primary">
              <CreditCard className="size-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold">Medical cover</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Use the details on the patient’s medical aid card.
              </p>
            </div>
          </div>
          <label className="mb-5 flex items-center gap-3 rounded-lg bg-muted p-3 text-xs">
            <input
              type="checkbox"
              checked={cash}
              onChange={(event) => setCash(event.target.checked)}
            />
            This patient pays cash and has no medical aid on file
          </label>
          {cash ? null : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Fund">
                <select
                  name="fund"
                  className={selectClass}
                  defaultValue="Namibia Medical Care"
                >
                  {FUNDS.map((fund) => (
                    <option key={fund.fund} value={fund.fund}>
                      {fund.short}
                      {fund.pilot ? " · pilot" : ""}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Member number">
                <Input name="memberNumber" className="h-10" />
              </Field>
              <Field label="Dependant code" hint="00 is the main member.">
                <Input name="dependantCode" className="h-10" placeholder="00" />
              </Field>
              <Field label="Main member name">
                <Input name="mainMemberName" className="h-10" />
              </Field>
            </div>
          )}
        </section>
        <section className="space-y-4 rounded-xl border border-border bg-white p-5 sm:p-7">
          <div className="mb-5 flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-xl bg-secondary text-primary">
              <ShieldCheck className="size-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold">Patient consent</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Record the permissions your patient has given.
              </p>
            </div>
          </div>
          <label className="flex items-start gap-3 text-xs leading-6">
            <input
              type="checkbox"
              checked={billingConsent}
              onChange={(event) => setBillingConsent(event.target.checked)}
              className="mt-1"
            />
            The patient consents to treatment and to billing their medical aid
            or themselves.
          </label>
          <label className="flex items-start gap-3 text-xs leading-6">
            <input
              type="checkbox"
              checked={smsConsent}
              onChange={(event) => setSmsConsent(event.target.checked)}
              className="mt-1"
            />
            The patient agrees to SMS balance reminders. Messages will not
            include clinical details.
          </label>
        </section>
        {extraFields?.length ? (
          <section className="rounded-xl border border-border bg-white p-5">
            <h2 className="mb-3 text-sm font-bold">Additional details</h2>
            <FieldInputs
              fields={extraFields.map((field) => ({ key: field.key, label: field.label, type: field.type, options: field.options, required: field.required }))}
              values={extra}
              onChange={setExtra}
            />
          </section>
        ) : null}
        <div className="flex items-center justify-end gap-3">
          <Button variant="outline" asChild>
            <Link href="/patients">Cancel</Link>
          </Button>
          <Button type="submit" disabled={busy}>
            <Check />
            {busy ? "Saving…" : "Save patient"}
          </Button>
        </div>
      </form>
    </div>
  );
}
