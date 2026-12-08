import { v } from "convex/values";
import { assertDemoAllowed } from "./lib/demo";
import { mutation, query } from "./_generated/server";
import { anchorPatient, ensureDiagnoses, ensurePrices, ensureProvider, ensureTariffs } from "./lib/catalog";
import { addDays, OPTICAL_DIAGNOSES, OPTICAL_TARIFFS } from "./lib/reference";
import {
  assertDate,
  assertRole,
  audit,
  CLINICAL_ROLES,
  practiceIdOf,
  requireUser,
} from "./lib/auth";

const NEXT = { on_order: "ready_to_collect", ready_to_collect: "collected" } as const;

export const summary = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const [orders, patients] = await Promise.all([
      ctx.db.query("opticalOrders").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    const attention = orders
      .filter((order) => order.status !== "collected")
      .map((order) => ({
        id: order._id,
        patientName: names.get(order.patientId) ?? "Patient",
        description: order.description,
        item: order.item,
        supplier: order.supplier,
        orderedDate: order.orderedDate,
        status: order.status,
      }))
      .sort((a, b) => a.orderedDate.localeCompare(b.orderedDate));
    return {
      empty: orders.length === 0,
      ordered: orders.filter((order) => order.status === "on_order").length,
      ready: orders.filter((order) => order.status === "ready_to_collect").length,
      attention,
    };
  },
});

export const list = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const [orders, patients] = await Promise.all([
      ctx.db.query("opticalOrders").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id, `${patient.firstName} ${patient.lastName}`]));
    return orders
      .map((order) => ({
        id: order._id,
        patientId: order.patientId,
        patientName: names.get(order.patientId) ?? "Patient",
        item: order.item,
        description: order.description,
        supplier: order.supplier,
        orderedDate: order.orderedDate,
        status: order.status,
      }))
      .sort((a, b) => a.orderedDate.localeCompare(b.orderedDate) || a.description.localeCompare(b.description));
  },
});

export const ensureSamples = mutation({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    assertDemoAllowed();
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    assertDate(args.today, "Today");
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    if (!practice || practice.kind !== "optometry") {
      throw new Error("Set the workplace to Optometry practice before loading orders.");
    }
    await ensureTariffs(ctx, OPTICAL_TARIFFS);
    await ensureDiagnoses(ctx, OPTICAL_DIAGNOSES, "optometry");
    await ensurePrices(ctx, practiceId, OPTICAL_TARIFFS);
    await ensureProvider(ctx, practiceId, "Optometrist", "Sample Optometrist", "0007770000001");
    const orders = await ctx.db.query("opticalOrders").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    if (orders.length === 0) {
      const people = await anchorPatient(ctx, practiceId, user._id, args.today);
      const first = people[0];
      const second = people[1] ?? people[0];
      if (first && second) {
        await ctx.db.insert("opticalOrders", {
          practiceId,
          patientId: first._id,
          item: "spectacles",
          description: "Progressive spectacles",
          supplier: "Windhoek Optical Lab",
          orderedDate: addDays(args.today, -4),
          status: "on_order",
        });
        await ctx.db.insert("opticalOrders", {
          practiceId,
          patientId: second._id,
          item: "spectacles",
          description: "Single vision spectacles",
          supplier: "Windhoek Optical Lab",
          orderedDate: addDays(args.today, -10),
          status: "ready_to_collect",
        });
      }
    }
    await audit(ctx, user, "Loaded the sample orders", practice.name);
    return { loaded: true as const };
  },
});

export const create = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    item: v.union(v.literal("spectacles"), v.literal("contacts")),
    description: v.string(),
    supplier: v.string(),
    today: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    assertDate(args.today, "Today");
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    if (!practice || practice.kind !== "optometry") throw new Error("Spectacle orders belong to an optometry workplace.");
    const patient = await ctx.db.get(args.patientId);
    if (!patient || patient.practiceId !== practiceId) throw new Error("Patient not found.");
    const description = args.description.trim();
    const supplier = args.supplier.trim();
    if (!description || !supplier) throw new Error("Enter the order and the supplier.");
    const id = await ctx.db.insert("opticalOrders", {
      practiceId,
      patientId: patient._id,
      item: args.item,
      description,
      supplier,
      orderedDate: args.today,
      status: "on_order",
    });
    await audit(ctx, user, "Placed an optical order", `${patient.firstName} ${patient.lastName}`);
    return id;
  },
});

export const advance = mutation({
  args: { token: v.string(), orderId: v.id("opticalOrders") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const order = await ctx.db.get(args.orderId);
    if (!order || order.practiceId !== practiceId) throw new Error("Order not found.");
    const status = NEXT[order.status as keyof typeof NEXT];
    if (!status) throw new Error("This order has already been collected.");
    await ctx.db.patch(order._id, { status });
    await audit(ctx, user, status === "ready_to_collect" ? "Marked an order ready to collect" : "Marked an order collected", order.description);
    return order._id;
  },
});
