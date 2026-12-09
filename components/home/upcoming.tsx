import Link from "next/link";
import { CalendarClock, ChevronRight } from "lucide-react";
import { formatDay } from "@/lib/format";

type Appointment = {
  id: string;
  patientName: string;
  doctorName: string;
  date: string;
  start: string;
  minutes: number;
  reason: string;
  status: string;
};

const DAYS = ["S", "M", "T", "W", "T", "F", "S"];

function end(start: string, minutes: number) {
  const [hours, mins] = start.split(":").map(Number);
  const total = hours * 60 + mins + minutes;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** This month at a glance, with the next few bookings under it. */
export function Upcoming({ today, bookedDays, appointments }: { today: string; bookedDays: string[]; appointments: Appointment[] }) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const booked = new Set(bookedDays);
  const title = new Intl.DateTimeFormat("en-NA", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, 1)));
  const cells = [...Array.from({ length: first }, () => null), ...Array.from({ length }, (_, index) => index + 1)];

  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-border bg-white">
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div>
          <h2 className="text-xl font-light">Upcoming appointments</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{title}</p>
        </div>
        <Link href="/diary" className="flex items-center gap-1 text-xs font-medium text-primary">
          Diary <ChevronRight className="size-3" />
        </Link>
      </div>
      <div className="px-4 pt-3 pb-2">
        <div className="grid grid-cols-7 text-center text-[11px] text-muted-foreground">
          {DAYS.map((day, index) => (
            <span key={index} className="py-1">
              {day}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 text-center text-xs">
          {cells.map((day, index) => {
            if (!day) return <span key={`blank-${index}`} />;
            const iso = `${today.slice(0, 8)}${String(day).padStart(2, "0")}`;
            const isToday = iso === today;
            const weekend = index % 7 === 0 || index % 7 === 6;
            return (
              <span key={iso} className="flex flex-col items-center py-0.5">
                <span
                  className={`flex size-7 items-center justify-center rounded-full tabular-nums ${
                    isToday
                      ? "bg-ink text-ink-foreground shadow-[0_6px_14px_-6px_rgb(0_0_0/0.5)]"
                      : iso < today
                        ? "text-muted-foreground/50"
                        : weekend
                          ? "text-muted-foreground"
                          : ""
                  }`}
                >
                  {day}
                </span>
                <span className={`mt-px size-1 rounded-full ${booked.has(iso) && !isToday ? "bg-highlight ring-1 ring-foreground/20" : "bg-transparent"}`} />
              </span>
            );
          })}
        </div>
      </div>
      <div className="stagger flex-1 space-y-2 border-t border-border p-3">
        {appointments.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-muted-foreground">Nothing booked yet. Book from the diary.</p>
        ) : (
          appointments.map((item, index) => {
            const next = index === 0;
            return (
              <Link
                key={item.id}
                href="/diary"
                className={`flex items-center gap-3 rounded-2xl p-3 transition-[transform,box-shadow] duration-200 hover:-translate-y-px ${
                  next
                    ? "bg-ink text-ink-foreground shadow-[0_10px_22px_-12px_rgb(0_0_0/0.55)]"
                    : "border border-white/80 bg-white/70 hover:bg-white"
                }`}
              >
                <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${next ? "bg-highlight text-highlight-foreground" : "bg-secondary text-foreground"}`}>
                  <CalendarClock className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-medium">{item.patientName}</span>
                    {next ? <span className="rounded-full bg-highlight px-2 text-[10px] tracking-wide text-highlight-foreground">Next</span> : null}
                  </span>
                  <span className={`block truncate text-[11px] ${next ? "text-ink-foreground/70" : "text-muted-foreground"}`}>
                    {item.date === today ? "Today" : formatDay(item.date, "short")} · {item.start}–{end(item.start, item.minutes)}
                    {item.reason ? ` · ${item.reason}` : item.doctorName ? ` · ${item.doctorName}` : ""}
                  </span>
                </span>
              </Link>
            );
          })
        )}
      </div>
    </section>
  );
}
