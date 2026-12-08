"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Doc } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText } from "@/lib/format";

const DAYS = [
  [1, "Mon"],
  [2, "Tue"],
  [3, "Wed"],
  [4, "Thu"],
  [5, "Fri"],
  [6, "Sat"],
  [0, "Sun"],
] as const;

function DoctorHours({ token, doctor }: { token: string; doctor: Doc<"doctors"> }) {
  const saveHours = useMutation(api.diary.saveHours);
  const [start, setStart] = useState(doctor.workStart ?? "08:00");
  const [end, setEnd] = useState(doctor.workEnd ?? "17:00");
  const [days, setDays] = useState<number[]>(doctor.workDays ?? [1, 2, 3, 4, 5]);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="row-item grid items-center gap-3 bg-white px-4 py-3 lg:grid-cols-[1fr_auto_auto_auto]"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        void saveHours({ token, doctorId: doctor._id, workStart: start, workEnd: end, workDays: days })
          .then(() => toast.success(`Hours saved for ${doctor.name}`))
          .catch((error) => toast.error(errorText(error)))
          .finally(() => setBusy(false));
      }}
    >
      <div>
        <p className="text-sm font-bold">{doctor.name}</p>
        <p className="text-xs text-muted-foreground">{doctor.qualification}</p>
      </div>
      <div className="flex flex-wrap gap-1" role="group" aria-label={`Working days for ${doctor.name}`}>
        {DAYS.map(([day, name]) => {
          const on = days.includes(day);
          return (
            <button
              key={day}
              type="button"
              aria-pressed={on}
              onClick={() => setDays(on ? days.filter((item) => item !== day) : [...days, day])}
              className={`h-8 w-10 rounded-md border text-xs ${on ? "border-primary bg-primary/8 font-bold text-primary" : "border-border text-muted-foreground"}`}
            >
              {name}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Input type="time" step={300} value={start} onChange={(event) => setStart(event.target.value)} className="h-8 w-28" aria-label="Start" />
        to
        <Input type="time" step={300} value={end} onChange={(event) => setEnd(event.target.value)} className="h-8 w-28" aria-label="End" />
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={busy}>
        Save
      </Button>
    </form>
  );
}

export function DiaryHours({ token, doctors }: { token: string; doctors: Doc<"doctors">[] }) {
  const active = doctors.filter((doctor) => doctor.active);
  if (!active.length) return <p className="text-sm text-muted-foreground">Add an active provider first.</p>;
  return (
    <div>
      <p className="mb-3 text-[13px] text-muted-foreground">
        The diary only offers times inside these hours, and stops two bookings overlapping for the same provider.
      </p>
      <div className="grid">
        {active.map((doctor) => (
          <DoctorHours key={doctor._id} token={token} doctor={doctor} />
        ))}
      </div>
    </div>
  );
}
