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
import { errorText, formatDay, localToday } from "@/lib/format";
import { useMe } from "@/lib/session";
import { useDemoAllowed } from "@/lib/demo";

export default function ReferralsPage() {
  const { token } = useMe();
  const demoOn = useDemoAllowed();
  const today = localToday();
  const rows = useQuery(api.referrals.list, token ? { token } : "skip");
  const patients = useQuery(
    api.patients.list,
    token ? { token, search: "" } : "skip",
  );
  const create = useMutation(api.referrals.create);
  const advance = useMutation(api.referrals.advance);
  const loadSamples = useMutation(api.referrals.ensureSamples);
  const [busy, setBusy] = useState(false);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    setBusy(true);
    try {
      await create({
        token,
        patientId: String(data.get("patientId") ?? "") as Id<"patients">,
        reason: String(data.get("reason") ?? ""),
        fromPractice: String(data.get("fromPractice") ?? ""),
        today,
      });
      toast.success("Referral received");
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
        eyebrow="Specialist practice"
        title="Referrals"
        description="Patients waiting to be seen, and letters still to send back to the referring practice. Bill the consult on a visit. These codes are pilot samples, not Namaf’s structure."
        action={
          demoOn ? (
            <Button
              variant="secondary"
              className="h-9"
              onClick={() => {
                if (!token) return;
                void loadSamples({ token, today })
                  .then(() => toast.success("Sample referrals loaded"))
                  .catch((error) => toast.error(errorText(error)));
              }}
            >
              Load samples
            </Button>
          ) : undefined
        }
      />
      {rows === undefined ? (
        <p className="text-sm">Loading referrals…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No referrals are waiting yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white border border-border">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-primary/4 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Reason</th>
                <th className="px-4 py-3 font-medium">Patient</th>
                <th className="px-4 py-3 font-medium">From</th>
                <th className="px-4 py-3 font-medium">Received</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-primary/10">
                  <td className="px-4 py-3 font-bold">{row.reason}</td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/patients/${row.patientId}`}
                      className="hover:text-primary"
                    >
                      {row.patientName}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{row.fromPractice}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatDay(row.receivedDate)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill status={row.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {row.status === "letter_sent" ? null : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (!token) return;
                          void advance({ token, referralId: row.id })
                            .then(() =>
                              toast.success(
                                row.status === "waiting"
                                  ? "Marked seen"
                                  : "Letter sent",
                              ),
                            )
                            .catch((error) => toast.error(errorText(error)));
                        }}
                      >
                        {row.status === "waiting" ? "Mark seen" : "Letter sent"}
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
        <h2 className="font-bold sm:col-span-2">Receive a referral</h2>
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
        <Field label="Referring practice">
          <Input name="fromPractice" className="h-9" required />
        </Field>
        <Field label="Reason">
          <Input
            name="reason"
            placeholder="Chest pain"
            className="h-9"
            required
          />
        </Field>
        <Button type="submit" disabled={busy} className="h-9 w-fit">
          Receive
        </Button>
      </form>
    </div>
  );
}
