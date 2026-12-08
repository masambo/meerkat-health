import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { internalMutation, mutation, MutationCtx, query } from "./_generated/server";
import {
  ADMIN_ROLES,
  assertDate,
  assertPractice,
  assertRole,
  audit,
  CLINICAL_ROLES,
  practiceIdOf,
  requireUser,
} from "./lib/auth";
import { CONSENT_SMS, windhoekToday } from "./lib/reference";

export const DEFAULT_START = "08:00";
export const DEFAULT_END = "17:00";
export const DEFAULT_DAYS = [1, 2, 3, 4, 5];
const ACTIVE = ["booked", "arrived", "completed"] as const;

export function toMinutes(time: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) throw new Error("Enter a time like 09:30.");
  return Number(match[1]) * 60 + Number(match[2]);
}

function fromMinutes(total: number) {
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** 0 = Sunday … 6 = Saturday, independent of the server's time zone. */
export function weekday(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function nextDay(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return next.toISOString().slice(0, 10);
}

export function hoursOf(doctor: Doc<"doctors">) {
  return {
    workStart: doctor.workStart ?? DEFAULT_START,
    workEnd: doctor.workEnd ?? DEFAULT_END,
    workDays: doctor.workDays ?? DEFAULT_DAYS,
  };
}

/** Returns the reason a booking cannot go ahead, or null when the slot is free. */
export function clash(
  doctor: Doc<"doctors">,
  date: string,
  start: string,
  minutes: number,
  existing: Pick<Doc<"appointments">, "_id" | "doctorId" | "patientId" | "start" | "minutes" | "status">[],
  patientId: Id<"patients">,
  ignore?: Id<"appointments">,
) {
  const hours = hoursOf(doctor);
  const from = toMinutes(start);
  const to = from + minutes;
  if (!hours.workDays.includes(weekday(date))) return `${doctor.name} does not work on this day.`;
  if (from < toMinutes(hours.workStart) || to > toMinutes(hours.workEnd)) {
    return `${doctor.name} works ${hours.workStart}–${hours.workEnd}.`;
  }
  for (const other of existing) {
    if (other._id === ignore || !(ACTIVE as readonly string[]).includes(other.status)) continue;
    const otherFrom = toMinutes(other.start);
    const overlaps = from < otherFrom + other.minutes && otherFrom < to;
    if (!overlaps) continue;
    if (other.doctorId === doctor._id) {
      return `${doctor.name} already has a booking at ${other.start}.`;
    }
    if (other.patientId === patientId) {
      return `This patient is already booked at ${other.start} with another provider.`;
    }
  }
  return null;
}

function checkLength(minutes: number) {
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 480 || minutes % 5 !== 0) {
    throw new Error("Choose a length between 5 minutes and 8 hours, in steps of 5.");
  }
}

async function activeDoctor(ctx: MutationCtx, doctorId: Id<"doctors">, practiceId: Id<"practices">) {
  const doctor = await ctx.db.get(doctorId);
  if (!doctor || doctor.practiceId !== practiceId || !doctor.active) {
    throw new Error("Choose an active provider.");
  }
  return doctor;
}

async function dayBookings(ctx: MutationCtx, practiceId: Id<"practices">, date: string) {
  return ctx.db
    .query("appointments")
    .withIndex("by_practice_date", (q) => q.eq("practiceId", practiceId).eq("date", date))
    .collect();
}

async function ownedAppointment(ctx: MutationCtx, token: string, appointmentId: Id<"appointments">) {
  const user = await requireUser(ctx, token);
  assertRole(user, CLINICAL_ROLES);
  const appointment = await ctx.db.get(appointmentId);
  if (!appointment) throw new Error("Appointment not found.");
  assertPractice(user, appointment.practiceId);
  return { user, appointment };
}

export const day = query({
  args: { token: v.string(), date: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    assertDate(args.date, "Date");
    const practiceId = practiceIdOf(user);
    const [doctors, appointments] = await Promise.all([
      ctx.db.query("doctors").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db
        .query("appointments")
        .withIndex("by_practice_date", (q) => q.eq("practiceId", practiceId).eq("date", args.date))
        .collect(),
    ]);
    const patients = await Promise.all(appointments.map((item) => ctx.db.get(item.patientId)));
    const day = weekday(args.date);
    return {
      doctors: doctors
        .filter((doctor) => doctor.active)
        .map((doctor) => {
          const hours = hoursOf(doctor);
          return {
            id: doctor._id,
            name: doctor.name,
            qualification: doctor.qualification,
            ...hours,
            working: hours.workDays.includes(day),
          };
        }),
      appointments: appointments
        .map((item, index) => {
          const patient = patients[index];
          return {
            id: item._id,
            doctorId: item.doctorId,
            patientId: item.patientId,
            patientName: patient ? `${patient.firstName} ${patient.lastName}` : "Patient",
            phone: patient?.phone ?? "",
            cashPatient: patient?.cashPatient ?? false,
            start: item.start,
            end: fromMinutes(toMinutes(item.start) + item.minutes),
            minutes: item.minutes,
            reason: item.reason ?? "",
            status: item.status,
            dailyEntryId: item.dailyEntryId ?? null,
          };
        })
        .sort((a, b) => a.start.localeCompare(b.start)),
    };
  },
});

export const forPatient = query({
  args: { token: v.string(), patientId: v.id("patients"), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const patient = await ctx.db.get(args.patientId);
    if (!patient) throw new Error("Patient not found.");
    assertPractice(user, patient.practiceId);
    const rows = await ctx.db
      .query("appointments")
      .withIndex("by_patient", (q) => q.eq("patientId", patient._id))
      .collect();
    const doctors = new Map<string, string>();
    for (const row of rows) {
      if (!doctors.has(row.doctorId)) doctors.set(row.doctorId, (await ctx.db.get(row.doctorId))?.name ?? "Provider");
    }
    return rows
      .filter((row) => row.date >= args.today && row.status === "booked")
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
      .map((row) => ({
        id: row._id,
        date: row.date,
        start: row.start,
        minutes: row.minutes,
        reason: row.reason ?? "",
        doctorName: doctors.get(row.doctorId) ?? "Provider",
      }));
  },
});

export const book = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    doctorId: v.id("doctors"),
    date: v.string(),
    start: v.string(),
    minutes: v.number(),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    assertDate(args.date, "Date");
    checkLength(args.minutes);
    const practiceId = practiceIdOf(user);
    const patient = await ctx.db.get(args.patientId);
    if (!patient || patient.practiceId !== practiceId) throw new Error("Patient not found.");
    const doctor = await activeDoctor(ctx, args.doctorId, practiceId);
    const problem = clash(doctor, args.date, args.start, args.minutes, await dayBookings(ctx, practiceId, args.date), patient._id);
    if (problem) throw new Error(problem);
    const id = await ctx.db.insert("appointments", {
      practiceId,
      patientId: patient._id,
      doctorId: doctor._id,
      date: args.date,
      start: args.start,
      minutes: args.minutes,
      reason: args.reason?.trim().slice(0, 200) || undefined,
      status: "booked",
      createdBy: user._id,
    });
    await audit(ctx, user, "Booked an appointment", `${patient.firstName} ${patient.lastName} · ${args.date} ${args.start}`);
    return id;
  },
});

