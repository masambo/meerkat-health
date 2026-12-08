import { v } from "convex/values";
import { cleanValues } from "./custom";
import { assertOpen } from "./lib/period";
import { Doc, Id } from "./_generated/dataModel";
import { mutation, MutationCtx, query } from "./_generated/server";
import {
  assertDate,
  assertRole,
  audit,
  BILLING_ROLES,
  CLINICAL_ROLES,
  nextNumber,
  practiceIdOf,
  requireUser,
} from "./lib/auth";
import { DEFAULT_VAT_RATE, paymentMethod, STOCK_CATEGORIES, vatIn } from "./lib/money";
import { addDays } from "./lib/reference";

const NO_EXPIRY = "9999-12-31";
const money = (value: number, name: string) => {
  if (!Number.isInteger(value) || value < 0) throw new Error(`${name} must be zero or more, in cents.`);
};
const whole = (value: number, name: string, min = 1) => {
  if (!Number.isInteger(value) || value < min) throw new Error(`${name} must be a whole number of at least ${min}.`);
};

async function ownItem(ctx: MutationCtx, user: Doc<"users">, itemId: Id<"stockItems">) {
  const item = await ctx.db.get(itemId);
  if (!item || item.practiceId !== practiceIdOf(user)) throw new Error("Stock item not found.");
  return item;
}

/** Take stock out, earliest expiry first. Expired batches are never used for sales or dispensing. */
export async function takeStock(
  ctx: MutationCtx,
  user: Doc<"users">,
  item: Doc<"stockItems">,
  quantity: number,
  kind: "sale" | "dispense" | "use",
  date: string,
  reference?: string,
) {
  const batches = (await ctx.db.query("stockBatches").withIndex("by_item", (q) => q.eq("itemId", item._id)).collect())
    .filter((batch) => batch.quantity > 0 && batch.expiry >= date)
    .sort((a, b) => a.expiry.localeCompare(b.expiry));
  const available = batches.reduce((sum, batch) => sum + batch.quantity, 0);
  if (available < quantity) throw new Error(`Only ${available} ${item.unit} of ${item.name} in date and in stock.`);
  let left = quantity;
  let cost = 0;
  for (const batch of batches) {
    if (left === 0) break;
    const take = Math.min(left, batch.quantity);
    left -= take;
    const unitCost = batch.unitCost ?? item.lastCost ?? 0;
    cost += take * unitCost;
    await ctx.db.patch(batch._id, { quantity: batch.quantity - take });
    await ctx.db.insert("stockMoves", {
      practiceId: item.practiceId,
      itemId: item._id,
      batchId: batch._id,
      kind,
      quantity: -take,
      unitCost,
      date,
      reference,
      userId: user._id,
      time: Date.now(),
    });
  }
  return cost;
}

async function addBatch(
  ctx: MutationCtx,
  user: Doc<"users">,
  item: Doc<"stockItems">,
  input: { quantity: number; unitCost: number; batchNumber?: string; expiry?: string; date: string; reference?: string },
) {
  if (item.tracksExpiry && !input.expiry) throw new Error(`${item.name} needs an expiry date.`);
  if (input.expiry) assertDate(input.expiry, "Expiry");
  const batchId = await ctx.db.insert("stockBatches", {
    practiceId: item.practiceId,
    code: item.code ?? item._id,
    description: item.name,
    batchNumber: input.batchNumber?.trim() || "NO-BATCH",
    expiry: input.expiry || NO_EXPIRY,
    quantity: input.quantity,
    unitPrice: item.sellPrice,
    unitCost: input.unitCost,
    itemId: item._id,
  });
  await ctx.db.insert("stockMoves", {
    practiceId: item.practiceId,
    itemId: item._id,
    batchId,
    kind: "receive",
    quantity: input.quantity,
    unitCost: input.unitCost,
    date: input.date,
    reference: input.reference,
    userId: user._id,
    time: Date.now(),
  });
  await ctx.db.patch(item._id, { lastCost: input.unitCost });
  return batchId;
}

