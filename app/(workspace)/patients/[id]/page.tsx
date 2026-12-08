"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import {
  Empty,
  Field,
  LoadingState,
  PageHeader,
  StatusPill,
  selectClass,
} from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FUNDS, CONSENT_BILLING, CONSENT_SMS } from "@/convex/lib/reference";
import { errorText, formatDay, formatWhen, localToday, nad } from "@/lib/format";
import { useMe } from "@/lib/session";
import { ClinicalHistory } from "@/components/clinical/history";
import { CustomFieldsCard } from "@/components/custom/fields";
import { ArrowLeft, CalendarClock, FileText } from "lucide-react";

export default function PatientDetailPage() {
  const params = useParams<{ id: string }>();
  const patientId = params.id as Id<"patients">;
  const { token, me } = useMe();
  const canEdit =
    me?.user.role === "practice_admin" || me?.user.role === "secretary";
  const detail = useQuery(
    api.patients.get,
    token ? { token, patientId } : "skip",
  );
  const upcoming = useQuery(
    api.diary.forPatient,
    token ? { token, patientId, today: localToday() } : "skip",
  );
  const extraFields = useQuery(
    api.custom.fields,
    token && me && me.user.role !== "platform_admin" ? { token, entity: "patient" } : "skip",
  );
  const addCoverage = useMutation(api.patients.addCoverage);
  const recordConsent = useMutation(api.patients.recordConsent);
  const uploadUrl = useMutation(api.patients.generateUploadUrl);
  const attach = useMutation(api.patients.attachFile);
  const [busy, setBusy] = useState(false);

  if (detail === undefined)
    return <LoadingState label="Opening the patient record…" />;
  if (!detail?.patient || !token)
    return (
      <Empty
        title="Patient not found"
        detail="This record is unavailable. Return to the patient register to find another patient."
      />
    );
  const { patient } = detail;
  const activeCover = detail.coverages.find((coverage) => coverage.active);

  async function onCoverage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    setBusy(true);
    try {
      await addCoverage({
        token: token!,
        patientId,
        fund: String(data.get("fund") ?? ""),
        memberNumber: String(data.get("memberNumber") ?? ""),
        dependantCode: String(data.get("dependantCode") ?? ""),
        mainMemberName: String(data.get("mainMemberName") ?? ""),
      });
      toast.success("Medical aid updated");
      formElement.reset();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function upload(file: File, kind: "id" | "card") {
    try {
      const url = await uploadUrl({ token: token! });
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!response.ok) throw new Error("The file could not be stored.");
      const body = (await response.json()) as { storageId: Id<"_storage"> };
      await attach({
        token: token!,
        patientId,
        storageId: body.storageId,
        kind,
        coverageId: kind === "card" ? activeCover?._id : undefined,
      });
      toast.success(kind === "id" ? "ID stored" : "Card stored");
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Patient"
        title={`${patient.firstName} ${patient.lastName}`}
        description={`${patient.idNumber} · ${patient.phone}${patient.address ? ` · ${patient.address}` : ""}`}
        action={
          <>
            <Button variant="outline" asChild>
              <Link href="/patients">
                <ArrowLeft />
                Register
              </Link>
            </Button>
            {canEdit ? (
              <Button variant="outline" asChild>
                <Link href={`/debtors/${patientId}`}>
                  <FileText />
                  Statement
                </Link>
              </Button>
            ) : null}
            {me?.practice?.kind !== "pharmacy" ? (
              <Button asChild>
                <Link href="/diary">
                  <CalendarClock />
                  Book appointment
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      {upcoming?.length ? (
        <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-primary/20 bg-primary/8 px-4 py-2.5 text-[13px]">
          <span className="flex items-center gap-1.5 font-bold text-primary">
            <CalendarClock className="size-4" />
            Upcoming
          </span>
          {upcoming.slice(0, 3).map((item) => (
            <span key={item.id}>
              {formatDay(item.date, "short")} at {item.start} with {item.doctorName}
              {item.reason ? ` · ${item.reason}` : ""}
            </span>
          ))}
        </div>
      ) : null}
      {token && extraFields?.length ? (
        <div className="mb-4">
          <CustomFieldsCard
            token={token}
            fields={extraFields.map((field) => ({ key: field.key, label: field.label, type: field.type, options: field.options, required: field.required }))}
            values={detail.patient.custom}
            target={{ patientId }}
            readOnly={!canEdit && me?.user.role !== "doctor"}
          />
        </div>
      ) : null}
      <Tabs defaultValue="cover">
        <TabsList>
          <TabsTrigger value="cover">Medical aid</TabsTrigger>
          <TabsTrigger value="visits">Visits</TabsTrigger>
          {me?.user.role !== "platform_admin" ? <TabsTrigger value="clinical">Clinical</TabsTrigger> : null}
          <TabsTrigger value="money">Invoices</TabsTrigger>
          <TabsTrigger value="consent">Consent</TabsTrigger>
        </TabsList>
        <TabsContent value="cover" className="mt-4 grid gap-4">
          {detail.coverages.map((coverage) => (
            <div
              key={coverage._id}
              className="rounded-xl bg-white p-4 border border-border"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold">{coverage.fund}</p>
                <span className="text-xs font-bold text-muted-foreground">
                  {coverage.active ? "Active" : "Previous"}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {coverage.administrator} · {coverage.memberNumber} · dependant{" "}
                {coverage.dependantCode}
              </p>
              <p className="text-sm">Main member: {coverage.mainMemberName}</p>
              {coverage.cardUrl ? (
                <a
                  href={coverage.cardUrl}
                  className="mt-2 inline-block text-sm font-bold text-primary"
                  target="_blank"
                  rel="noreferrer"
                >
                  View card scan
                </a>
              ) : null}
            </div>
          ))}
          {canEdit ? (
            <form
              onSubmit={onCoverage}
              className="grid gap-4 rounded-xl border border-border bg-white p-5 sm:grid-cols-2"
            >
              <h2 className="mb-1 text-sm font-bold sm:col-span-2">
                Update medical cover
              </h2>
              <Field label="Fund">
                <select
                  name="fund"
                  className={selectClass}
                  defaultValue={FUNDS[0].fund}
                >
                  {FUNDS.map((fund) => (
                    <option key={fund.fund}>{fund.fund}</option>
                  ))}
                </select>
              </Field>
              <Field label="Member number">
                <Input name="memberNumber" required className="h-10" />
              </Field>
              <Field label="Dependant code">
                <Input
                  name="dependantCode"
                  required
                  placeholder="00"
                  className="h-10"
                />
              </Field>
              <Field label="Main member">
                <Input name="mainMemberName" required className="h-10" />
              </Field>
              <Button
                type="submit"
                disabled={busy}
                className="h-10 sm:col-span-2 w-fit"
              >
                Save as the active cover
              </Button>
            </form>
          ) : null}
          <div className="flex flex-wrap gap-3 text-sm">
            {canEdit ? (
              <>
                <label className="cursor-pointer rounded-lg bg-white px-3 py-2 border border-border">
                  Upload ID
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void upload(file, "id");
                    }}
                  />
                </label>
                <label className="cursor-pointer rounded-lg bg-white px-3 py-2 border border-border">
                  Upload medical aid card
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void upload(file, "card");
                    }}
                  />
                </label>
              </>
            ) : null}
            {detail.idFileUrl ? (
              <a
                href={detail.idFileUrl}
                className="self-center font-bold text-primary"
                target="_blank"
                rel="noreferrer"
              >
                View ID
              </a>
            ) : null}
          </div>
        </TabsContent>
        <TabsContent value="visits" className="mt-4 grid">
          {detail.visits.map((visit) => (
            <Link
              key={visit._id}
              href={`/visits/${visit._id}`}
              className="flex items-center justify-between row-item bg-white px-4 py-3"
            >
              <span>
                <span className="font-bold">{formatDay(visit.date, "short")}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">
                  {visit.doctorName}
                </span>
              </span>
              <StatusPill
                status={visit.billing === "cash" ? "cash" : visit.status}
              />
            </Link>
          ))}
          {detail.visits.length === 0 ? (
            <p className="text-sm text-muted-foreground">No visits yet.</p>
          ) : null}
        </TabsContent>
        <TabsContent value="clinical" className="mt-4">
          {token ? <ClinicalHistory token={token} patientId={patientId} /> : null}
        </TabsContent>
        <TabsContent value="money" className="mt-4 grid">
          {detail.invoices.map((invoice) => (
            <div
              key={invoice._id}
              className="flex items-center justify-between row-item bg-white px-4 py-3"
            >
              <span>
                <span className="font-bold">{invoice.number}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">
                  {nad(invoice.amount)} · due {formatDay(invoice.dueDate, "short")}
                </span>
              </span>
              <StatusPill status={invoice.status} />
            </div>
          ))}
          <div>
            <h3 className="mt-4 mb-2 font-bold">Messages</h3>
            {detail.messages.length === 0 ? (
              <p className="text-sm text-muted-foreground">No SMS queued.</p>
            ) : null}
            {detail.messages.map((message) => (
              <p
                key={message._id}
                className="mb-2 rounded-xl bg-white p-3 text-sm border border-border"
              >
                <span className="font-bold">
                  {formatWhen(message.time)} · {message.status}
                </span>
                <span className="mt-1 block text-muted-foreground">
                  {message.text}
                </span>
              </p>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="consent" className="mt-4 grid gap-3">
          {detail.consents.map((consent) => (
            <div
              key={consent._id}
              className="rounded-xl bg-white p-4 text-sm border border-border"
            >
              <p className="font-bold">
                {consent.type === CONSENT_BILLING
                  ? "Treatment and billing"
                  : "SMS reminders"}
              </p>
              <p className="text-muted-foreground">
                {consent.granted ? "Granted" : "Declined"} on {formatDay(consent.date, "short")}
              </p>
            </div>
          ))}
          {canEdit ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() =>
                  void recordConsent({
                    token,
                    patientId,
                    type: CONSENT_SMS,
                    granted: patient.smsOptOut,
                    today: localToday(),
                  })
                    .then(() =>
                      toast.success(
                        patient.smsOptOut
                          ? "SMS consent recorded"
                          : "SMS opt-out recorded",
                      ),
                    )
                    .catch((error) => toast.error(errorText(error)))
                }
              >
                {patient.smsOptOut ? "Record SMS consent" : "Opt out of SMS"}
              </Button>
            </div>
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}
