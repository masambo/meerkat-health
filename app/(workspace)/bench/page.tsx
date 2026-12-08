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

export default function BenchPage() {
  const { token } = useMe();
  const demoOn = useDemoAllowed();
  const today = localToday();
  const rows = useQuery(api.specimens.list, token ? { token } : "skip");
  const patients = useQuery(
    api.patients.list,
    token ? { token, search: "" } : "skip",
  );
  const create = useMutation(api.specimens.create);
  const advance = useMutation(api.specimens.advance);
  const loadSamples = useMutation(api.specimens.ensureSamples);
  const [busy, setBusy] = useState(false);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    const sample = String(data.get("sample") ?? "");
    if (sample !== "blood" && sample !== "urine" && sample !== "swab") return;
    setBusy(true);
    try {
      await create({
        token,
        patientId: String(data.get("patientId") ?? "") as Id<"patients">,
        test: String(data.get("test") ?? ""),
        sample,
        today,
      });
      toast.success("Specimen received");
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
        eyebrow="Pathology practice"
        title="Bench"
        description="Specimens that have arrived and tests still in process. Bill the test on a visit. These codes are pilot samples, not Namaf’s structure."
        action={
          demoOn ? (
            <Button
              variant="secondary"
              className="h-9"
              onClick={() => {
                if (!token) return;
                void loadSamples({ token, today })
                  .then(() => toast.success("Sample bench loaded"))
                  .catch((error) => toast.error(errorText(error)));
              }}
            >
              Load samples
            </Button>
          ) : undefined
        }
      />
      {rows === undefined ? (
        <p className="text-sm">Loading the bench…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No specimens are on the bench yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white border border-border">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-primary/4 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Test</th>
                <th className="px-4 py-3 font-medium">Patient</th>
                <th className="px-4 py-3 font-medium">Received</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-primary/10">
                  <td className="px-4 py-3">
                    <span className="font-bold">{row.test}</span>
                    <span className="block text-xs text-muted-foreground">
                      {label(row.sample)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/patients/${row.patientId}`}
                      className="hover:text-primary"
                    >
                      {row.patientName}
                    </Link>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatDay(row.receivedDate)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill status={row.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {row.status === "result_ready" ? null : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (!token) return;
                          void advance({ token, specimenId: row.id })
                            .then(() =>
                              toast.success(
                                row.status === "received"
                                  ? "Started"
                                  : "Result ready",
                              ),
                            )
                            .catch((error) => toast.error(errorText(error)));
                        }}
                      >
                        {row.status === "received" ? "Start" : "Result ready"}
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
        <h2 className="font-bold sm:col-span-2">Receive a specimen</h2>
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
        <Field label="Sample">
          <select name="sample" className={selectClass} defaultValue="blood">
            <option value="blood">Blood</option>
            <option value="urine">Urine</option>
            <option value="swab">Swab</option>
          </select>
        </Field>
        <Field label="Test">
          <Input
            name="test"
            placeholder="Full blood count"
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
