import { v } from "convex/values";
import { Doc, Id } from "./_generated/dataModel";
import { mutation, MutationCtx, query, QueryCtx } from "./_generated/server";
import { assertDemoAllowed } from "./lib/demo";
import { anchorPatient } from "./lib/catalog";
import { SHIFT_ROLES } from "./lib/reference";
import { ADMIN_ROLES, assertDate, assertRole, audit, BILLING_ROLES, CLINICAL_ROLES, practiceIdOf, requireUser } from "./lib/auth";

type Ctx = QueryCtx | MutationCtx;

/** Beds and shifts belong to a hospital; every call checks the workplace first. */
async function hospitalOf(ctx: Ctx, user: Doc<"users">) {
  const practiceId = practiceIdOf(user);
  const practice = await ctx.db.get(practiceId);
  if (!practice || practice.kind !== "hospital") throw new Error("Beds and shifts belong to a hospital workplace.");
  return practice;
}

async function bedIn(ctx: Ctx, practiceId: Id<"practices">, bedId: Id<"beds">) {
  const bed = await ctx.db.get(bedId);
  if (!bed || bed.practiceId !== practiceId) throw new Error("Bed not found.");
  return bed;
}

async function wardIn(ctx: Ctx, practiceId: Id<"practices">, wardId: Id<"wards">) {
  const ward = await ctx.db.get(wardId);
  if (!ward || ward.practiceId !== practiceId) throw new Error("Ward not found.");
  return ward;
}

const patientName = (patient: Doc<"patients"> | null) => (patient ? `${patient.firstName} ${patient.lastName}` : "Patient");

/** Every ward with its beds, and who is in each occupied bed. */
async function loadBoard(ctx: Ctx, practiceId: Id<"practices">) {
  const [wards, beds, admissions, patients] = await Promise.all([
    ctx.db.query("wards").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ctx.db.query("beds").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ctx.db.query("admissions").withIndex("by_practice_status", (q) => q.eq("practiceId", practiceId).eq("status", "admitted")).collect(),
    ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
  ]);
  const people = new Map(patients.map((patient) => [patient._id, patient]));
  const byBed = new Map(admissions.map((admission) => [admission.bedId, admission]));
  const wardName = new Map(wards.map((ward) => [ward._id, ward.name]));
  const order = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  const shaped = wards
    .sort((a, b) => order(a.name, b.name))
    .map((ward) => ({
      id: ward._id,
      name: ward.name,
      beds: beds
        .filter((bed) => bed.wardId === ward._id)
        .sort((a, b) => order(a.label, b.label))
        .map((bed) => {
          const admission = byBed.get(bed._id);
          return {
            id: bed._id,
            label: bed.label,
            status: bed.status,
            admission: admission
              ? {
                  id: admission._id,
                  patientId: admission.patientId,
                  patientName: patientName(people.get(admission.patientId) ?? null),
                  reason: admission.reason,
                  doctorName: admission.doctorName ?? null,
                  admittedDate: admission.admittedDate,
                }
              : null,
          };
        }),
    }));
  const count = (status: Doc<"beds">["status"]) => beds.filter((bed) => bed.status === status).length;
  return {
    wards: shaped,
    totals: { beds: beds.length, occupied: count("occupied"), free: count("free"), cleaning: count("cleaning"), closed: count("closed") },
    admissions: admissions
      .map((admission) => {
        const bed = beds.find((row) => row._id === admission.bedId);
        return {
          id: admission._id,
          patientId: admission.patientId,
          patientName: patientName(people.get(admission.patientId) ?? null),
          reason: admission.reason,
          admittedDate: admission.admittedDate,
          bedLabel: bed?.label ?? "Bed",
          wardName: bed ? (wardName.get(bed.wardId) ?? "Ward") : "Ward",
        };
      })
      .sort((a, b) => a.admittedDate.localeCompare(b.admittedDate)),
  };
}

export const board = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practice = await hospitalOf(ctx, user);
    return loadBoard(ctx, practice._id);
  },
});

/** The overview's hospital card: occupancy and who is admitted. */
export const summary = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practice = await hospitalOf(ctx, user);
    const board = await loadBoard(ctx, practice._id);
    return { empty: board.totals.beds === 0, ...board.totals, admissions: board.admissions };
  },
});

/* ---------------- Wards and beds ---------------- */