/* ---------------- Items ---------------- */

export const items = query({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practiceId = practiceIdOf(user);
    const [items, batches, suppliers] = await Promise.all([
      ctx.db.query("stockItems").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("stockBatches").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("suppliers").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const soon = addDays(args.today, 90);
    const supplierName = new Map(suppliers.map((supplier) => [supplier._id as string, supplier.name]));
    const rows = items
      .map((item) => {
        const own = batches.filter((batch) => batch.itemId === item._id && batch.quantity > 0);
        const usable = own.filter((batch) => batch.expiry >= args.today);
        const onHand = usable.reduce((sum, batch) => sum + batch.quantity, 0);
        const expired = own.filter((batch) => batch.expiry < args.today).reduce((sum, batch) => sum + batch.quantity, 0);
        const expiring = usable.filter((batch) => batch.expiry <= soon).reduce((sum, batch) => sum + batch.quantity, 0);
        const value = own.reduce((sum, batch) => sum + batch.quantity * (batch.unitCost ?? item.lastCost ?? 0), 0);
        const nextExpiry = usable.filter((batch) => batch.expiry !== NO_EXPIRY).map((batch) => batch.expiry).sort()[0] ?? null;
        const status = onHand === 0 ? "out" : onHand <= item.reorderLevel ? "low" : expiring ? "expiring" : "ok";
        return {
          id: item._id,
          name: item.name,
          code: item.code ?? "",
          category: item.category,
          unit: item.unit,
          reorderLevel: item.reorderLevel,
          reorderQuantity: item.reorderQuantity,
          sellPrice: item.sellPrice,
          lastCost: item.lastCost ?? 0,
          vatable: item.vatable,
          tracksExpiry: item.tracksExpiry,
          supplierId: item.supplierId ?? null,
          supplier: item.supplierId ? supplierName.get(item.supplierId) ?? "" : "",
          active: item.active,
          custom: item.custom ?? {},
          onHand,
          expired,
          expiring,
          nextExpiry,
          value,
          status,
          batches: own
            .sort((a, b) => a.expiry.localeCompare(b.expiry))
            .map((batch) => ({
              id: batch._id,
              batchNumber: batch.batchNumber,
              expiry: batch.expiry === NO_EXPIRY ? null : batch.expiry,
              quantity: batch.quantity,
              unitCost: batch.unitCost ?? 0,
            })),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    const unlinked = batches.filter((batch) => !batch.itemId && batch.quantity > 0).length;
    return {
      items: rows,
      unlinked,
      totals: {
        value: rows.reduce((sum, row) => sum + row.value, 0),
        low: rows.filter((row) => row.active && (row.status === "low" || row.status === "out")).length,
        expiring: rows.filter((row) => row.expiring > 0).length,
        expired: rows.filter((row) => row.expired > 0).length,
      },
    };
  },
});

export const saveItem = mutation({
  args: {
    token: v.string(),
    itemId: v.optional(v.id("stockItems")),
    name: v.string(),
    code: v.optional(v.string()),
    category: v.string(),
    unit: v.string(),
    reorderLevel: v.number(),
    reorderQuantity: v.number(),
    sellPrice: v.number(),
    vatable: v.boolean(),
    tracksExpiry: v.boolean(),
    supplierId: v.optional(v.id("suppliers")),
    active: v.boolean(),
    custom: v.optional(v.record(v.string(), v.string())),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const name = args.name.trim();
    const extraFields = (await ctx.db.query("customFields").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect()).filter(
      (field) => field.entity === "stock_item" && field.active,
    );
    const custom = args.custom ? cleanValues(extraFields, args.custom) : undefined;
    if (!name) throw new Error("Give the item a name.");
    whole(args.reorderLevel, "Reorder level", 0);
    whole(args.reorderQuantity, "Reorder quantity", 0);
    money(args.sellPrice, "Selling price");
    if (args.supplierId) {
      const supplier = await ctx.db.get(args.supplierId);
      if (!supplier || supplier.practiceId !== practiceId) throw new Error("Supplier not found.");
    }
    const category = args.category.trim() || "Other";
    const practice = await ctx.db.get(practiceId);
    if (!(STOCK_CATEGORIES as readonly string[]).includes(category) && !(practice?.stockCategories ?? []).includes(category)) {
      await ctx.db.patch(practiceId, { stockCategories: [...(practice?.stockCategories ?? []), category] });
    }
    const fields = {
      name,
      code: args.code?.trim() || undefined,
      category,
      unit: args.unit.trim() || "each",
      reorderLevel: args.reorderLevel,
      reorderQuantity: args.reorderQuantity,
      sellPrice: args.sellPrice,
      vatable: args.vatable,
      tracksExpiry: args.tracksExpiry,
      supplierId: args.supplierId,
      active: args.active,
      ...(custom ? { custom } : {}),
    };
    const existing = await ctx.db.query("stockItems").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    if (existing.some((item) => item._id !== args.itemId && item.name.toLowerCase() === name.toLowerCase())) {
      throw new Error("An item with that name already exists.");
    }
    if (args.itemId) {
      await ownItem(ctx, user, args.itemId);
      await ctx.db.patch(args.itemId, fields);
      for (const batch of await ctx.db.query("stockBatches").withIndex("by_item", (q) => q.eq("itemId", args.itemId)).collect()) {
        await ctx.db.patch(batch._id, { unitPrice: args.sellPrice, description: name });
      }
      await audit(ctx, user, "Updated a stock item", name);
      return args.itemId;
    }
    const id = await ctx.db.insert("stockItems", { practiceId, ...fields });
    await audit(ctx, user, "Added a stock item", name);
    return id;
  },
});

/** Bring batches loaded on the pharmacy shelf into the stock catalogue. */
export const linkShelf = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const batches = (await ctx.db.query("stockBatches").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect()).filter(
      (batch) => !batch.itemId,
    );
    const items = await ctx.db.query("stockItems").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    let linked = 0;
    for (const batch of batches) {
      let item = items.find((row) => row.code === batch.code);
      if (!item) {
        const id = await ctx.db.insert("stockItems", {
          practiceId,
          name: batch.description,
          code: batch.code,
          category: "Medicine",
          unit: "each",
          reorderLevel: 10,
          reorderQuantity: 50,
          sellPrice: batch.unitPrice,
          lastCost: Math.round(batch.unitPrice * 0.7),
          vatable: true,
          tracksExpiry: true,
          active: true,
        });
        item = (await ctx.db.get(id))!;
        items.push(item);
      }
      await ctx.db.patch(batch._id, { itemId: item._id, unitCost: batch.unitCost ?? Math.round(batch.unitPrice * 0.7) });
      linked += 1;
    }
    if (linked) await audit(ctx, user, "Linked shelf batches to stock items", `${linked} batches`);
    return linked;
  },
});

export const receive = mutation({
  args: {
    token: v.string(),
    itemId: v.id("stockItems"),
    quantity: v.number(),
    unitCost: v.number(),
    batchNumber: v.optional(v.string()),
    expiry: v.optional(v.string()),
    date: v.string(),
    reference: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.date, "Date received");
    whole(args.quantity, "Quantity");
    money(args.unitCost, "Unit cost");
    const item = await ownItem(ctx, user, args.itemId);
    await assertOpen(ctx, item.practiceId, args.date);
    const id = await addBatch(ctx, user, item, args);
    await audit(ctx, user, "Received stock", `${args.quantity} ${item.unit} ${item.name}`);
    return id;
  },
});