export const move = mutation({
  args: {
    token: v.string(),
    appointmentId: v.id("appointments"),
    doctorId: v.id("doctors"),
    date: v.string(),
    start: v.string(),
    minutes: v.number(),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user, appointment } = await ownedAppointment(ctx, args.token, args.appointmentId);
    if (appointment.status !== "booked") throw new Error("Only a booked appointment can be moved.");
    assertDate(args.date, "Date");
    checkLength(args.minutes);
    const doctor = await activeDoctor(ctx, args.doctorId, appointment.practiceId);
    const problem = clash(
      doctor,
      args.date,
      args.start,
      args.minutes,
      await dayBookings(ctx, appointment.practiceId, args.date),
      appointment.patientId,
      appointment._id,
    );
    if (problem) throw new Error(problem);
    const moved = args.date !== appointment.date || args.start !== appointment.start;
    await ctx.db.patch(appointment._id, {
      doctorId: doctor._id,
      date: args.date,
      start: args.start,
      minutes: args.minutes,
      reason: args.reason?.trim().slice(0, 200) || undefined,
      reminderQueued: moved ? undefined : appointment.reminderQueued,
    });
    await audit(ctx, user, "Moved an appointment", `${args.date} ${args.start}`);
    return appointment._id;
  },
});

export const setStatus = mutation({
  args: {
    token: v.string(),
    appointmentId: v.id("appointments"),
    status: v.union(v.literal("cancelled"), v.literal("no_show"), v.literal("booked")),
  },
  handler: async (ctx, args) => {
    const { user, appointment } = await ownedAppointment(ctx, args.token, args.appointmentId);
    if (appointment.status === "arrived" || appointment.status === "completed") {
      throw new Error("The patient has already arrived. Update them on today's list.");
    }
    if (args.status === "booked") {
      const doctor = await activeDoctor(ctx, appointment.doctorId, appointment.practiceId);
      const problem = clash(
        doctor,
        appointment.date,
        appointment.start,
        appointment.minutes,
        await dayBookings(ctx, appointment.practiceId, appointment.date),
        appointment.patientId,
        appointment._id,
      );
      if (problem) throw new Error(problem);
    }
    await ctx.db.patch(appointment._id, { status: args.status });
    const verb = { cancelled: "Cancelled", no_show: "Marked a no-show for", booked: "Restored" }[args.status];
    await audit(ctx, user, `${verb} an appointment`, `${appointment.date} ${appointment.start}`);
    return appointment._id;
  },
});

