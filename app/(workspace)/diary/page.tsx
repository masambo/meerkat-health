"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
} from "lucide-react";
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { addDays, errorText, formatDay, localToday } from "@/lib/format";
import { useMe } from "@/lib/session";

const SLOT = 15;
const ROW = 22;
const LENGTHS = [10, 15, 20, 30, 45, 60, 90, 120];

const toMinutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};
const toTime = (total: number) =>
  `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;

type Booking = {
  mode: "new" | "edit";
  appointmentId?: Id<"appointments">;
  patientId: string;
  patientName: string;
  doctorId: string;
  date: string;
  start: string;
  minutes: number;
  reason: string;
};

const TONE: Record<string, string> = {
  booked: "border-primary/30 bg-primary/8 text-foreground hover:border-primary/60",
  arrived: "border-emerald-300 bg-emerald-50 text-emerald-950 hover:border-emerald-500",
  completed: "border-slate-200 bg-slate-50 text-slate-600",
  no_show: "border-amber-300 bg-amber-50 text-amber-950 hover:border-amber-500",
};

export default function DiaryPage() {
  const { token, me } = useMe();
  const today = localToday();
  const [date, setDate] = useState(today);
  const diary = useQuery(api.diary.day, token ? { token, date } : "skip");
  const book = useMutation(api.diary.book);
  const move = useMutation(api.diary.move);
  const setStatus = useMutation(api.diary.setStatus);
  const arrive = useMutation(api.diary.arrive);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [patientSearch, setPatientSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const patients = useQuery(
    api.patients.list,
    token && booking?.mode === "new" && patientSearch.trim().length >= 2
      ? { token, search: patientSearch.trim() }
      : "skip",
  );

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  const range = useMemo(() => {
    if (!diary?.doctors.length) return { from: 8 * 60, to: 17 * 60 };
    const from = Math.min(...diary.doctors.map((doctor) => toMinutes(doctor.workStart)));
    const to = Math.max(...diary.doctors.map((doctor) => toMinutes(doctor.workEnd)));
    const booked = diary.appointments.map((item) => [toMinutes(item.start), toMinutes(item.end)]);
    return {
      from: Math.floor(Math.min(from, ...booked.map(([a]) => a)) / 60) * 60,
      to: Math.ceil(Math.max(to, ...booked.map(([, b]) => b)) / 60) * 60,
    };
  }, [diary]);

  if (diary === undefined) return <LoadingState label="Opening the diary…" />;

  const visible = diary.appointments.filter((item) => item.status !== "cancelled");
  const cancelled = diary.appointments.length - visible.length;
  const current = diary.appointments.find((item) => item.id === selected) ?? null;
  const slots = Array.from({ length: (range.to - range.from) / SLOT }, (_, index) => range.from + index * SLOT);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const showNow = date === today && nowMinutes >= range.from && nowMinutes <= range.to;
  const booked = visible.filter((item) => item.status === "booked").length;
  const arrived = visible.filter((item) => item.status === "arrived" || item.status === "completed").length;

  function openNew(doctorId?: string, start?: string) {
    const doctor = diary?.doctors.find((item) => item.id === doctorId) ?? diary?.doctors.find((item) => item.working) ?? diary?.doctors[0];
    setPatientSearch("");
    setBooking({
      mode: "new",
      patientId: "",
      patientName: "",
      doctorId: doctor?.id ?? "",
      date,
      start: start ?? doctor?.workStart ?? "08:00",
      minutes: 15,
      reason: "",
    });
  }

  async function run(task: () => Promise<unknown>, success: string) {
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

  function save(event: FormEvent) {
    event.preventDefault();
    if (!token || !booking) return;
    if (!booking.patientId) {
      toast.error("Choose a patient.");
      return;
    }
    const args = {
      token,
      doctorId: booking.doctorId as Id<"doctors">,
      date: booking.date,
      start: booking.start,
      minutes: booking.minutes,
      reason: booking.reason,
    };
    void run(
      () =>
        booking.mode === "new"
          ? book({ ...args, patientId: booking.patientId as Id<"patients"> })
          : move({ ...args, appointmentId: booking.appointmentId! }),
      booking.mode === "new" ? "Appointment booked" : "Appointment updated",
    ).then((ok) => {
      if (!ok) return;
      setBooking(null);
      if (booking.date !== date) setDate(booking.date);
    });
  }

  const timeOptions = (() => {
    const doctor = diary.doctors.find((item) => item.id === booking?.doctorId);
    const from = toMinutes(doctor?.workStart ?? "07:00");
    const to = toMinutes(doctor?.workEnd ?? "18:00");
    const options: string[] = [];
    for (let minute = from; minute < to; minute += 5) options.push(toTime(minute));
    if (booking && !options.includes(booking.start)) options.unshift(booking.start);
    return options;
  })();

  return (
    <div>
      <PageHeader
        eyebrow={formatDay(date, "full")}
        title="Diary"
        description={`${visible.length} booked · ${arrived} arrived · ${booked} still to come${cancelled ? ` · ${cancelled} cancelled` : ""}`}
        action={
          <>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}>
                <ChevronLeft />
              </Button>
              <Button variant="outline" size="sm" className="h-8" onClick={() => setDate(today)} disabled={date === today}>
                Today
              </Button>
              <Button variant="outline" size="icon" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}>
                <ChevronRight />
              </Button>
              <Input
                type="date"
                aria-label="Diary date"
                value={date}
                onChange={(event) => event.target.value && setDate(event.target.value)}
                className="h-8 w-[150px]"
              />
            </div>
            <Button size="sm" className="h-8" onClick={() => openNew()} disabled={!diary.doctors.length}>
              <Plus />
              Book appointment
            </Button>
          </>
        }
      />

      {diary.doctors.length === 0 ? (
        <Empty
          title="No providers to book with"
          detail={
            me?.user.role === "practice_admin"
              ? "Add an active provider under Practice before booking appointments."
              : "Ask your practice admin to add an active provider."
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-white">
          <div
            className="grid min-w-[640px]"
            style={{ gridTemplateColumns: `64px repeat(${diary.doctors.length}, minmax(180px, 1fr))` }}
          >
            <div className="sticky top-0 z-20 border-b border-border bg-muted/50" />
            {diary.doctors.map((doctor) => (
              <div key={doctor.id} className="sticky top-0 z-20 border-b border-l border-border bg-muted/50 px-3 py-2">
                <p className="truncate text-[13px] font-bold">{doctor.name}</p>
                <p className="text-xs text-muted-foreground">
                  {doctor.working ? `${doctor.workStart}–${doctor.workEnd}` : "Not working today"}
                </p>
              </div>
            ))}

            <div className="relative">
              {slots.map((slot) => (
                <div key={slot} style={{ height: ROW }} className="relative pr-2 text-right">
                  {slot % 60 === 0 ? (
                    <span className={`relative ${slot === range.from ? "top-0.5" : "-top-2"} text-[11px] text-muted-foreground tabular-nums`}>{toTime(slot)}</span>
                  ) : null}
                </div>
              ))}
            </div>

            {diary.doctors.map((doctor) => {
              const open = (slot: number) =>
                doctor.working && slot >= toMinutes(doctor.workStart) && slot < toMinutes(doctor.workEnd);
              return (
                <div key={doctor.id} className="relative border-l border-border">
                  {slots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      style={{ height: ROW }}
                      disabled={!open(slot)}
                      aria-label={`Book ${doctor.name} at ${toTime(slot)}`}
                      onClick={() => openNew(doctor.id, toTime(slot))}
                      className={`block w-full border-t text-left transition-colors ${slot % 60 === 0 ? "border-border" : "border-dashed border-border/60"} ${open(slot) ? "hover:bg-primary/5" : "cursor-default bg-[repeating-linear-gradient(135deg,#f6f7f9,#f6f7f9_6px,#fbfbfc_6px,#fbfbfc_12px)]"}`}
                    />
                  ))}
                  {visible
                    .filter((item) => item.doctorId === doctor.id)
                    .map((item) => {
                      const top = ((toMinutes(item.start) - range.from) / SLOT) * ROW;
                      const height = Math.max((item.minutes / SLOT) * ROW - 2, ROW - 2);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelected(item.id)}
                          style={{ top: top + 1, height }}
                          className={`absolute right-1 left-1 z-10 overflow-hidden rounded-md border px-2 text-left text-xs leading-4 transition-colors ${height > 30 ? "py-1" : "py-px"} ${TONE[item.status] ?? TONE.booked}`}
                        >
                          <span className="block truncate font-bold">
                            {item.start} {item.patientName}
                          </span>
                          {height > 30 ? (
                            <span className="block truncate opacity-75">
                              {item.reason || `${item.minutes} min`}
                              {item.status !== "booked" ? ` · ${item.status === "no_show" ? "No-show" : item.status === "arrived" ? "Arrived" : "Done"}` : ""}
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  {showNow ? (
                    <div
                      className="pointer-events-none absolute right-0 left-0 z-10 border-t-2 border-red-500"
                      style={{ top: ((nowMinutes - range.from) / SLOT) * ROW }}
                      aria-hidden="true"
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Dialog open={booking !== null} onOpenChange={(open) => !open && setBooking(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{booking?.mode === "edit" ? "Move appointment" : "Book an appointment"}</DialogTitle>
            <DialogDescription>
              {booking?.mode === "edit"
                ? booking.patientName
                : "Times are checked against the provider's hours and other bookings."}
            </DialogDescription>
          </DialogHeader>
          {booking ? (
            <form className="grid gap-3" onSubmit={save}>
              {booking.mode === "new" ? (
                <Field label="Patient">
                  {booking.patientId ? (
                    <div className="flex h-9 items-center justify-between rounded-md border border-input bg-muted/50 px-3 text-sm">
                      <span className="truncate font-bold">{booking.patientName}</span>
                      <button
                        type="button"
                        className="text-xs text-primary"
                        onClick={() => setBooking({ ...booking, patientId: "", patientName: "" })}
                      >
                        Change
                      </button>
                    </div>
                  ) : (
                    <div>
                      <div className="relative">
                        <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
                        <Input
                          autoFocus
                          className="pl-9"
                          placeholder="Name, ID number or phone"
                          value={patientSearch}
                          onChange={(event) => setPatientSearch(event.target.value)}
                        />
                      </div>
                      {patientSearch.trim().length >= 2 ? (
                        <div className="mt-1 max-h-44 overflow-y-auto rounded-md border border-border">
                          {patients === undefined ? (
                            <p className="px-3 py-2 text-xs text-muted-foreground">Searching…</p>
                          ) : patients.length === 0 ? (
                            <p className="px-3 py-2 text-xs text-muted-foreground">
                              No match.{" "}
                              <Link href="/patients/new" className="text-primary">
                                Register a patient
                              </Link>
                            </p>
                          ) : (
                            patients.slice(0, 8).map((patient) => (
                              <button
                                key={patient.id}
                                type="button"
                                className="flex w-full items-center justify-between gap-2 border-b border-border px-3 py-2 text-left text-[13px] last:border-0 hover:bg-primary/4"
                                onClick={() =>
                                  setBooking({
                                    ...booking,
                                    patientId: patient.id,
                                    patientName: `${patient.firstName} ${patient.lastName}`,
                                  })
                                }
                              >
                                <span className="font-bold">
                                  {patient.firstName} {patient.lastName}
                                </span>
                                <span className="text-xs text-muted-foreground">{patient.fund ?? "Cash"}</span>
                              </button>
                            ))
                          )}
                        </div>
                      ) : null}
                    </div>
                  )}
                </Field>
              ) : null}
              <Field label="Provider">
                <select
                  className={selectClass}
                  value={booking.doctorId}
                  onChange={(event) => setBooking({ ...booking, doctorId: event.target.value })}
                >
                  {diary.doctors.map((doctor) => (
                    <option key={doctor.id} value={doctor.id}>
                      {doctor.name}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="grid grid-cols-[1.4fr_1fr_1fr] gap-3">
                <Field label="Date">
                  <Input
                    type="date"
                    value={booking.date}
                    onChange={(event) => setBooking({ ...booking, date: event.target.value })}
                    required
                  />
                </Field>
                <Field label="Time">
                  <select
                    className={selectClass}
                    value={booking.start}
                    onChange={(event) => setBooking({ ...booking, start: event.target.value })}
                  >
                    {timeOptions.map((time) => (
                      <option key={time}>{time}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Length">
                  <select
                    className={selectClass}
                    value={booking.minutes}
                    onChange={(event) => setBooking({ ...booking, minutes: Number(event.target.value) })}
                  >
                    {[...new Set([...LENGTHS, booking.minutes])]
                      .sort((a, b) => a - b)
                      .map((minutes) => (
                        <option key={minutes} value={minutes}>
                          {minutes} min
                        </option>
                      ))}
                  </select>
                </Field>
              </div>
              <Field label="Reason (optional)">
                <Input
                  maxLength={200}
                  value={booking.reason}
                  placeholder="Follow-up, new patient…"
                  onChange={(event) => setBooking({ ...booking, reason: event.target.value })}
                />
              </Field>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setBooking(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {booking.mode === "edit" ? "Save" : "Book"}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={current !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="sm:max-w-md">
          {current ? (
            <>
              <DialogHeader>
                <DialogTitle>{current.patientName}</DialogTitle>
                <DialogDescription>
                  {formatDay(date)} · {current.start}–{current.end} ·{" "}
                  {diary.doctors.find((doctor) => doctor.id === current.doctorId)?.name}
                </DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-2 gap-3 text-[13px]">
                <div>
                  <dt className="text-muted-foreground">Status</dt>
                  <dd className="mt-1">
                    <StatusPill status={current.status} />
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Phone</dt>
                  <dd className="mt-1 font-bold">{current.phone || "—"}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Reason</dt>
                  <dd className="mt-1">{current.reason || "—"}</dd>
                </div>
              </dl>
              <DialogFooter className="flex-wrap gap-2 sm:justify-between">
                <Button variant="ghost" size="sm" asChild>
                  <Link href={`/patients/${current.patientId}`}>Open patient</Link>
                </Button>
                <div className="flex flex-wrap gap-2">
                  {current.status === "booked" ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          token &&
                          void run(
                            () => setStatus({ token, appointmentId: current.id, status: "cancelled" }),
                            "Appointment cancelled",
                          ).then((ok) => ok && setSelected(null))
                        }
                      >
                        Cancel booking
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          token &&
                          void run(
                            () => setStatus({ token, appointmentId: current.id, status: "no_show" }),
                            "Marked as no-show",
                          ).then((ok) => ok && setSelected(null))
                        }
                      >
                        No-show
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelected(null);
                          setBooking({
                            mode: "edit",
                            appointmentId: current.id,
                            patientId: current.patientId,
                            patientName: current.patientName,
                            doctorId: current.doctorId,
                            date,
                            start: current.start,
                            minutes: current.minutes,
                            reason: current.reason,
                          });
                        }}
                      >
                        <CalendarClock />
                        Move
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          token &&
                          void run(
                            () => arrive({ token, appointmentId: current.id }),
                            "Checked in. The patient is on today's list.",
                          ).then((ok) => ok && setSelected(null))
                        }
                      >
                        Patient arrived
                      </Button>
                    </>
                  ) : current.status === "no_show" ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        token &&
                        void run(
                          () => setStatus({ token, appointmentId: current.id, status: "booked" }),
                          "Booking restored",
                        ).then((ok) => ok && setSelected(null))
                      }
                    >
                      Undo no-show
                    </Button>
                  ) : (
                    <Button size="sm" asChild>
                      <Link href="/today">Go to today&apos;s list</Link>
                    </Button>
                  )}
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
