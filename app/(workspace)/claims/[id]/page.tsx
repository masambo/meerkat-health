"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useAction, useConvex, useMutation, useQuery } from "convex/react";
import { FormEvent, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  CircleX,
  Download,
  Pencil,
  Printer,
  Receipt,
  Sparkles,
  Wallet,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Field, PageHeader, StatusPill, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  addDays,
  errorText,
  formatDay,
  formatWhen,
  localToday,
  nad,
  parseNad,
} from "@/lib/format";
import { useMe } from "@/lib/session";

export default function ClaimDetailPage() {
  const params = useParams<{ id: string }>();
  const claimId = params.id as Id<"claims">;
  const { token, me } = useMe();
  const convex = useConvex();
  const detail = useQuery(api.claims.get, token ? { token, claimId } : "skip");
  const channels = useQuery(api.claims.channels, token ? { token } : "skip");
  const reasons = useQuery(api.claims.reasons, token ? { token } : "skip");
  const markReady = useMutation(api.claims.markReady);
  const markSubmitted = useMutation(api.claims.markSubmitted);
  const reject = useMutation(api.claims.reject);
  const writeOff = useMutation(api.claims.writeOff);
  const addNote = useMutation(api.claims.addNote);
  const recordPayment = useMutation(api.payments.record);
  const issueShortfall = useMutation(api.invoices.issueShortfall);
  const explain = useAction(api.ai.explain);
  const [channel, setChannel] = useState("portal");
  const [explanation, setExplanation] = useState<{
    source: string;
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<
    "payment" | "rejection" | "writeoff" | null
  >(null);
  const canBill =
    me?.user.role === "practice_admin" || me?.user.role === "secretary";

  if (detail === undefined)
    return <p className="text-sm">Loading the claim…</p>;
  if (
    !detail?.claim ||
    !detail.patient ||
    !detail.practice ||
    !detail.visit ||
    !token
  ) {
    return <p className="text-sm">Claim not found.</p>;
  }

  const outstanding = detail.claim.total - detail.paid;

  function downloadCsv() {
    if (
      !detail?.claim ||
      !detail.practice ||
      !detail.patient ||
      !detail.doctor ||
      !detail.visit
    )
      return;
    const header = [
      "practiceNumber",
      "providerNumber",
      "patient",
      "idNumber",
      "fund",
      "memberNumber",
      "dependantCode",
      "serviceDate",
      "tariff",
      "description",
      "icd10",
      "quantity",
      "amount",
      "reference",
    ];
    const secondaryCount = Math.max(
      0,
      ...detail.items.map((item) => item.secondaryIcd10?.length ?? 0),
    );
    for (let index = 1; index <= secondaryCount; index++)
      header.push(`secondaryIcd10${index}`);
    const rows = detail.items.map((item) => [
      detail.practice!.practiceNumber,
      detail.doctor!.providerNumber,
      `${detail.patient!.firstName} ${detail.patient!.lastName}`,
      detail.patient!.idNumber,
      detail.coverage?.fund ?? "",
      detail.coverage?.memberNumber ?? "",
      detail.coverage?.dependantCode ?? "",
      detail.visit!.date,
      item.tariffCode,
      item.description,
      item.icd10,
      String(item.quantity),
      (item.amount / 100).toFixed(2),
      detail.claim.reference,
      ...Array.from(
        { length: secondaryCount },
        (_, index) => item.secondaryIcd10?.[index] ?? "",
      ),
    ]);
    const csv = [header, ...rows]
      .map((row) =>
        row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","),
      )
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${detail.claim.reference}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }


  async function run(
    task: () => Promise<unknown>,
    success: string,
  ): Promise<boolean> {
    setBusy(true);
    try {
      await task();
      toast.success(success);
      return true;
    } catch (error) {
      toast.error(errorText(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const status = detail.claim.status;
  const serviceDate = formatDay(detail.visit.date);
  const unavailable = (channels ?? []).filter((item) => !item.available);

  return (
    <div>
      <Link
        href="/claims"
        className="no-print mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Claims
      </Link>
      <PageHeader
        eyebrow={`${detail.claim.reference} · service date ${serviceDate}`}
        title={`${detail.patient.firstName} ${detail.patient.lastName}`}
        description={`${detail.doctor?.name ?? "Unknown provider"} · ${detail.coverage ? detail.coverage.fund : "Cash"}`}
        action={
          <div className="no-print flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={downloadCsv}>
              <Download />
              CSV
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer />
              Print
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/visits/${detail.visit._id}`}>
                <Pencil />
                Edit the visit
              </Link>
            </Button>
          </div>
        }
      />

      <div className="no-print mb-5 grid overflow-hidden rounded-lg border border-border bg-white sm:grid-cols-4">
        {[
          ["Status", <StatusPill key="s" status={status} />],
          ["Claim total", nad(detail.claim.total)],
          ["Paid", nad(detail.paid)],
          [
            "Outstanding",
            <span
              key="o"
              className={outstanding > 0 ? "text-foreground" : "text-emerald-700"}
            >
              {nad(Math.max(outstanding, 0))}
            </span>,
          ],
        ].map(([name, value], index) => (
          <div
            key={String(name)}
            className={`px-4 py-3 ${index ? "border-t border-border sm:border-t-0 sm:border-l" : ""}`}
          >
            <p className="text-xs text-muted-foreground">{name}</p>
            <div className="mt-1 text-base font-bold tabular-nums">{value}</div>
          </div>
        ))}
      </div>

      {canBill ? (
        <div className="no-print mb-5 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setDialog("payment")}>
            <Wallet />
            Record a payment
          </Button>
          {outstanding > 0 ? (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void run(
                  () =>
                    issueShortfall({
                      token,
                      claimId,
                      today: localToday(),
                      dueDate: addDays(localToday(), 14),
                    }),
                  "Shortfall invoiced",
                )
              }
            >
              <Receipt />
              Invoice the shortfall
            </Button>
          ) : null}
          <Button size="sm" variant="outline" onClick={() => setDialog("rejection")}>
            <CircleX />
            Record a rejection
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDialog("writeoff")}>
            Write off
          </Button>
        </div>
      ) : null}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid gap-5">
          <section className="print-sheet overflow-hidden rounded-lg border border-border bg-white">
            <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
              <div>
                <h2 className="text-[15px] font-bold">Claim document</h2>
                <p className="text-[13px] text-muted-foreground">
                  {detail.claim.reference} · {detail.practice.name}
                </p>
              </div>
              <StatusPill status={status} />
            </div>
            <dl className="grid gap-x-6 gap-y-3 px-5 py-4 text-[13px] sm:grid-cols-2">
              {[
                ["Practice number", detail.practice.practiceNumber],
                [
                  "Provider",
                  `${detail.doctor?.name ?? ""} · ${detail.doctor?.providerNumber ?? ""}`,
                ],
                [
                  "Patient",
                  `${detail.patient.firstName} ${detail.patient.lastName} · ${detail.patient.idNumber}`,
                ],
                [
                  "Cover",
                  detail.coverage
                    ? `${detail.coverage.fund} · ${detail.coverage.memberNumber} · dependant ${detail.coverage.dependantCode}`
                    : "Cash",
                ],
                ["Service date", serviceDate],
              ].map(([name, value]) => (
                <div key={name}>
                  <dt className="text-muted-foreground">{name}</dt>
                  <dd className="mt-0.5 font-bold">{value}</dd>
                </div>
              ))}
            </dl>
            <table className="w-full text-left">
              <thead>
                <tr className="border-y border-border">
                  <th className="px-5">Tariff</th>
                  <th className="px-3">ICD-10</th>
                  <th className="px-3 text-right">Qty</th>
                  <th className="px-5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {detail.items.map((item) => (
                  <tr key={item._id} className="border-b border-border">
                    <td className="px-5">
                      <span className="font-bold">{item.tariffCode}</span>{" "}
                      {item.description}
                    </td>
                    <td className="px-3">
                      {item.icd10}
                      {Boolean(item.secondaryIcd10?.length) && (
                        <span className="block text-xs text-muted-foreground">
                          Secondary · {item.secondaryIcd10?.join(", ")}
                        </span>
                      )}
                    </td>
                    <td className="px-3 text-right">{item.quantity}</td>
                    <td className="px-5 text-right">{nad(item.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3} className="px-5 text-right text-muted-foreground">
                    Total
                  </td>
                  <td className="px-5 text-right font-bold">
                    {nad(detail.claim.total)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </section>

          <section className="no-print rounded-lg border border-border bg-white">
            <div className="border-b border-border px-5 py-4">
              <h2 className="text-[15px] font-bold">Checks and submission</h2>
            </div>
            <div className="px-5 py-4">
              {detail.checks.length === 0 ? (
                <p
                  className={`flex items-center gap-2 text-sm ${status === "ready" || status === "validated" ? "text-emerald-800" : "text-muted-foreground"}`}
                >
                  <CircleCheck className="size-4" />
                  {status === "draft"
                    ? "No stored checks yet."
                    : status === "rejected" || status === "resubmitted"
                      ? "No outstanding local findings. Review the rejection recorded in the claim history."
                      : "No outstanding local findings."}
                </p>
              ) : (
                <ul className="space-y-2">
                  {detail.checks.map((check) => (
                    <li
                      key={check._id}
                      className={`flex gap-2 rounded-md border px-3 py-2 text-[13px] ${check.severity === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}
                    >
                      <CircleAlert className="mt-0.5 size-4 shrink-0" />
                      {check.message}
                    </li>
                  ))}
                </ul>
              )}
              {canBill && (status === "validated" || status === "ready") ? (
                <Button
                  size="sm"
                  className="mt-4"
                  disabled={busy || status === "ready"}
                  onClick={() =>
                    void run(() => markReady({ token, claimId }), "Marked ready")
                  }
                >
                  {status === "ready" ? "Marked ready" : "Mark ready"}
                </Button>
              ) : null}
              {canBill && status === "ready" ? (
                <form
                  className="mt-5 grid gap-3 border-t border-border pt-5 sm:grid-cols-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const externalReference = String(
                      new FormData(event.currentTarget).get(
                        "externalReference",
                      ) ?? "",
                    );
                    void run(
                      () =>
                        markSubmitted({
                          token,
                          claimId,
                          channel,
                          externalReference,
                        }),
                      "Submission recorded",
                    );
                  }}
                >
                  <Field
                    label="How staff submitted the claim"
                    hint={
                      (channels ?? []).find((item) => item.id === channel)
                        ?.detail
                    }
                  >
                    <select
                      className={selectClass}
                      value={channel}
                      onChange={(event) => setChannel(event.target.value)}
                    >
                      {(channels ?? [])
                        .filter((item) => item.available)
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field
                    label={
                      channel === "mediswitch_external"
                        ? "MediSwitch submission reference"
                        : "External receipt (optional)"
                    }
                  >
                    <Input
                      name="externalReference"
                      key={channel}
                      maxLength={120}
                      required={channel === "mediswitch_external"}
                    />
                  </Field>
                  <div className="sm:col-span-2">
                    <Button type="submit" size="sm" disabled={busy || !channels}>
                      Record external submission
                    </Button>
                  </div>
                </form>
              ) : null}
              {unavailable.length ? (
                <details className="mt-4 text-xs text-muted-foreground">
                  <summary className="cursor-pointer select-none">
                    Direct connections not yet available ({unavailable.length})
                  </summary>
                  <ul className="mt-2 space-y-1 pl-4">
                    {unavailable.map((item) => (
                      <li key={item.id} className="list-disc">
                        {item.label}: {item.detail}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          </section>
        </div>

        <aside className="no-print grid gap-5">
          {detail.rejections.length ? (
            <section className="rounded-lg border border-red-200 bg-white">
              <div className="border-b border-red-100 bg-red-50/60 px-5 py-3">
                <h2 className="text-[15px] font-bold text-red-900">Rejection</h2>
              </div>
              <div className="divide-y divide-border">
                {detail.rejections.map((rejection) => (
                  <div key={rejection._id} className="px-5 py-4 text-[13px]">
                    <p className="font-bold">{rejection.reason}</p>
                    {rejection.administratorMessage ? (
                      <p className="mt-1 text-muted-foreground">
                        {rejection.administratorMessage}
                      </p>
                    ) : null}
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-3"
                      disabled={busy}
                      onClick={() => {
                        setBusy(true);
                        void explain({ token, rejectionId: rejection._id })
                          .then(setExplanation)
                          .catch((error) => toast.error(errorText(error)))
                          .finally(() => setBusy(false));
                      }}
                    >
                      <Sparkles />
                      Explain this rejection
                    </Button>
                  </div>
                ))}
              </div>
              {explanation ? (
                <div className="border-t border-border bg-primary/8 px-5 py-4 text-[13px]">
                  <p className="font-bold">
                    {explanation.source === "assistant"
                      ? "Assistant suggestion"
                      : "Rule-based suggestion"}
                  </p>
                  <p className="mt-2 whitespace-pre-wrap leading-6">
                    {explanation.text}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    A person must approve any change. This does not alter codes,
                    and it is not medical advice.
                  </p>
                  <Button
                    size="sm"
                    className="mt-3"
                    variant="outline"
                    onClick={() =>
                      void run(
                        () => addNote({ token, claimId, note: explanation.text }),
                        "Saved on the claim",
                      )
                    }
                  >
                    Save this note on the claim
                  </Button>
                </div>
              ) : null}
            </section>
          ) : null}

          <section className="rounded-lg border border-border bg-white">
            <div className="border-b border-border px-5 py-4">
              <h2 className="text-[15px] font-bold">History</h2>
            </div>
            <ol className="relative px-5 py-4">
              {detail.events.map((event, index) => (
                <li
                  key={event._id}
                  className="relative pb-5 pl-5 text-[13px] last:pb-0"
                >
                  {index < detail.events.length - 1 ? (
                    <span
                      className="absolute top-3 bottom-0 left-[3px] w-px bg-border"
                      aria-hidden="true"
                    />
                  ) : null}
                  <span
                    className="absolute top-1.5 left-0 size-[7px] rounded-full bg-primary"
                    aria-hidden="true"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StatusPill status={event.status} />
                    <span className="text-xs text-muted-foreground">
                      {formatWhen(event.time)}
                    </span>
                  </div>
                  <p className="mt-1.5">{event.note}</p>
                  {event.submissionChannel && (
                    <p className="mt-0.5 break-words text-xs text-muted-foreground">
                      {channels?.find(
                        (channel) => channel.id === event.submissionChannel,
                      )?.label ?? event.submissionChannel}
                      {event.externalReference &&
                        ` · Receipt ${event.externalReference}`}
                    </p>
                  )}
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {event.userName}
                  </p>
                  {canBill && event.snapshotId && (
                    <Button
                      variant="link"
                      size="sm"
                      className="h-auto px-0 py-1 text-xs"
                      disabled={busy}
                      onClick={() => {
                        const snapshotId = event.snapshotId;
                        if (!snapshotId) return;
                        void run(async () => {
                          const payload = await convex.query(
                            api.claims.submissionSnapshot,
                            { token, claimId, snapshotId },
                          );
                          const url = URL.createObjectURL(
                            new Blob([payload], { type: "application/json" }),
                          );
                          const link = document.createElement("a");
                          link.href = url;
                          link.download = `${detail.claim.reference}-${event._id}.json`;
                          link.click();
                          setTimeout(() => URL.revokeObjectURL(url), 1000);
                        }, "Submission record downloaded");
                      }}
                    >
                      <Download />
                      Download submission JSON
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>

      <Dialog
        open={dialog === "payment"}
        onOpenChange={(open) => setDialog(open ? "payment" : null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record a payment</DialogTitle>
            <DialogDescription>
              {detail.claim.reference} · outstanding{" "}
              {nad(Math.max(outstanding, 0))}
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const amount = parseNad(String(data.get("amount") ?? ""));
              if (amount === null) {
                toast.error("Enter an amount like 450.00");
                return;
              }
              void run(
                () =>
                  recordPayment({
                    token,
                    patientId: detail.patient!._id,
                    claimId,
                    amount,
                    date: String(data.get("date") ?? localToday()),
                    source: String(data.get("source")) as
                      | "medical_aid"
                      | "patient"
                      | "payrun",
                    payrunReference: String(data.get("payrun") ?? ""),
                  }),
                "Payment recorded",
              ).then((ok) => ok && setDialog(null));
            }}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Amount (N$)">
                <Input
                  name="amount"
                  placeholder={(Math.max(outstanding, 0) / 100).toFixed(2)}
                  required
                />
              </Field>
              <Field label="Date">
                <Input name="date" type="date" defaultValue={localToday()} />
              </Field>
            </div>
            <Field label="Source">
              <select
                name="source"
                className={selectClass}
                defaultValue="medical_aid"
              >
                <option value="medical_aid">Medical aid</option>
                <option value="payrun">Payrun</option>
                <option value="patient">Patient</option>
              </select>
            </Field>
            <Field label="Payrun reference (optional)">
              <Input name="payrun" />
            </Field>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialog(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                Save payment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialog === "rejection"}
        onOpenChange={(open) => setDialog(open ? "rejection" : null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record a rejection</DialogTitle>
            <DialogDescription>
              Copy the reason the administrator gave for {detail.claim.reference}.
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void run(
                () =>
                  reject({
                    token,
                    claimId,
                    reason: String(data.get("reason") ?? ""),
                    administratorMessage: String(data.get("message") ?? ""),
                  }),
                "Rejection recorded",
              ).then((ok) => ok && setDialog(null));
            }}
          >
            <Field label="Reason">
              <select name="reason" className={selectClass}>
                {(reasons ?? []).map((reason) => (
                  <option key={reason}>{reason}</option>
                ))}
              </select>
            </Field>
            <Field label="Administrator message">
              <Textarea name="message" />
            </Field>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialog(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={busy}>
                Save rejection
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={dialog === "writeoff"}
        onOpenChange={(open) => setDialog(open ? "writeoff" : null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Write off {detail.claim.reference}</DialogTitle>
            <DialogDescription>
              The outstanding {nad(Math.max(outstanding, 0))} will no longer be
              followed up.
            </DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void run(
                () =>
                  writeOff({
                    token,
                    claimId,
                    note: String(data.get("note") ?? ""),
                  }),
                "Claim written off",
              ).then((ok) => ok && setDialog(null));
            }}
          >
            <Field label="Reason">
              <Textarea
                name="note"
                placeholder="Why this claim will not be collected"
              />
            </Field>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialog(null)}
              >
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={busy}>
                Write off
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