/** Arrival puts the patient on that day's list, so the existing visit flow continues from there. */
export const arrive = mutation({
  args: { token: v.string(), appointmentId: v.id("appointments") },
  handler: async (ctx, args) => {
    const { user, appointment } = await ownedAppointment(ctx, args.token, args.appointmentId);
    if (appointment.status !== "booked") throw new Error("This appointment is not waiting for arrival.");
    const entries = await ctx.db
      .query("dailyEntries")
      .withIndex("by_practice_date", (q) => q.eq("practiceId", appointment.practiceId).eq("date", appointment.date))
      .collect();
    let entryId = entries.find((entry) => entry.patientId === appointment.patientId)?._id;
    if (entryId) {
      const entry = entries.find((item) => item._id === entryId)!;
      if (entry.status === "expected") await ctx.db.patch(entryId, { status: "arrived" });
    } else {
      entryId = await ctx.db.insert("dailyEntries", {
        practiceId: appointment.practiceId,
        patientId: appointment.patientId,
        doctorId: appointment.doctorId,
        date: appointment.date,
        status: "arrived",
        note: appointment.reason,
      });
    }
    await ctx.db.patch(appointment._id, { status: "arrived", dailyEntryId: entryId });
    await audit(ctx, user, "Checked in a booked patient", `${appointment.date} ${appointment.start}`);
    return entryId;
  },
});

export const saveHours = mutation({
  args: {
    token: v.string(),
    doctorId: v.id("doctors"),
    workStart: v.string(),
    workEnd: v.string(),
    workDays: v.array(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const doctor = await ctx.db.get(args.doctorId);
    if (!doctor) throw new Error("Provider not found.");
    assertPractice(user, doctor.practiceId);
    if (toMinutes(args.workEnd) <= toMinutes(args.workStart)) throw new Error("The day must end after it starts.");
    const days = [...new Set(args.workDays)].filter((day) => Number.isInteger(day) && day >= 0 && day <= 6).sort();
    if (!days.length) throw new Error("Choose at least one working day.");
    await ctx.db.patch(doctor._id, { workStart: args.workStart, workEnd: args.workEnd, workDays: days });
    await audit(ctx, user, "Updated diary hours", doctor.name);
    return doctor._id;
  },
});

export const queueReminders = internalMutation({
  args: {},
  handler: async (ctx) => {
    const tomorrow = nextDay(windhoekToday());
    const rows = await ctx.db.query("appointments").withIndex("by_date", (q) => q.eq("date", tomorrow)).collect();
    let queued = 0;
    for (const row of rows) {
      if (row.status !== "booked" || row.reminderQueued) continue;
      const patient = await ctx.db.get(row.patientId);
      if (!patient?.phone || patient.smsOptOut) continue;
      const consents = await ctx.db
        .query("consents")
        .withIndex("by_patient", (q) => q.eq("patientId", patient._id))
        .collect();
      const latest = consents
        .filter((consent) => consent.type === CONSENT_SMS)
        .sort((a, b) => b._creationTime - a._creationTime)[0];
      if (!latest?.granted) continue;
      const practice = await ctx.db.get(row.practiceId);
      await ctx.db.insert("messages", {
        practiceId: row.practiceId,
        patientId: patient._id,
        text: `${practice?.name ?? "Your practice"}: a reminder of your appointment tomorrow at ${row.start}. Please call the practice if you cannot attend. Reply STOP to opt out.`,
        status: "queued",
        time: Date.now(),
        channel: "sms",
      });
      await ctx.db.patch(row._id, { reminderQueued: true });
      queued += 1;
    }
    return queued;
  },
});
