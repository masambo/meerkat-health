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

export default function WorklistPage() {
  const { token } = useMe();
  const demoOn = useDemoAllowed();
  const today = localToday();
  const studies = useQuery(api.imaging.list, token ? { token } : "skip");
  const patients = useQuery(
    api.patients.list,
    token ? { token, search: "" } : "skip",
  );
  const create = useMutation(api.imaging.create);
  const advance = useMutation(api.imaging.advance);
  const loadSamples = useMutation(api.imaging.ensureSamples);
  const [busy, setBusy] = useState(false);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token) return;
    const formElement = event.currentTarget;
    const data = new FormData(formElement);
    const modality = String(data.get("modality") ?? "");
    if (modality !== "xray" && modality !== "ultrasound" && modality !== "ct")
      return;
    setBusy(true);
    try {
      await create({
        token,
        patientId: String(data.get("patientId") ?? "") as Id<"patients">,
        study: String(data.get("study") ?? ""),
        modality,
        today,
      });
      toast.success("Study booked");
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
        eyebrow="Radiology practice"
        title="Worklist"
        description="Studies still to image, and studies imaged but not yet reported. Bill the study on a visit. These codes are pilot samples, not Namaf’s structure."
        action={
          demoOn ? (
            <Button
              variant="secondary"
              className="h-9"
              onClick={() => {
                if (!token) return;
                void loadSamples({ token, today })
                  .then(() => toast.success("Sample worklist loaded"))
                  .catch((error) => toast.error(errorText(error)));
              }}
            >
              Load samples
            </Button>
          ) : undefined
        }
      />
      {studies === undefined ? (
        <p className="text-sm">Loading the worklist…</p>
      ) : studies.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No studies are on the worklist yet.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white border border-border">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-primary/4 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Study</th>
                <th className="px-4 py-3 font-medium">Patient</th>
                <th className="px-4 py-3 font-medium">Requested</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {studies.map((study) => (
                <tr key={study.id} className="border-t border-primary/10">
                  <td className="px-4 py-3">
                    <span className="font-bold">{study.study}</span>
                    <span className="block text-xs text-muted-foreground">
                      {label(study.modality)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/patients/${study.patientId}`}
                      className="hover:text-primary"
                    >
                      {study.patientName}
                    </Link>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatDay(study.requestedDate)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill status={study.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {study.status === "reported" ? null : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (!token) return;
                          void advance({ token, studyId: study.id })
                            .then(() =>
                              toast.success(
                                study.status === "booked"
                                  ? "Marked imaged"
                                  : "Marked reported",
                              ),
                            )
                            .catch((error) => toast.error(errorText(error)));
                        }}
                      >
                        {study.status === "booked"
                          ? "Mark imaged"
                          : "Mark reported"}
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
        <h2 className="font-bold sm:col-span-2">Book a study</h2>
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
        <Field label="Modality">
          <select name="modality" className={selectClass} defaultValue="xray">
            <option value="xray">X-ray</option>
            <option value="ultrasound">Ultrasound</option>
            <option value="ct">CT</option>
          </select>
        </Field>
        <Field label="Study">
          <Input
            name="study"
            placeholder="Chest X-ray"
            className="h-9"
            required
          />
        </Field>
        <Button type="submit" disabled={busy} className="h-9 w-fit">
          Book
        </Button>
      </form>
    </div>
  );
}