/** Stock used in the practice, written off, returned or corrected after a count. */
export const adjust = mutation({
  args: {
    token: v.string(),
    batchId: v.id("stockBatches"),
    kind: v.union(v.literal("use"), v.literal("write_off"), v.literal("count"), v.literal("return")),
    quantity: v.number(),
    date: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    assertDate(args.date, "Date");
    const batch = await ctx.db.get(args.batchId);
    if (!batch || batch.practiceId !== practiceIdOf(user) || !batch.itemId) throw new Error("Batch not found.");
    await assertOpen(ctx, batch.practiceId, args.date);
    const item = await ownItem(ctx, user, batch.itemId);
    let change: number;
    if (args.kind === "count") {
      whole(args.quantity, "Counted quantity", 0);
      change = args.quantity - batch.quantity;
      if (change === 0) throw new Error("The count matches what is on record. Nothing to change.");
      if (!args.note?.trim()) throw new Error("Say why the count differs.");
    } else {
      whole(args.quantity, "Quantity");
      if (args.quantity > batch.quantity) throw new Error(`Only ${batch.quantity} in this batch.`);
      if (args.kind === "write_off" && !args.note?.trim()) throw new Error("Give a reason for the write-off.");
      change = -args.quantity;
    }
    await ctx.db.patch(batch._id, { quantity: batch.quantity + change });
    await ctx.db.insert("stockMoves", {
      practiceId: batch.practiceId,
      itemId: item._id,
      batchId: batch._id,
      kind: args.kind,
      quantity: change,
      unitCost: batch.unitCost ?? item.lastCost ?? 0,
      date: args.date,
      note: args.note?.trim() || undefined,
      userId: user._id,
      time: Date.now(),
    });
    await audit(ctx, user, `Stock ${args.kind.replace("_", " ")}`, `${change > 0 ? "+" : ""}${change} ${item.name}`);
    return change;
  },
});

