"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { errorText, localToday } from "@/lib/format";
import { useMe } from "@/lib/session";
import { Check, ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { addDays } from "@/lib/format";

export default function TodayPage() {
  const { token, ready, me } = useMe();
  const router = useRouter();
  const today = localToday();
  const [date, setDate] = useState(today);
  const entries = useQuery(api.daily.list, token ? { token, date } : "skip");
  const patients = useQuery(
    api.patients.list,
    token ? { token, search: "" } : "skip",
  );
  const doctors = useQuery(api.practice.doctors, token ? { token } : "skip");
  const checkIn = useMutation(api.daily.checkIn);
  const setStatus = useMutation(api.daily.setStatus);
  const createVisit = useMutation(api.visits.create);
  const diary = useQuery(
    api.diary.day,
    token && me?.practice?.kind !== "pharmacy" ? { token, date } : "skip",
  );
  const arrive = useMutation(api.diary.arrive);
  const due = diary?.appointments.filter((item) => item.status === "booked") ?? [];
  const [open, setOpen] = useState(false);
  const [patientId, setPatientId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [busy, setBusy] = useState(false);
  const [pendingEntry, setPendingEntry] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const visibleEntries =
    entries?.filter(
      (entry) =>
        (!filter || entry.status === filter) &&
        entry.patientName.toLowerCase().includes(search.trim().toLowerCase()),
    ) ?? [];
  const canBill =
    me?.user.role === "practice_admin" || me?.user.role === "secretary";
  const kind = me?.practice?.kind;
  const book = !kind
    ? null
    : ((
        {
          dental: {
            eyebrow: "The book",
            title: "Who is in the chair",
            description:
              "Keep the chair list moving, from arrival to the end of each visit.",
            empty: "Check a patient in when they arrive for the chair.",
            provider: "Dentist",
            qualification: "Dentist",
          },
          optometry: {
            eyebrow: "The book",
            title: "Who is in for an eye test",
            description:
              "Keep track of eye tests, arrivals, and patients ready to be seen.",
            empty: "Check a patient in when they arrive for an eye test.",
            provider: "Optometrist",
            qualification: "Optometrist",
          },
          radiology: {
            eyebrow: "The book",
            title: "Who is in for imaging",
            description:
              "Follow each patient from arrival to their imaging visit.",
            empty: "Check a patient in when they arrive for imaging.",
            provider: "Radiologist",
            qualification: "Radiologist",
          },
          pathology: {
            eyebrow: "The book",
            title: "Who is in for a collection",
            description:
              "Track patients arriving for specimen collection and start their visits.",
            empty: "Check a patient in when they arrive for a collection.",
            provider: "Pathologist",
            qualification: "Pathologist",
          },
          physio: {
            eyebrow: "The book",
            title: "Who is in for a session",
            description:
              "Follow treatment sessions from arrival to completion.",
            empty: "Check a patient in when they arrive for a session.",
            provider: "Physiotherapist",
            qualification: "Physiotherapist",
          },
          specialist: {
            eyebrow: "The book",
            title: "Who is in for a consult",
            description:
              "Keep consultations moving and see who is ready for their visit.",
            empty: "Check a patient in when they arrive for a consult.",
            provider: "Specialist",
            qualification: "Specialist",
          },
        } as Record<
          string,
          {
            eyebrow: string;
            title: string;
            description: string;
            empty: string;
            provider: string;
            qualification: string;
          }
        >
      )[kind] ?? {
        eyebrow: "Daily list",
        title: "Who is in today",
        description:
          "Welcome patients, track arrivals, and start their visits from one list.",
        empty: "Check a patient in when they arrive at reception.",
        provider: "Doctor",
        qualification: "",
      });

  async function onCheckIn(event: FormEvent) {
    event.preventDefault();
    if (!token || !patientId) return;
    setBusy(true);
    try {
      await checkIn({
        token,
        patientId: patientId as Id<"patients">,
        date,
        doctorId: doctorId ? (doctorId as Id<"doctors">) : undefined,
      });
      setOpen(false);
      toast.success("Checked in");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function startVisit(entry: NonNullable<typeof entries>[number]) {
    if (!token) return;
    const patient = patients?.find((item) => item.id === entry.patientId);
    const activeDoctors = doctors?.filter((doctor) => doctor.active) ?? [];
    const preferred = book?.qualification
      ? activeDoctors.find(
          (doctor) => doctor.qualification === book.qualification,
        )
      : undefined;
    const chosenDoctor =
      entry.doctorId ??
      me?.user.doctorId ??
      preferred?._id ??
      activeDoctors[0]?._id;
    if (!chosenDoctor) {
      toast.error("Add a doctor in Practice before starting a visit.");
      return;
    }
    setPendingEntry(entry.id);
    try {
      const visitId = await createVisit({
        token,
        patientId: entry.patientId,
        doctorId: chosenDoctor,
        date,
        billing: patient?.cashPatient ? "cash" : "medical_aid",
        entryId: entry.id,
      });
      router.push(`/visits/${visitId}`);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setPendingEntry(null);
    }
  }

  if (!ready || !kind || !book)
    return <LoadingState label="Loading today’s list…" />;

  return (
    <div>
      <PageHeader
        eyebrow={book.eyebrow}
        title={book.title}
        description={book.description}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Previous day"
                onClick={() => setDate(addDays(date, -1))}
              >
                <ChevronLeft />
              </Button>
              <Input
                type="date"
                aria-label="Patient list date"
                value={date}
                onChange={(event) => {
                  if (event.target.value) setDate(event.target.value);
                }}
                className="h-9 w-auto bg-white"
              />
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Next day"
                onClick={() => setDate(addDays(date, 1))}
              >
                <ChevronRight />
              </Button>
            </div>
            {canBill ? (
              <Button className="h-9" onClick={() => setOpen(true)}>
                <Plus />
                Check in
              </Button>
            ) : null}
          </div>
        }
      />
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["expected", "Expected"],
          ["arrived", "Arrived"],
          ["in_consult", "In consultation"],
          ["done", "Completed"],
        ].map(([value, title]) => (
          <button
            key={value}
            onClick={() => setFilter(filter === value ? "" : value)}
            aria-pressed={filter === value}
            className={`flex items-center justify-between gap-2 rounded-xl border p-4 text-left transition-colors ${filter === value ? "border-primary/40 bg-secondary" : "border-border bg-white hover:border-primary/30"}`}
          >
            <span className="text-xs text-muted-foreground">{title}</span>
            <span className="text-xl font-bold tabular-nums">
              {entries === undefined
                ? "—"
                : entries.filter((entry) => entry.status === value).length}
            </span>
          </button>
        ))}
      </div>
      {due.length ? (
        <section className="mb-4 overflow-hidden rounded-lg border border-primary/20 bg-white">
          <div className="flex items-center justify-between border-b border-border bg-primary/8 px-4 py-2">
            <h2 className="text-[13px] font-bold">Booked, not yet arrived ({due.length})</h2>
            <Link href="/diary" className="text-[13px] text-primary">
              Open the diary
            </Link>
          </div>
          <div className="divide-y divide-border">
            {due.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 text-[13px]">
                <span>
                  <span className="font-bold tabular-nums">{item.start}</span>{" "}
                  <span className="font-bold">{item.patientName}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {diary?.doctors.find((doctor) => doctor.id === item.doctorId)?.name}
                    {item.reason ? ` · ${item.reason}` : ""}
                  </span>
                </span>
                {canBill || me?.user.role === "doctor" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      if (!token) return;
                      setBusy(true);
                      void arrive({ token, appointmentId: item.id })
                        .then(() => toast.success(`${item.patientName} checked in`))
                        .catch((error) => toast.error(errorText(error)))
                        .finally(() => setBusy(false));
                    }}
                  >
                    <Check />
                    Arrived
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
          <Input
            aria-label="Search today's patients"
            placeholder="Find a patient on the list…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9 text-xs"
          />
        </div>
        {filter ? (
          <button
            onClick={() => setFilter("")}
            className="text-xs font-medium text-primary"
          >
            Show all statuses
          </button>
        ) : null}
        {date !== today ? (
          <Button variant="outline" size="sm" onClick={() => setDate(today)}>
            Back to today
          </Button>
        ) : null}
      </div>
      {entries === undefined ? (
        <LoadingState label="Loading the patient list…" />
      ) : visibleEntries.length === 0 ? (
        <Empty
          title={
            search || filter
              ? "No patients in this view"
              : "No one on this list yet"
          }
          detail={
            search || filter
              ? "Try another name or show all statuses."
              : book.empty
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-xl bg-white border border-border">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-primary/4 text-xs tracking-wide text-muted-foreground uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Patient</th>
                <th className="px-4 py-3 font-medium">{book.provider}</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium" />
              </tr>
            </thead>
            <tbody>
              {visibleEntries.map((entry) => (
                <tr key={entry.id} className="border-t border-primary/10">
                  <td className="px-4 py-3">
                    <Link
                      href={`/patients/${entry.patientId}`}
                      className="font-bold hover:text-primary"
                    >
                      {entry.patientName}
                    </Link>
                    <p className="text-xs whitespace-nowrap text-muted-foreground">
                      {entry.phone}
                    </p>
                  </td>
                  <td className="px-4 py-3">{entry.doctorName}</td>
                  <td className="px-4 py-3">
                    <StatusPill status={entry.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2">
                      {entry.status !== "done" ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            token &&
                            void setStatus({
                              token,
                              entryId: entry.id,
                              status:
                                entry.status === "expected"
                                  ? "arrived"
                                  : entry.status === "arrived"
                                    ? "in_consult"
                                    : "done",
                            }).catch((error) => toast.error(errorText(error)))
                          }
                        >
                          {entry.status === "expected" ? (
                            "Mark arrived"
                          ) : entry.status === "arrived" ? (
                            "In consultation"
                          ) : (
                            <>
                              <Check />
                              Complete
                            </>
                          )}
                        </Button>
                      ) : null}
                      {entry.visitId ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            router.push(`/visits/${entry.visitId}`)
                          }
                        >
                          Open visit
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          disabled={pendingEntry !== null}
                          onClick={() => void startVisit(entry)}
                        >
                          {pendingEntry === entry.id
                            ? "Opening…"
                            : "Start visit"}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Check in a patient</DialogTitle>
            <DialogDescription>
              Add a registered patient to the list for the selected day.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onCheckIn} className="grid gap-4">
            <Field label="Patient">
              <select
                className={selectClass}
                value={patientId}
                onChange={(event) => setPatientId(event.target.value)}
                required
              >
                <option value="">Choose</option>
                {(patients ?? []).map((patient) => (
                  <option key={patient.id} value={patient.id}>
                    {patient.firstName} {patient.lastName}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={book.provider}>
              <select
                className={selectClass}
                value={doctorId}
                onChange={(event) => setDoctorId(event.target.value)}
              >
                <option value="">Unassigned</option>
                {(doctors ?? [])
                  .filter((doctor) => doctor.active)
                  .map((doctor) => (
                    <option key={doctor._id} value={doctor._id}>
                      {doctor.name}
                    </option>
                  ))}
              </select>
            </Field>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Add to the list"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
