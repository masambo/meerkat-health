"use client";

import { FormEvent, useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Copy, Moon, Plus, Sun, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { SHIFT_ROLES } from "@/convex/lib/reference";
import { Field, LoadingState, PageHeader, selectClass } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { addDays, errorText, formatDay, localToday } from "@/lib/format";
import { useMe } from "@/lib/session";

type Period = "day" | "night";

const PERIODS: { id: Period; name: string; hours: string; Icon: typeof Sun }[] = [
  { id: "day", name: "Day shift", hours: "07:00–19:00", Icon: Sun },
  { id: "night", name: "Night shift", hours: "19:00–07:00", Icon: Moon },
];

/** The Monday of the week holding this date. */
function mondayOf(iso: string) {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return addDays(iso, day === 0 ? -6 : 1 - day);
}

/** Which shift is working right now: a night shift started yesterday still runs until 07:00. */
function shiftNow(today: string, hour: number): { date: string; period: Period } {
  if (hour >= 7 && hour < 19) return { date: today, period: "day" };
  if (hour >= 19) return { date: today, period: "night" };
  return { date: addDays(today, -1), period: "night" };
}

const WEEKDAY = new Intl.DateTimeFormat("en-NA", { weekday: "short", timeZone: "UTC" });

export default function ShiftsPage() {
  const { token } = useMe();
  const today = localToday();
  const [weekStart, setWeekStart] = useState(() => mondayOf(today));
  const [ward, setWard] = useState("all");
  const [hour, setHour] = useState(() => new Date().getHours());
  const [adding, setAdding] = useState<{ date: string; period: Period } | null>(null);
  const [busy, setBusy] = useState(false);
  const data = useQuery(api.hospital.shifts, token ? { token, from: addDays(weekStart, -1), to: addDays(weekStart, 6) } : "skip");
  const nowData = useQuery(api.hospital.shifts, token ? { token, from: addDays(today, -1), to: today } : "skip");
  const addShift = useMutation(api.hospital.addShift);
  const removeShift = useMutation(api.hospital.removeShift);
  const copyWeek = useMutation(api.hospital.copyWeek);

  // Keep "on duty now" right as the shift changes over.
  useEffect(() => {
    const timer = window.setInterval(() => setHour(new Date().getHours()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  if (data === undefined || nowData === undefined) return <LoadingState label="Opening the roster…" />;

  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const wardName = new Map(data.wards.map((row) => [row.id as string, row.name]));
  const visible = data.shifts.filter((row) => ward === "all" || (ward === "none" ? !row.wardId : row.wardId === ward));
  const now = shiftNow(today, hour);
  const onDuty = nowData.shifts.filter((row) => row.date === now.date && row.period === now.period);
  const nowPeriod = PERIODS.find((row) => row.id === now.period)!;

  async function run(action: () => Promise<unknown>, success: string) {
    if (!token) return false;
    setBusy(true);
    try {
      await action();
      toast.success(success);
      return true;
    } catch (error) {
      toast.error(errorText(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function onAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!adding || !token) return;
    const form = new FormData(event.currentTarget);
    const wardId = String(form.get("wardId") ?? "");
    void run(
      () =>
        addShift({
          token,
          date: String(form.get("date") ?? adding.date),
          period: String(form.get("period") ?? adding.period) as Period,
          wardId: wardId ? (wardId as Id<"wards">) : undefined,
          staffName: String(form.get("staffName") ?? ""),
          staffRole: String(form.get("staffRole") ?? ""),
        }),
      "Shift added",
    ).then((ok) => ok && setAdding(null));
  }

  return (
    <div>
      <PageHeader
        eyebrow="Hospital"
        title="Shifts"
        description="Who works each day and night shift, ward by ward."
        action={
          data.canEdit ? (
            <>
              <Button variant="outline" disabled={busy} onClick={() => void run(() => copyWeek({ token: token!, weekStart }), "Last week's roster copied")}>
                <Copy />
                Copy last week
              </Button>
              <Button onClick={() => setAdding({ date: today >= weekStart && today <= days[6] ? today : weekStart, period: "day" })}>
                <Plus />
                Add shift
              </Button>
            </>
          ) : undefined
        }
      />

      <section className="ink-panel mb-6 rounded-[calc(var(--radius)*1.8)] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-11 items-center justify-center rounded-full bg-highlight text-highlight-foreground">
              <nowPeriod.Icon className="size-5" strokeWidth={1.7} />
            </span>
            <div>
              <h2 className="text-2xl font-light">On duty now</h2>
              <p className="text-[13px] opacity-70">
                {nowPeriod.name} · {nowPeriod.hours}
                {now.date !== today ? ` · started ${formatDay(now.date, "short")}` : ""}
              </p>
            </div>
          </div>
          <p className="text-5xl font-light tabular-nums">{onDuty.length}</p>
        </div>
        {onDuty.length === 0 ? (
          <p className="mt-4 text-sm opacity-70">Nobody is rostered on this shift.</p>
        ) : (
          <div className="mt-5 flex flex-wrap gap-2">
            {onDuty.map((row) => (
              <span key={row.id} className="rounded-full bg-white/10 px-3.5 py-2 text-[13px]">
                {row.staffName}
                <span className="opacity-60">
                  {" "}
                  · {row.staffRole}
                  {row.wardId ? ` · ${wardName.get(row.wardId) ?? "Ward"}` : ""}
                </span>
              </span>
            ))}
          </div>
        )}
      </section>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" aria-label="Previous week" onClick={() => setWeekStart(addDays(weekStart, -7))}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="sm" disabled={weekStart === mondayOf(today)} onClick={() => setWeekStart(mondayOf(today))}>
            This week
          </Button>
          <Button variant="outline" size="icon" aria-label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))}>
            <ChevronRight />
          </Button>
          <span className="ml-2 text-sm">
            {formatDay(weekStart, "short")} – {formatDay(days[6], "short")}
          </span>
        </div>
        <select value={ward} onChange={(event) => setWard(event.target.value)} className={selectClass.replace("w-full", "w-56")} aria-label="Ward">
          <option value="all">All wards</option>
          {data.wards.map((row) => (
            <option key={row.id} value={row.id}>
              {row.name}
            </option>
          ))}
          <option value="none">Whole hospital</option>
        </select>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-white">
        <div className="grid min-w-[880px] grid-cols-[132px_repeat(7,minmax(0,1fr))]">
          <div />
          {days.map((day) => (
            <div key={day} className={`border-b border-dashed border-foreground/15 px-2 py-3 text-center text-[13px] ${day === today ? "text-foreground" : "text-muted-foreground"}`}>
              {WEEKDAY.format(new Date(`${day}T00:00:00Z`))}{" "}
              <span className={day === today ? "rounded-full bg-ink px-2 py-0.5 text-ink-foreground" : ""}>{Number(day.slice(8))}</span>
            </div>
          ))}
          {PERIODS.map((period) => (
            <div key={period.id} className="contents">
              <div className="flex flex-col justify-center gap-0.5 border-b border-border/70 px-4 py-3">
                <span className="flex items-center gap-1.5 text-[13px]">
                  <period.Icon className="size-3.5" />
                  {period.name}
                </span>
                <span className="text-[11.5px] text-muted-foreground">{period.hours}</span>
              </div>
              {days.map((day) => {
                const rows = visible.filter((row) => row.date === day && row.period === period.id);
                const live = day === now.date && period.id === now.period;
                return (
                  <div
                    key={day}
                    className={`group flex min-h-[104px] flex-col gap-1.5 border-b border-l border-border/70 p-2 ${live ? "bg-highlight/25" : ""}`}
                  >
                    {rows.map((row) => (
                      <span key={row.id} className="flex items-start justify-between gap-1 rounded-xl bg-secondary px-2.5 py-1.5 text-[12px] leading-tight">
                        <span className="min-w-0">
                          <span className="block truncate">{row.staffName}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {row.staffRole}
                            {row.wardId && ward === "all" ? ` · ${wardName.get(row.wardId) ?? "Ward"}` : ""}
                          </span>
                        </span>
                        {data.canEdit ? (
                          <button
                            type="button"
                            className="shrink-0 rounded-full p-0.5 text-muted-foreground hover:bg-white hover:text-foreground"
                            aria-label={`Remove ${row.staffName} from ${period.name.toLowerCase()} on ${formatDay(day)}`}
                            disabled={busy}
                            onClick={() => void run(() => removeShift({ token: token!, shiftId: row.id }), "Shift removed")}
                          >
                            <X className="size-3" />
                          </button>
                        ) : null}
                      </span>
                    ))}
                    {data.canEdit ? (
                      <button
                        type="button"
                        onClick={() => setAdding({ date: day, period: period.id })}
                        className="mt-auto flex items-center justify-center gap-1 rounded-xl border border-dashed border-foreground/15 py-1 text-[11.5px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                        aria-label={`Add to ${period.name.toLowerCase()} on ${formatDay(day)}`}
                      >
                        <Plus className="size-3" />
                        Add
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <Dialog open={Boolean(adding)} onOpenChange={(open) => (open ? null : setAdding(null))}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-2xl font-light">Add a shift</DialogTitle>
            <DialogDescription>Put someone on the roster for a day or night shift.</DialogDescription>
          </DialogHeader>
          {adding ? (
            <form className="grid gap-3" onSubmit={onAdd}>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Date">
                  <Input name="date" type="date" defaultValue={adding.date} required />
                </Field>
                <Field label="Shift">
                  <select name="period" className={selectClass} defaultValue={adding.period}>
                    {PERIODS.map((period) => (
                      <option key={period.id} value={period.id}>
                        {period.name} ({period.hours})
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Who" hint="Pick from your team or type any name.">
                <Input name="staffName" list="shift-team" placeholder="Sister Ndapewa Shilongo" required autoFocus />
              </Field>
              <datalist id="shift-team">
                {data.team.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Role">
                  <select name="staffRole" className={selectClass} defaultValue="Registered nurse">
                    {SHIFT_ROLES.map((role) => (
                      <option key={role}>{role}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Ward">
                  <select name="wardId" className={selectClass} defaultValue={ward !== "all" && ward !== "none" ? ward : ""}>
                    <option value="">Whole hospital</option>
                    {data.wards.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Button type="submit" disabled={busy} className="mt-1 w-fit">
                Add shift
              </Button>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
