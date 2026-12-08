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

export default function LabPage() {
  const { token } = useMe();
  const demoOn = useDemoAllowed();
  const today = localToday();
  const jobs = useQuery(api.lab.list, token ? { token, today } : "skip");
  const patients = useQuery(
    api.patients.list,
    token ? { token, search: "" } : "skip",
  );
  const create = useMutation(api.lab.create);
  const advance = useMutation(api.lab.advance);
  const loadLab = useMutation(api.lab.ensureSamples);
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
        work: String(data.get("work") ?? ""),
        laboratory: String(data.get("laboratory") ?? ""),
        dueDate: String(data.get("dueDate") ?? ""),
        today,
      });
      toast.success("Sent to the laboratory");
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
        eyebrow="Dental practice"
        title="Laboratory"
        description="Crowns, dentures, and other work sent out. Bill the fitting on a visit when it comes back. These codes are pilot samples, not Namaf’s structure."
        action={
          demoOn ? (
            <Button
              variant="secondary"
              className="h-9"
              onClick={() => {
                if (!token) return;
                void loadLab({ token, today })
                  .then(() => toast.success("Sample laboratory loaded"))
                  .catch((error) => toast.error(errorText(error)));
              }}
            >
              Load samples
            </Button>
          ) : undefined
        }
      />
      {jobs === undefined ? (
        <p className="text-sm">Loading the laboratory…</p>
      ) : jobs.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nothing has been sent to a laboratory yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white border border-border">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-primary/4 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Work</th>
                <th className="px-4 py-3 font-medium">Patient</th>
                <th className="px-4 py-3 font-medium">Laboratory</th>
                <th className="px-4 py-3 font-medium">Due</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id} className="border-t border-primary/10">
                  <td className="px-4 py-3 font-bold">{job.work}</td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/patients/${job.patientId}`}
                      className="hover:text-primary"
                    >
                      {job.patientName}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{job.laboratory}</td>
                  <td
                    className={`px-4 py-3 whitespace-nowrap ${job.overdue ? "font-bold text-red-800" : ""}`}
                  >
                    {formatDay(job.dueDate)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill status={job.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {job.status === "fitted" ? null : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (!token) return;
                          void advance({ token, jobId: job.id })
                            .then(() =>
                              toast.success(
                                job.status === "at_lab"
                                  ? "Marked back"
                                  : "Marked fitted",
                              ),
                            )
                            .catch((error) => toast.error(errorText(error)));
                        }}
                      >
                        {job.status === "at_lab" ? "Mark back" : "Mark fitted"}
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
        <h2 className="font-bold sm:col-span-2">Send work out</h2>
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
        <Field label="Laboratory">
          <Input name="laboratory" className="h-9" required />
        </Field>
        <Field label="Work">
          <Input
            name="work"
            placeholder="Porcelain crown, tooth 16"
            className="h-9"
            required
          />
        </Field>
        <Field label="Expected back">
          <Input name="dueDate" type="date" className="h-9" required />
        </Field>
        <Button type="submit" disabled={busy} className="h-9 w-fit">
          Send
        </Button>
      </form>
    </div>
  );
}
