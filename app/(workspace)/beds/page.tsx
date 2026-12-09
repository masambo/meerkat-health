"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { BedDouble, Brush, CircleCheck, Lock, Plus, Trash2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { Empty, Field, LoadingState, PageHeader, StatCard, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errorText, formatDay, localToday } from "@/lib/format";
import { useMe } from "@/lib/session";
import { useDemoAllowed } from "@/lib/demo";

type Board = FunctionReturnType<typeof api.hospital.board>;
type Bed = Board["wards"][number]["beds"][number];
type Ward = Board["wards"][number];

const STATUS_TEXT: Record<Bed["status"], string> = {
  free: "Free",
  occupied: "Occupied",
  cleaning: "To clean",
  closed: "Closed",
};

/** Day 1 is the day of admission. */
function daysIn(admitted: string, today: string) {
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${admitted}T00:00:00Z`);
  return Math.max(1, Math.round(ms / 86400000) + 1);
}

function BedTile({ bed, today, onOpen }: { bed: Bed; today: string; onOpen: () => void }) {
  const style =
    bed.status === "occupied"
      ? "bg-ink text-ink-foreground shadow-[0_12px_24px_-16px_rgb(0_0_0/0.6)]"
      : bed.status === "cleaning"
        ? "bg-highlight text-highlight-foreground"
        : bed.status === "closed"
          ? "hatch border border-foreground/15 bg-white/40 text-muted-foreground"
          : "border border-white/80 bg-white text-foreground hover:shadow-[0_12px_24px_-16px_rgb(40_36_20/0.4)]";
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`flex min-h-[116px] flex-col items-start rounded-[1.25rem] p-3.5 text-left transition-transform duration-200 hover:-translate-y-0.5 ${style}`}
      aria-label={`${bed.label}: ${bed.admission ? bed.admission.patientName : STATUS_TEXT[bed.status]}`}
    >
      <span className="flex w-full items-center justify-between gap-2 text-xs opacity-80">
        {bed.label}
        <BedDouble className="size-4" strokeWidth={1.6} />
      </span>
      {bed.admission ? (
        <>
          <span className="mt-auto line-clamp-2 text-[13.5px] leading-tight font-medium">{bed.admission.patientName}</span>
          <span className="mt-1 line-clamp-1 text-[11.5px] opacity-70">
            Day {daysIn(bed.admission.admittedDate, today)} · {bed.admission.reason}
          </span>
        </>
      ) : (
        <span className="mt-auto text-[15px] font-light">{STATUS_TEXT[bed.status]}</span>
      )}
    </button>
  );
}

export default function BedsPage() {
  const { token, me } = useMe();
  const demoOn = useDemoAllowed();
  const today = localToday();
  const board = useQuery(api.hospital.board, token ? { token } : "skip");
  const patients = useQuery(api.patients.list, token ? { token, search: "" } : "skip");
  const doctors = useQuery(api.practice.doctors, token ? { token } : "skip");
  const addWard = useMutation(api.hospital.addWard);
  const removeWard = useMutation(api.hospital.removeWard);
  const addBed = useMutation(api.hospital.addBed);
  const removeBed = useMutation(api.hospital.removeBed);
  const setStatus = useMutation(api.hospital.setBedStatus);
  const admit = useMutation(api.hospital.admit);
  const transfer = useMutation(api.hospital.transfer);
  const discharge = useMutation(api.hospital.discharge);
  const loadSamples = useMutation(api.hospital.ensureSamples);
  const [openBed, setOpenBed] = useState<{ bed: Bed; ward: Ward } | null>(null);
  const [addingWard, setAddingWard] = useState(false);
  const [busy, setBusy] = useState(false);
  const isAdmin = me?.user.role === "practice_admin";

  /** Runs one action with a toast; resolves true when it worked. */
  async function run(action: () => Promise<unknown>, success: string, close = true) {
    if (!token) return false;
    setBusy(true);
    try {
      await action();
      toast.success(success);
      if (close) setOpenBed(null);
      return true;
    } catch (error) {
      toast.error(errorText(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (board === undefined) return <LoadingState label="Opening the wards…" />;

  const { totals } = board;
  const occupancy = totals.beds - totals.closed > 0 ? Math.round((totals.occupied / (totals.beds - totals.closed)) * 100) : 0;
  const admitted = new Set(board.admissions.map((row) => row.patientId));
  const freeBeds = board.wards.flatMap((ward) => ward.beds.filter((bed) => bed.status === "free").map((bed) => ({ ward, bed })));
  // Show the dialog with the latest data for the bed it was opened on.
  const current = openBed
    ? (() => {
        const ward = board.wards.find((row) => row.id === openBed.ward.id);
        const bed = ward?.beds.find((row) => row.id === openBed.bed.id);
        return ward && bed ? { ward, bed } : null;
      })()
    : null;

  return (
    <div>
      <PageHeader
        eyebrow="Hospital"
        title="Beds"
        description="Every ward at a glance. Open a bed to admit, move or discharge a patient."
        action={
          <>
            {demoOn && totals.beds === 0 ? (
              <Button
                variant="secondary"
                onClick={() => void run(() => loadSamples({ token: token!, today }), "Sample wards loaded", false)}
              >
                Load samples
              </Button>
            ) : null}
            {isAdmin ? (
              <Button onClick={() => setAddingWard(true)}>
                <Plus />
                Add ward
              </Button>
            ) : null}
          </>
        }
      />
      <div className="stagger grid grid-cols-2 gap-3 xl:grid-cols-4">
        <StatCard title="Occupied" value={`${totals.occupied}`} hint={`${occupancy}% of open beds`} Icon={BedDouble} />
        <StatCard title="Free" value={`${totals.free}`} hint="Ready for a patient" Icon={CircleCheck} tone="good" />
        <StatCard title="To clean" value={`${totals.cleaning}`} hint="Waiting after discharge or a move" Icon={Brush} tone="warn" />
        <StatCard title="Closed" value={`${totals.closed}`} hint="Out of service" Icon={Lock} />
      </div>

      {board.wards.length === 0 ? (
        <div className="mt-6">
          <Empty
            title="No wards yet"
            detail={isAdmin ? "Add your first ward and its beds to start admitting patients." : "A practice administrator adds the wards and beds."}
          />
        </div>
      ) : (
        <div className="mt-6 grid gap-5">
          {board.wards.map((ward) => {
            const free = ward.beds.filter((bed) => bed.status === "free").length;
            return (
              <section key={ward.id} className="rounded-xl border border-border bg-white p-5 sm:p-6">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 className="text-2xl font-light">{ward.name}</h2>
                    <p className="text-[13px] text-muted-foreground">
                      {free} of {ward.beds.length} {ward.beds.length === 1 ? "bed" : "beds"} free
                    </p>
                  </div>
                  {isAdmin ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <form
                        className="flex items-center gap-2"
                        onSubmit={(event: FormEvent<HTMLFormElement>) => {
                          event.preventDefault();
                          const form = event.currentTarget;
                          const label = String(new FormData(form).get("label") ?? "");
                          void run(() => addBed({ token: token!, wardId: ward.id, label }), "Bed added", false).then((ok) => ok && form.reset());
                        }}
                      >
                        <Input name="label" placeholder={`Bed ${ward.beds.length + 1}`} aria-label={`New bed in ${ward.name}`} className="h-9 w-32" required />
                        <Button type="submit" size="sm" variant="outline" disabled={busy}>
                          <Plus />
                          Bed
                        </Button>
                      </form>
                      <Button
                        size="icon-sm"
                        variant="ghost"
                        aria-label={`Remove ${ward.name}`}
                        title="Remove ward"
                        disabled={busy}
                        onClick={() => {
                          if (confirm(`Remove ${ward.name} and its beds?`)) void run(() => removeWard({ token: token!, wardId: ward.id }), "Ward removed", false);
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ) : null}
                </div>
                {ward.beds.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No beds in this ward yet.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                    {ward.beds.map((bed) => (
                      <BedTile key={bed.id} bed={bed} today={today} onOpen={() => setOpenBed({ bed, ward })} />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      <Dialog open={Boolean(current)} onOpenChange={(open) => (open ? null : setOpenBed(null))}>
        <DialogContent className="sm:max-w-lg">
          {current ? (
            <>
              <DialogHeader>
                <DialogTitle className="text-2xl font-light">
                  {current.ward.name} · {current.bed.label}
                </DialogTitle>
                <DialogDescription>{STATUS_TEXT[current.bed.status]}</DialogDescription>
              </DialogHeader>

              {current.bed.status === "free" ? (
                <form
                  className="grid gap-3"
                  onSubmit={(event: FormEvent<HTMLFormElement>) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    void run(
                      () =>
                        admit({
                          token: token!,
                          bedId: current.bed.id,
                          patientId: String(data.get("patientId") ?? "") as Id<"patients">,
                          reason: String(data.get("reason") ?? ""),
                          doctorName: String(data.get("doctorName") ?? "") || undefined,
                          today,
                        }),
                      "Patient admitted",
                    );
                  }}
                >
                  <Field label="Patient">
                    <select name="patientId" className={selectClass} required defaultValue="">
                      <option value="" disabled>
                        Choose
                      </option>
                      {(patients ?? [])
                        .filter((patient) => !admitted.has(patient.id))
                        .map((patient) => (
                          <option key={patient.id} value={patient.id}>
                            {patient.lastName}, {patient.firstName}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <Field label="Reason for admission">
                    <Input name="reason" placeholder="Pneumonia" required />
                  </Field>
                  <Field label="Admitting doctor (optional)">
                    <select name="doctorName" className={selectClass} defaultValue="">
                      <option value="">Not recorded</option>
                      {(doctors ?? [])
                        .filter((doctor) => doctor.active)
                        .map((doctor) => (
                          <option key={doctor._id} value={doctor.name}>
                            {doctor.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <Button type="submit" disabled={busy}>
                      Admit
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void run(() => setStatus({ token: token!, bedId: current.bed.id, status: "closed" }), "Bed closed")}
                    >
                      Close bed
                    </Button>
                    {isAdmin ? (
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void run(() => removeBed({ token: token!, bedId: current.bed.id }), "Bed removed")}
                      >
                        <Trash2 />
                        Remove bed
                      </Button>
                    ) : null}
                  </div>
                </form>
              ) : null}

              {current.bed.admission ? (
                <div className="grid gap-4">
                  <div className="rounded-2xl bg-secondary p-4">
                    <Link href={`/patients/${current.bed.admission.patientId}`} className="text-lg font-medium hover:underline">
                      {current.bed.admission.patientName}
                    </Link>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {current.bed.admission.reason} · admitted {formatDay(current.bed.admission.admittedDate)} · day{" "}
                      {daysIn(current.bed.admission.admittedDate, today)}
                      {current.bed.admission.doctorName ? ` · ${current.bed.admission.doctorName}` : ""}
                    </p>
                  </div>
                  <form
                    className="flex flex-wrap items-end gap-2"
                    onSubmit={(event: FormEvent<HTMLFormElement>) => {
                      event.preventDefault();
                      const bedId = String(new FormData(event.currentTarget).get("bedId") ?? "") as Id<"beds">;
                      void run(() => transfer({ token: token!, admissionId: current.bed.admission!.id, bedId }), "Patient moved");
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <Field label="Move to">
                        <select name="bedId" className={selectClass} required defaultValue="" disabled={freeBeds.length === 0}>
                          <option value="" disabled>
                            {freeBeds.length ? "Choose a free bed" : "No free beds"}
                          </option>
                          {freeBeds.map(({ ward, bed }) => (
                            <option key={bed.id} value={bed.id}>
                              {ward.name} · {bed.label}
                            </option>
                          ))}
                        </select>
                      </Field>
                    </div>
                    <Button type="submit" variant="outline" disabled={busy || freeBeds.length === 0}>
                      Move
                    </Button>
                  </form>
                  <form
                    className="flex flex-wrap items-end gap-2 border-t pt-4"
                    onSubmit={(event: FormEvent<HTMLFormElement>) => {
                      event.preventDefault();
                      const note = String(new FormData(event.currentTarget).get("note") ?? "");
                      void run(() => discharge({ token: token!, admissionId: current.bed.admission!.id, today, note }), "Patient discharged. The bed is waiting to be cleaned.");
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <Field label="Discharge note (optional)">
                        <Input name="note" placeholder="Home, follow up in a week" />
                      </Field>
                    </div>
                    <Button type="submit" disabled={busy}>
                      Discharge
                    </Button>
                  </form>
                </div>
              ) : null}

              {current.bed.status === "cleaning" || current.bed.status === "closed" ? (
                <div className="flex flex-wrap gap-2">
                  <Button disabled={busy} onClick={() => void run(() => setStatus({ token: token!, bedId: current.bed.id, status: "free" }), "Bed is ready")}>
                    <CircleCheck />
                    {current.bed.status === "cleaning" ? "Cleaned, mark ready" : "Reopen bed"}
                  </Button>
                  {current.bed.status === "cleaning" ? (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => void run(() => setStatus({ token: token!, bedId: current.bed.id, status: "closed" }), "Bed closed")}
                    >
                      Close bed
                    </Button>
                  ) : isAdmin ? (
                    <Button variant="ghost" disabled={busy} onClick={() => void run(() => removeBed({ token: token!, bedId: current.bed.id }), "Bed removed")}>
                      <Trash2 />
                      Remove bed
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={addingWard} onOpenChange={setAddingWard}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-2xl font-light">Add a ward</DialogTitle>
            <DialogDescription>Beds are named Bed 1, Bed 2 and so on. You can add more beds to the ward later.</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            onSubmit={(event: FormEvent<HTMLFormElement>) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              void run(
                () => addWard({ token: token!, name: String(data.get("name") ?? ""), beds: Number(data.get("beds") ?? 0) }),
                "Ward added",
                false,
              ).then((ok) => ok && setAddingWard(false));
            }}
          >
            <Field label="Ward name">
              <Input name="name" placeholder="General ward" required />
            </Field>
            <Field label="Number of beds">
              <Input name="beds" type="number" min={0} max={100} defaultValue={8} required />
            </Field>
            <Button type="submit" disabled={busy} className="w-fit">
              Add ward
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