export const moves = query({
  args: { token: v.string(), itemId: v.id("stockItems") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const item = await ctx.db.get(args.itemId);
    if (!item || item.practiceId !== practiceIdOf(user)) throw new Error("Stock item not found.");
    const rows = await ctx.db.query("stockMoves").withIndex("by_item", (q) => q.eq("itemId", item._id)).collect();
    const people = new Map<string, string>();
    for (const row of rows) if (!people.has(row.userId)) people.set(row.userId, (await ctx.db.get(row.userId))?.name ?? "Staff");
    return rows
      .sort((a, b) => b.time - a.time)
      .slice(0, 200)
      .map((row) => ({ ...row, who: people.get(row.userId) ?? "Staff" }));
  },
});

/* ---------------- Suppliers ---------------- */

export const suppliers = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const [rows, expenses] = await Promise.all([
      ctx.db.query("suppliers").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("expenses").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    return rows
      .map((supplier) => ({
        ...supplier,
        owing: expenses
          .filter((expense) => expense.supplierId === supplier._id && expense.status === "unpaid")
          .reduce((sum, expense) => sum + expense.amount, 0),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const saveSupplier = mutation({
  args: {
    token: v.string(),
    supplierId: v.optional(v.id("suppliers")),
    name: v.string(),
    contact: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    vatNumber: v.optional(v.string()),
    accountNumber: v.optional(v.string()),
    paymentTermsDays: v.number(),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const name = args.name.trim();
    if (!name) throw new Error("Give the supplier a name.");
    whole(args.paymentTermsDays, "Payment terms", 0);
    const clean = (value?: string) => value?.trim() || undefined;
    const fields = {
      name,
      contact: clean(args.contact),
      phone: clean(args.phone),
      email: clean(args.email),
      vatNumber: clean(args.vatNumber),
      accountNumber: clean(args.accountNumber),
      paymentTermsDays: args.paymentTermsDays,
      active: args.active,
    };
    if (args.supplierId) {
      const supplier = await ctx.db.get(args.supplierId);
      if (!supplier || supplier.practiceId !== practiceId) throw new Error("Supplier not found.");
      await ctx.db.patch(supplier._id, fields);
      await audit(ctx, user, "Updated a supplier", name);
      return supplier._id;
    }
    const id = await ctx.db.insert("suppliers", { practiceId, ...fields });
    await audit(ctx, user, "Added a supplier", name);
    return id;
  },
});

/* ---------------- Purchase orders ---------------- */

export const orders = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const [orders, items, suppliers] = await Promise.all([
      ctx.db.query("purchaseOrders").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("stockItems").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("suppliers").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const itemById = new Map(items.map((item) => [item._id as string, item]));
    const supplierById = new Map(suppliers.map((supplier) => [supplier._id as string, supplier]));
    return orders
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((order) => ({
        id: order._id,
        number: order.number,
        status: order.status,
        supplierId: order.supplierId,
        supplier: supplierById.get(order.supplierId)?.name ?? "Supplier",
        supplierEmail: supplierById.get(order.supplierId)?.email ?? "",
        orderedOn: order.orderedOn ?? null,
        expectedOn: order.expectedOn ?? null,
        note: order.note ?? "",
        total: order.lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0),
        lines: order.lines.map((line) => {
          const item = itemById.get(line.itemId);
          return { ...line, name: item?.name ?? "Item", unit: item?.unit ?? "", tracksExpiry: item?.tracksExpiry ?? false };
        }),
      }));
  },
});

const orderLine = v.object({ itemId: v.id("stockItems"), quantity: v.number(), unitCost: v.number() });

export const createOrder = mutation({
  args: {
    token: v.string(),
    supplierId: v.id("suppliers"),
    lines: v.array(orderLine),
    expectedOn: v.optional(v.string()),
    note: v.optional(v.string()),
    today: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.today, "Today");
    if (args.expectedOn) assertDate(args.expectedOn, "Expected on");
    const practiceId = practiceIdOf(user);
    const supplier = await ctx.db.get(args.supplierId);
    if (!supplier || supplier.practiceId !== practiceId) throw new Error("Supplier not found.");
    if (!args.lines.length) throw new Error("Add at least one item to the order.");
    const seen = new Set<string>();
    for (const line of args.lines) {
      await ownItem(ctx, user, line.itemId);
      if (seen.has(line.itemId)) throw new Error("Each item can appear once on an order.");
      seen.add(line.itemId);
      whole(line.quantity, "Order quantity");
      money(line.unitCost, "Unit cost");
    }
    const year = Number(args.today.slice(0, 4));
    const number = `PO-${year}-${String(await nextNumber(ctx, practiceId, `po-${year}`, 1)).padStart(4, "0")}`;
    const id = await ctx.db.insert("purchaseOrders", {
      practiceId,
      supplierId: supplier._id,
      number,
      status: "draft",
      lines: args.lines.map((line) => ({ ...line, received: 0 })),
      expectedOn: args.expectedOn,
      note: args.note?.trim() || undefined,
      createdAt: Date.now(),
    });
    await audit(ctx, user, "Drafted a purchase order", `${number} · ${supplier.name}`);
    return { id, number };
  },
});

/** One draft order per supplier for everything at or below its reorder level. */
export const draftReorders = mutation({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.today, "Today");
    const practiceId = practiceIdOf(user);
    const [items, batches, orders] = await Promise.all([
      ctx.db.query("stockItems").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("stockBatches").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("purchaseOrders").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ]);
    const onOrder = new Set(
      orders
        .filter((order) => ["draft", "ordered", "part_received"].includes(order.status))
        .flatMap((order) => order.lines.map((line) => line.itemId as string)),
    );
    const bySupplier = new Map<Id<"suppliers">, { itemId: Id<"stockItems">; quantity: number; unitCost: number; received: number }[]>();
    let skipped = 0;
    for (const item of items) {
      if (!item.active || onOrder.has(item._id)) continue;
      const onHand = batches
        .filter((batch) => batch.itemId === item._id && batch.expiry >= args.today)
        .reduce((sum, batch) => sum + batch.quantity, 0);
      if (onHand > item.reorderLevel) continue;
      if (!item.supplierId) {
        skipped += 1;
        continue;
      }
      const list = bySupplier.get(item.supplierId) ?? [];
      list.push({ itemId: item._id, quantity: Math.max(item.reorderQuantity, item.reorderLevel - onHand + 1), unitCost: item.lastCost ?? 0, received: 0 });
      bySupplier.set(item.supplierId, list);
    }
    const year = Number(args.today.slice(0, 4));
    const numbers: string[] = [];
    for (const [supplierId, lines] of bySupplier) {
      const number = `PO-${year}-${String(await nextNumber(ctx, practiceId, `po-${year}`, 1)).padStart(4, "0")}`;
      await ctx.db.insert("purchaseOrders", { practiceId, supplierId, number, status: "draft", lines, createdAt: Date.now() });
      numbers.push(number);
    }
    if (numbers.length) await audit(ctx, user, "Drafted reorders", numbers.join(", "));
    return { orders: numbers, skipped };
  },
});