export const addWard = mutation({
  args: { token: v.string(), name: v.string(), beds: v.number() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const practice = await hospitalOf(ctx, user);
    const name = args.name.trim();
    if (!name) throw new Error("Name the ward.");
    if (!Number.isInteger(args.beds) || args.beds < 0 || args.beds > 100) throw new Error("A ward holds 0 to 100 beds.");
    const wards = await ctx.db.query("wards").withIndex("by_practice", (q) => q.eq("practiceId", practice._id)).collect();
    if (wards.some((ward) => ward.name.toLowerCase() === name.toLowerCase())) throw new Error("A ward with this name already exists.");
    const wardId = await ctx.db.insert("wards", { practiceId: practice._id, name });
    for (let index = 1; index <= args.beds; index++) {
      await ctx.db.insert("beds", { practiceId: practice._id, wardId, label: `Bed ${index}`, status: "free" });
    }
    await audit(ctx, user, "Added a ward", `${name} · ${args.beds} beds`);
    return wardId;
  },
});

export const removeWard = mutation({
  args: { token: v.string(), wardId: v.id("wards") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const practice = await hospitalOf(ctx, user);
    const ward = await wardIn(ctx, practice._id, args.wardId);
    const beds = await ctx.db.query("beds").withIndex("by_ward", (q) => q.eq("wardId", ward._id)).collect();
    if (beds.some((bed) => bed.status === "occupied")) throw new Error("Discharge or move the patients in this ward first.");
    for (const bed of beds) await ctx.db.delete(bed._id);
    await ctx.db.delete(ward._id);
    await audit(ctx, user, "Removed a ward", ward.name);
  },
});

export const addBed = mutation({
  args: { token: v.string(), wardId: v.id("wards"), label: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const practice = await hospitalOf(ctx, user);
    const ward = await wardIn(ctx, practice._id, args.wardId);
    const label = args.label.trim();
    if (!label) throw new Error("Name the bed.");
    const beds = await ctx.db.query("beds").withIndex("by_ward", (q) => q.eq("wardId", ward._id)).collect();
    if (beds.some((bed) => bed.label.toLowerCase() === label.toLowerCase())) throw new Error("This ward already has a bed with that name.");
    const bedId = await ctx.db.insert("beds", { practiceId: practice._id, wardId: ward._id, label, status: "free" });
    await audit(ctx, user, "Added a bed", `${ward.name} · ${label}`);
    return bedId;
  },
});

export const removeBed = mutation({
  args: { token: v.string(), bedId: v.id("beds") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const practice = await hospitalOf(ctx, user);
    const bed = await bedIn(ctx, practice._id, args.bedId);
    if (bed.status === "occupied") throw new Error("Discharge or move the patient in this bed first.");
    await ctx.db.delete(bed._id);
    await audit(ctx, user, "Removed a bed", bed.label);
  },
});

/** Free, to clean, or closed. An occupied bed only changes by admitting, moving or discharging. */
export const setBedStatus = mutation({
  args: { token: v.string(), bedId: v.id("beds"), status: v.union(v.literal("free"), v.literal("cleaning"), v.literal("closed")) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practice = await hospitalOf(ctx, user);
    const bed = await bedIn(ctx, practice._id, args.bedId);
    if (bed.status === "occupied") throw new Error("A patient is in this bed. Discharge or move them first.");
    await ctx.db.patch(bed._id, { status: args.status });
    const what = { free: "Marked a bed ready", cleaning: "Sent a bed for cleaning", closed: "Closed a bed" }[args.status];
    await audit(ctx, user, what, bed.label);
  },
});

/* ---------------- Admissions ---------------- */

export const admit = mutation({
  args: {
    token: v.string(),
    bedId: v.id("beds"),
    patientId: v.id("patients"),
    reason: v.string(),
    doctorName: v.optional(v.string()),
    today: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practice = await hospitalOf(ctx, user);
    assertDate(args.today, "Admission date");
    const bed = await bedIn(ctx, practice._id, args.bedId);
    if (bed.status !== "free") throw new Error("This bed is not free.");
    const patient = await ctx.db.get(args.patientId);
    if (!patient || patient.practiceId !== practice._id) throw new Error("Patient not found.");
    const current = await ctx.db
      .query("admissions")
      .withIndex("by_practice_status", (q) => q.eq("practiceId", practice._id).eq("status", "admitted"))
      .collect();
    if (current.some((admission) => admission.patientId === patient._id)) throw new Error("This patient is already admitted.");
    const reason = args.reason.trim();
    if (!reason) throw new Error("Enter the reason for admission.");
    const id = await ctx.db.insert("admissions", {
      practiceId: practice._id,
      patientId: patient._id,
      bedId: bed._id,
      reason,
      doctorName: args.doctorName?.trim() || undefined,
      admittedDate: args.today,
      status: "admitted",
    });
    await ctx.db.patch(bed._id, { status: "occupied" });
    await audit(ctx, user, "Admitted a patient", `${patientName(patient)} · ${bed.label}`);
    return id;
  },
});

