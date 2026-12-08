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
import { errorText, localToday } from "@/lib/format";
import { useMe } from "@/lib/session";
import { useDemoAllowed } from "@/lib/demo";

export default function CoursesPage() {
  const { token } = useMe();
  const demoOn = useDemoAllowed();
  const today = localToday();
  const rows = useQuery(api.courses.list, token ? { token } : "skip");
  const patients = useQuery(
    api.patients.list,
    token ? { token, search: "" } : "skip",
  );
  const create = useMutation(api.courses.create);
  const attend = useMutation(api.courses.attend);
  const loadSamples = useMutation(api.courses.ensureSamples);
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
        condition: String(data.get("condition") ?? ""),
        sessionsPlanned: Number(data.get("sessions") ?? 0),
      });
      toast.success("Course opened");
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
        eyebrow="Physiotherapy practice"
        title="Courses"
        description="Treatment courses that are still open. Record a session here, and bill it on a visit. These codes are pilot samples, not Namaf’s structure."
        action={
          demoOn ? (
            <Button
              variant="secondary"
              className="h-9"
              onClick={() => {
                if (!token) return;
                void loadSamples({ token, today })
                  .then(() => toast.success("Sample courses loaded"))
                  .catch((error) => toast.error(errorText(error)));
              }}
            >
              Load samples
            </Button>
          ) : undefined
        }
      />
      {rows === undefined ? (
        <p className="text-sm">Loading courses…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No treatment courses are open yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white border border-border">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-primary/4 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Condition</th>
                <th className="px-4 py-3 font-medium">Patient</th>
                <th className="px-4 py-3 font-medium">Sessions</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-primary/10">
                  <td className="px-4 py-3 font-bold">{row.condition}</td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/patients/${row.patientId}`}
                      className="hover:text-primary"
                    >
                      {row.patientName}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    {row.sessionsDone} of {row.sessionsPlanned}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill status={row.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {row.status === "complete" ? null : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (!token) return;
                          void attend({ token, courseId: row.id })
                            .then(() => toast.success("Session recorded"))
                            .catch((error) => toast.error(errorText(error)));
                        }}
                      >
                        Record a session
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
        <h2 className="font-bold sm:col-span-2">Open a course</h2>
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
        <Field label="Sessions planned">
          <Input
            name="sessions"
            type="number"
            min={1}
            defaultValue={6}
            className="h-9"
            required
          />
        </Field>
        <Field label="Condition">
          <Input
            name="condition"
            placeholder="Low back pain"
            className="h-9"
            required
          />
        </Field>
        <Button type="submit" disabled={busy} className="h-9 w-fit">
          Open course
        </Button>
      </form>
    </div>
  );
}