export const setOrderStatus = mutation({
  args: { token: v.string(), orderId: v.id("purchaseOrders"), status: v.union(v.literal("ordered"), v.literal("cancelled")), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const order = await ctx.db.get(args.orderId);
    if (!order || order.practiceId !== practiceIdOf(user)) throw new Error("Order not found.");
    if (args.status === "ordered" && order.status !== "draft") throw new Error("Only a draft can be sent.");
    if (args.status === "cancelled" && order.lines.some((line) => line.received > 0)) {
      throw new Error("Goods were already received on this order. Close it by receiving the rest or leave it part received.");
    }
    if (order.status === "received" || order.status === "cancelled") throw new Error("This order is closed.");
    await ctx.db.patch(order._id, { status: args.status, orderedOn: args.status === "ordered" ? args.today : order.orderedOn });
    await audit(ctx, user, args.status === "ordered" ? "Sent a purchase order" : "Cancelled a purchase order", order.number);
    return order._id;
  },
});

/** Goods received: adds batches, updates the order and, if asked, books the supplier's bill. */
export const receiveOrder = mutation({
  args: {
    token: v.string(),
    orderId: v.id("purchaseOrders"),
    date: v.string(),
    supplierInvoice: v.optional(v.string()),
    createBill: v.boolean(),
    lines: v.array(
      v.object({
        index: v.number(),
        quantity: v.number(),
        unitCost: v.number(),
        batchNumber: v.optional(v.string()),
        expiry: v.optional(v.string()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.date, "Date received");
    const order = await ctx.db.get(args.orderId);
    const practiceId = practiceIdOf(user);
    if (!order || order.practiceId !== practiceId) throw new Error("Order not found.");
    if (!["ordered", "part_received", "draft"].includes(order.status)) throw new Error("This order is closed.");
    await assertOpen(ctx, practiceId, args.date);
    const practice = await ctx.db.get(practiceId);
    const supplier = await ctx.db.get(order.supplierId);
    const rate = practice?.vatRate ?? DEFAULT_VAT_RATE;
    const lines = order.lines.map((line) => ({ ...line }));
    let net = 0;
    let vat = 0;
    for (const input of args.lines) {
      if (input.quantity === 0) continue;
      const line = lines[input.index];
      if (!line) throw new Error("That line is not on the order.");
      whole(input.quantity, "Quantity received");
      money(input.unitCost, "Unit cost");
      if (line.received + input.quantity > line.quantity) {
        throw new Error("More was received than ordered. Add a new order for the extra.");
      }
      const item = await ownItem(ctx, user, line.itemId);
      await addBatch(ctx, user, item, {
        quantity: input.quantity,
        unitCost: input.unitCost,
        batchNumber: input.batchNumber,
        expiry: input.expiry,
        date: args.date,
        reference: order.number,
      });
      line.received += input.quantity;
      line.unitCost = input.unitCost;
      const lineNet = input.quantity * input.unitCost;
      net += lineNet;
      if (item.vatable) vat += Math.round((lineNet * rate) / 10_000);
    }
    if (net === 0 && !args.lines.some((line) => line.quantity > 0)) throw new Error("Enter what was received.");
    const complete = lines.every((line) => line.received >= line.quantity);
    await ctx.db.patch(order._id, {
      lines,
      status: complete ? "received" : "part_received",
      orderedOn: order.orderedOn ?? args.date,
    });
    let expenseId: Id<"expenses"> | null = null;
    if (args.createBill && net + vat > 0) {
      expenseId = await ctx.db.insert("expenses", {
        practiceId,
        supplierId: order.supplierId,
        payee: supplier?.name ?? "Supplier",
        category: "Stock and medicines",
        date: args.date,
        dueDate: addDays(args.date, supplier?.paymentTermsDays ?? 30),
        reference: args.supplierInvoice?.trim() || order.number,
        amount: net + vat,
        vat,
        status: "unpaid",
        purchaseOrderId: order._id,
        stock: true,
        createdAt: Date.now(),
      });
    }
    await audit(ctx, user, "Received goods", `${order.number}${complete ? " (complete)" : " (part)"}`);
    return { complete, expenseId, total: net + vat };
  },
});

/* ---------------- Counter sales ---------------- */

export const sell = mutation({
  args: {
    token: v.string(),
    patientId: v.id("patients"),
    date: v.string(),
    lines: v.array(v.object({ itemId: v.id("stockItems"), quantity: v.number() })),
    pay: v.optional(v.object({ method: paymentMethod, reference: v.optional(v.string()) })),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.date, "Date");
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    const patient = await ctx.db.get(args.patientId);
    if (!patient || patient.practiceId !== practiceId) throw new Error("Patient not found.");
    if (!args.lines.length) throw new Error("Add at least one item.");
    await assertOpen(ctx, practiceId, args.date);
    const rate = practice?.vatRate ?? DEFAULT_VAT_RATE;
    const year = Number(args.date.slice(0, 4));
    const number = `INV-${year}-${String(await nextNumber(ctx, practiceId, `invoice-${year}`, 1)).padStart(4, "0")}`;
    const lines = [];
    for (const input of args.lines) {
      whole(input.quantity, "Quantity");
      const item = await ownItem(ctx, user, input.itemId);
      if (!item.active) throw new Error(`${item.name} is not active.`);
      await takeStock(ctx, user, item, input.quantity, "sale", args.date, number);
      const gross = item.sellPrice * input.quantity;
      lines.push({
        description: item.name,
        code: item.code,
        itemId: item._id,
        quantity: input.quantity,
        unitPrice: item.sellPrice,
        vat: practice?.vatRegistered && item.vatable ? vatIn(gross, rate) : 0,
      });
    }
    const amount = lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
    const invoiceId = await ctx.db.insert("invoices", {
      practiceId,
      patientId: patient._id,
      number,
      kind: "sale",
      amount,
      vat: lines.reduce((sum, line) => sum + line.vat, 0),
      lines,
      status: args.pay ? "paid" : "issued",
      issuedAt: Date.now(),
      dueDate: args.date,
    });
    let paymentId: Id<"payments"> | null = null;
    if (args.pay) {
      const receipt = `RCT-${year}-${String(await nextNumber(ctx, practiceId, `receipt-${year}`, 1)).padStart(4, "0")}`;
      paymentId = await ctx.db.insert("payments", {
        practiceId,
        patientId: patient._id,
        invoiceId,
        amount,
        date: args.date,
        source: "patient",
        method: args.pay.method,
        reference: args.pay.reference?.trim() || undefined,
        receiptNumber: receipt,
        receivedBy: user._id,
      });
    }
    await audit(ctx, user, "Counter sale", `${number} · ${patient.firstName} ${patient.lastName}`);
    return { invoiceId, number, paymentId };
  },
});

export const categories = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, CLINICAL_ROLES);
    const practice = await ctx.db.get(practiceIdOf(user));
    return [...STOCK_CATEGORIES.filter((name) => name !== "Other"), ...(practice?.stockCategories ?? []), "Other"];
  },
});