/** Moves an admitted patient to another free bed; the bed they leave goes for cleaning. */
export const transfer = mutation({
  args: { token: v.string(), admissionId: v.id("admissions"), bedId: v.id("beds") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practice = await hospitalOf(ctx, user);
    const admission = await ctx.db.get(args.admissionId);
    if (!admission || admission.practiceId !== practice._id || admission.status !== "admitted") throw new Error("Admission not found.");
    const target = await bedIn(ctx, practice._id, args.bedId);
    if (target._id === admission.bedId) throw new Error("The patient is already in this bed.");
    if (target.status !== "free") throw new Error("Choose a free bed.");
    await ctx.db.patch(admission.bedId, { status: "cleaning" });
    await ctx.db.patch(target._id, { status: "occupied" });
    await ctx.db.patch(admission._id, { bedId: target._id });
    await audit(ctx, user, "Moved a patient to another bed", target.label);
  },
});

export const discharge = mutation({
  args: { token: v.string(), admissionId: v.id("admissions"), today: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practice = await hospitalOf(ctx, user);
    assertDate(args.today, "Discharge date");
    const admission = await ctx.db.get(args.admissionId);
    if (!admission || admission.practiceId !== practice._id || admission.status !== "admitted") throw new Error("Admission not found.");
    await ctx.db.patch(admission._id, {
      status: "discharged",
      dischargedDate: args.today,
      dischargeNote: args.note?.trim() || undefined,
    });
    await ctx.db.patch(admission.bedId, { status: "cleaning" });
    const patient = await ctx.db.get(admission.patientId);
    await audit(ctx, user, "Discharged a patient", patientName(patient));
  },
});

/* ---------------- Shifts ---------------- */

/** Shifts between two dates, the wards, and names to suggest when rostering. */
export const shifts = query({
  args: { token: v.string(), from: v.string(), to: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practice = await hospitalOf(ctx, user);
    assertDate(args.from, "From");
    assertDate(args.to, "To");
    const [rows, wards, doctors, users] = await Promise.all([
      ctx.db
        .query("shifts")
        .withIndex("by_practice_date", (q) => q.eq("practiceId", practice._id).gte("date", args.from).lte("date", args.to))
        .collect(),
      ctx.db.query("wards").withIndex("by_practice", (q) => q.eq("practiceId", practice._id)).collect(),
      ctx.db.query("doctors").withIndex("by_practice", (q) => q.eq("practiceId", practice._id)).collect(),
      ctx.db.query("users").withIndex("by_practice", (q) => q.eq("practiceId", practice._id)).collect(),
    ]);
    const names = new Set<string>();
    for (const doctor of doctors) if (doctor.active) names.add(doctor.name);
    for (const member of users) if (member.active) names.add(member.name);
    for (const row of rows) names.add(row.staffName);
    return {
      shifts: rows
        .map((row) => ({ id: row._id, date: row.date, period: row.period, wardId: row.wardId ?? null, staffName: row.staffName, staffRole: row.staffRole }))
        .sort((a, b) => a.date.localeCompare(b.date) || a.period.localeCompare(b.period) || a.staffName.localeCompare(b.staffName)),
      wards: wards.map((ward) => ({ id: ward._id, name: ward.name })).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
      team: [...names].sort((a, b) => a.localeCompare(b)),
      canEdit: BILLING_ROLES.includes(user.role),
    };
  },
});

const period = v.union(v.literal("day"), v.literal("night"));

export const addShift = mutation({
  args: { token: v.string(), date: v.string(), period, wardId: v.optional(v.id("wards")), staffName: v.string(), staffRole: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practice = await hospitalOf(ctx, user);
    assertDate(args.date, "Shift date");
    if (args.wardId) await wardIn(ctx, practice._id, args.wardId);
    const staffName = args.staffName.trim();
    if (!staffName) throw new Error("Enter who is working.");
    if (!(SHIFT_ROLES as readonly string[]).includes(args.staffRole)) throw new Error("Choose the staff role.");
    const same = await ctx.db
      .query("shifts")
      .withIndex("by_practice_date", (q) => q.eq("practiceId", practice._id).eq("date", args.date))
      .collect();
    if (same.some((row) => row.period === args.period && row.staffName.toLowerCase() === staffName.toLowerCase())) {
      throw new Error(`${staffName} is already on this ${args.period} shift.`);
    }
    const id = await ctx.db.insert("shifts", {
      practiceId: practice._id,
      date: args.date,
      period: args.period,
      wardId: args.wardId,
      staffName,
      staffRole: args.staffRole,
    });
    await audit(ctx, user, "Added a shift", `${staffName} · ${args.date} ${args.period}`);
    return id;
  },
});

export const removeShift = mutation({
  args: { token: v.string(), shiftId: v.id("shifts") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practice = await hospitalOf(ctx, user);
    const shift = await ctx.db.get(args.shiftId);
    if (!shift || shift.practiceId !== practice._id) throw new Error("Shift not found.");
    await ctx.db.delete(shift._id);
    await audit(ctx, user, "Removed a shift", `${shift.staffName} · ${shift.date} ${shift.period}`);
  },
});

function addDays(date: string, days: number) {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

/** Repeats last week's roster in this week, skipping anyone already rostered on the same shift. */
export const copyWeek = mutation({
  args: { token: v.string(), weekStart: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practice = await hospitalOf(ctx, user);
    assertDate(args.weekStart, "Week");
    const from = addDays(args.weekStart, -7);
    const [previous, current] = await Promise.all([
      ctx.db
        .query("shifts")
        .withIndex("by_practice_date", (q) => q.eq("practiceId", practice._id).gte("date", from).lte("date", addDays(from, 6)))
        .collect(),
      ctx.db
        .query("shifts")
        .withIndex("by_practice_date", (q) => q.eq("practiceId", practice._id).gte("date", args.weekStart).lte("date", addDays(args.weekStart, 6)))
        .collect(),
    ]);
    if (previous.length === 0) throw new Error("Last week has no shifts to copy.");
    const taken = new Set(current.map((row) => `${row.date}|${row.period}|${row.staffName.toLowerCase()}`));
    let copied = 0;
    for (const row of previous) {
      const date = addDays(row.date, 7);
      const key = `${date}|${row.period}|${row.staffName.toLowerCase()}`;
      if (taken.has(key)) continue;
      taken.add(key);
      await ctx.db.insert("shifts", { practiceId: practice._id, date, period: row.period, wardId: row.wardId, staffName: row.staffName, staffRole: row.staffRole });
      copied++;
    }
    await audit(ctx, user, "Copied last week's roster", `${copied} shifts from ${args.weekStart}`);
    return copied;
  },
});

/* ---------------- Samples ---------------- */

export const ensureSamples = mutation({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    assertDemoAllowed();
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    assertDate(args.today, "Today");
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    if (!practice || practice.kind !== "hospital") throw new Error("Set the workplace to Hospital before loading beds.");
    const wards = await ctx.db.query("wards").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    if (wards.length === 0) {
      const layout: [string, number][] = [
        ["General ward", 8],
        ["Maternity", 6],
        ["High care", 4],
      ];
      const bedIds: Id<"beds">[] = [];
      for (const [name, count] of layout) {
        const wardId = await ctx.db.insert("wards", { practiceId, name });
        for (let index = 1; index <= count; index++) {
          bedIds.push(await ctx.db.insert("beds", { practiceId, wardId, label: `Bed ${index}`, status: "free" }));
        }
      }
      const people = await anchorPatient(ctx, practiceId, user._id, args.today);
      const reasons = ["Pneumonia", "Post-operative care", "Labour", "Dehydration"];
      const beds = [bedIds[0], bedIds[3], bedIds[8], bedIds[14]];
      for (let index = 0; index < Math.min(people.length, beds.length); index++) {
        await ctx.db.insert("admissions", {
          practiceId,
          patientId: people[index]._id,
          bedId: beds[index],
          reason: reasons[index],
          admittedDate: addDays(args.today, -index),
          status: "admitted",
        });
        await ctx.db.patch(beds[index], { status: "occupied" });
      }
      await ctx.db.patch(bedIds[1], { status: "cleaning" });
      await ctx.db.patch(bedIds[17], { status: "closed" });
      const staff: [string, string, "day" | "night"][] = [
        ["Sister Ndapewa Shilongo", "Registered nurse", "day"],
        ["Johanna Amukoto", "Enrolled nurse", "day"],
        ["Dr Iyaloo Hamutenya", "Doctor", "day"],
        ["Sister Selma Nghidinwa", "Registered nurse", "night"],
        ["Paulus Haufiku", "Care worker", "night"],
      ];
      const firstWard = await ctx.db.query("wards").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).first();
      for (let day = -1; day <= 6; day++) {
        for (const [staffName, staffRole, when] of staff) {
          await ctx.db.insert("shifts", { practiceId, date: addDays(args.today, day), period: when, wardId: firstWard?._id, staffName, staffRole });
        }
      }
    }
    await audit(ctx, user, "Loaded the sample wards", practice.name);
    return { loaded: true as const };
  },
});
