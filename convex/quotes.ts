import { v } from "convex/values";
import { mutation, query, QueryCtx } from "./_generated/server";
import { Doc, Id } from "./_generated/dataModel";
import { assertOpen } from "./lib/period";
import { assertDate, assertRole, audit, BILLING_ROLES, nextNumber, practiceIdOf, requireUser } from "./lib/auth";
import { DEFAULT_VAT_RATE, vatIn } from "./lib/money";
import { windhoekToday } from "./lib/reference";

const line = v.object({
  description: v.string(),
  code: v.optional(v.string()),
  tooth: v.optional(v.number()),
  quantity: v.number(),
  unitPrice: v.number(),
  vatable: v.optional(v.boolean()),
});

type QuoteLine = Doc<"quotes">["lines"][number];
export type QuoteState = Doc<"quotes">["status"] | "expired";

const total = (lines: QuoteLine[]) => lines.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);

/** A quote past its date that nobody answered counts as expired. */
function stateOf(quote: Pick<Doc<"quotes">, "status" | "validUntil">, today: string): QuoteState {
  if ((quote.status === "draft" || quote.status === "sent") && quote.validUntil < today) return "expired";
  return quote.status;
}

function cleanLines(lines: QuoteLine[]) {
  if (!lines.length) throw new Error("Add at least one line to the quote.");
  if (lines.length > 100) throw new Error("A quote can have at most 100 lines.");
  return lines.map((item, index) => {
    const description = item.description.trim();
    if (!description) throw new Error(`Line ${index + 1} needs a description.`);
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 10_000) {
      throw new Error(`Line ${index + 1}: the quantity must be a whole number from 1.`);
    }
    if (!Number.isInteger(item.unitPrice) || item.unitPrice < 0 || item.unitPrice > 100_000_000) {
      throw new Error(`Line ${index + 1}: enter a valid price.`);
    }
    if (item.tooth !== undefined && (!Number.isInteger(item.tooth) || item.tooth < 11 || item.tooth > 85)) {
      throw new Error(`Line ${index + 1}: tooth numbers run from 11 to 85.`);
    }
    return {
      description: description.slice(0, 300),
      code: item.code?.trim() || undefined,
      tooth: item.tooth,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      vatable: item.vatable || undefined,
    };
  });
}

async function ownQuote(ctx: QueryCtx, practiceId: Id<"practices">, quoteId: Id<"quotes">) {
  const quote = await ctx.db.get(quoteId);
  if (!quote || quote.practiceId !== practiceId) throw new Error("Quote not found.");
  return quote;
}

/** Every quote, plus treatment plans written on visits that have not been turned into a quote yet. */
export const list = query({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const [quotes, patients, plans] = await Promise.all([
      ctx.db.query("quotes").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db
        .query("clinicalRecords")
        .withIndex("by_practice_type", (q) => q.eq("practiceId", practiceId).eq("type", "treatment_plan"))
        .collect(),
    ]);
    const names = new Map(patients.map((patient) => [patient._id as string, `${patient.firstName} ${patient.lastName}`]));
    const copied = new Set(quotes.map((quote) => quote.recordId).filter(Boolean) as string[]);
    return {
      quotes: quotes
        .map((quote) => ({
          id: quote._id,
          number: quote.number,
          patientId: quote.patientId,
          patientName: names.get(quote.patientId) ?? "Patient",
          date: quote.date,
          validUntil: quote.validUntil,
          total: total(quote.lines),
          lines: quote.lines.length,
          state: stateOf(quote, args.today),
          invoiceId: quote.invoiceId ?? null,
          createdAt: quote.createdAt,
        }))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
      plans: plans
        .filter((record) => !record.supersededBy && !copied.has(record._id) && record.content.type === "treatment_plan")
        .map((record) => {
          const content = record.content as Extract<Doc<"clinicalRecords">["content"], { type: "treatment_plan" }>;
          return {
            id: record._id,
            patientName: names.get(record.patientId) ?? "Patient",
            date: windhoekToday(record.time),
            validUntil: content.validUntil,
            total: content.items.reduce((sum, item) => sum + item.fee, 0),
            lines: content.items.length,
            time: record.time,
          };
        })
        .sort((a, b) => b.time - a.time),
    };
  },
});

export const get = query({
  args: { token: v.string(), quoteId: v.id("quotes"), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const quote = await ctx.db.get(args.quoteId);
    if (!quote || quote.practiceId !== practiceIdOf(user)) return null;
    const [patient, doctor, invoice, coverages] = await Promise.all([
      ctx.db.get(quote.patientId),
      quote.doctorId ? ctx.db.get(quote.doctorId) : Promise.resolve(null),
      quote.invoiceId ? ctx.db.get(quote.invoiceId) : Promise.resolve(null),
      ctx.db.query("coverages").withIndex("by_patient", (q) => q.eq("patientId", quote.patientId)).collect(),
    ]);
    const cover = coverages[0];
    return {
      ...quote,
      state: stateOf(quote, args.today),
      total: total(quote.lines),
      patient: patient
        ? {
            id: patient._id,
            name: `${patient.firstName} ${patient.lastName}`,
            lines: [
              patient.idNumber ? `ID ${patient.idNumber}` : "",
              patient.phone,
              patient.address ?? "",
              cover ? `Medical aid ${cover.fund}` : "",
            ].filter(Boolean),
          }
        : null,
      doctor: doctor ? { name: doctor.name, qualification: doctor.qualification, providerNumber: doctor.providerNumber } : null,
      invoiceNumber: invoice?.number ?? null,
    };
  },
});

export const save = mutation({
  args: {
    token: v.string(),
    quoteId: v.optional(v.id("quotes")),
    patientId: v.id("patients"),
    doctorId: v.optional(v.id("doctors")),
    date: v.string(),
    validUntil: v.string(),
    lines: v.array(line),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    assertDate(args.date, "Date");
    assertDate(args.validUntil, "Valid until");
    if (args.validUntil < args.date) throw new Error("A quote cannot expire before its date.");
    const patient = await ctx.db.get(args.patientId);
    if (!patient || patient.practiceId !== practiceId) throw new Error("Patient not found.");
    if (args.doctorId) {
      const doctor = await ctx.db.get(args.doctorId);
      if (!doctor || doctor.practiceId !== practiceId) throw new Error("Provider not found.");
    }
    const fields = {
      patientId: args.patientId,
      doctorId: args.doctorId,
      date: args.date,
      validUntil: args.validUntil,
      lines: cleanLines(args.lines),
      note: args.note?.trim().slice(0, 2000) || undefined,
    };
    if (args.quoteId) {
      const quote = await ownQuote(ctx, practiceId, args.quoteId);
      if (quote.status === "invoiced") throw new Error("This quote has been invoiced and can no longer change.");
      await ctx.db.patch(quote._id, fields);
      await audit(ctx, user, "Changed a quote", quote.number);
      return quote._id;
    }
    const year = Number(args.date.slice(0, 4));
    const number = `QUO-${year}-${String(await nextNumber(ctx, practiceId, `quote-${year}`, 1)).padStart(4, "0")}`;
    const id = await ctx.db.insert("quotes", {
      practiceId,
      ...fields,
      number,
      status: "draft",
      createdBy: user._id,
      createdAt: Date.now(),
    });
    await audit(ctx, user, "Created a quote", `${number} · ${patient.firstName} ${patient.lastName}`);
    return id;
  },
});

/** Copy a treatment plan written on a visit into a quote reception can manage. */
export const fromPlan = mutation({
  args: { token: v.string(), recordId: v.id("clinicalRecords"), today: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    assertDate(args.today, "Today");
    const record = await ctx.db.get(args.recordId);
    if (!record || record.practiceId !== practiceId || record.content.type !== "treatment_plan") {
      throw new Error("Treatment plan not found.");
    }
    const existing = await ctx.db.query("quotes").withIndex("by_patient", (q) => q.eq("patientId", record.patientId)).collect();
    const already = existing.find((quote) => quote.recordId === record._id);
    if (already) return already._id;
    const content = record.content;
    const date = windhoekToday(record.time);
    const year = Number(args.today.slice(0, 4));
    const number = `QUO-${year}-${String(await nextNumber(ctx, practiceId, `quote-${year}`, 1)).padStart(4, "0")}`;
    const id = await ctx.db.insert("quotes", {
      practiceId,
      patientId: record.patientId,
      doctorId: record.doctorId,
      number,
      date,
      validUntil: content.validUntil >= date ? content.validUntil : date,
      lines: cleanLines(
        content.items.map((item) => ({
          description: item.description,
          code: item.tariffCode,
          tooth: item.tooth || undefined,
          quantity: 1,
          unitPrice: item.fee,
        })),
      ),
      note: content.note,
      status: "draft",
      recordId: record._id,
      createdBy: user._id,
      createdAt: Date.now(),
    });
    await audit(ctx, user, "Created a quote from a treatment plan", number);
    return id;
  },
});

export const setStatus = mutation({
  args: {
    token: v.string(),
    quoteId: v.id("quotes"),
    status: v.union(v.literal("draft"), v.literal("sent"), v.literal("accepted"), v.literal("declined")),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const quote = await ownQuote(ctx, practiceIdOf(user), args.quoteId);
    if (quote.status === "invoiced") throw new Error("This quote has already been invoiced.");
    await ctx.db.patch(quote._id, { status: args.status });
    await audit(ctx, user, `Marked a quote ${args.status}`, quote.number);
    return quote._id;
  },
});

/** Bill the quoted work: a cash invoice with the same lines. */
export const toInvoice = mutation({
  args: { token: v.string(), quoteId: v.id("quotes"), today: v.string(), dueDate: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    assertDate(args.today, "Today");
    assertDate(args.dueDate, "Due date");
    const quote = await ownQuote(ctx, practiceId, args.quoteId);
    if (quote.status === "invoiced") throw new Error("This quote has already been invoiced.");
    if (quote.status === "declined") throw new Error("The patient declined this quote. Mark it accepted first.");
    await assertOpen(ctx, practiceId, args.today);
    const practice = await ctx.db.get(practiceId);
    const rate = practice?.vatRate ?? DEFAULT_VAT_RATE;
    const lines = quote.lines.map((item) => ({
      description: item.tooth ? `Tooth ${item.tooth}: ${item.description}` : item.description,
      code: item.code,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      vat: practice?.vatRegistered && item.vatable ? vatIn(item.quantity * item.unitPrice, rate) : 0,
    }));
    const amount = total(quote.lines);
    if (amount <= 0) throw new Error("A quote with nothing to charge cannot be invoiced.");
    const year = Number(args.today.slice(0, 4));
    const number = `INV-${year}-${String(await nextNumber(ctx, practiceId, `invoice-${year}`, 1)).padStart(4, "0")}`;
    const invoiceId = await ctx.db.insert("invoices", {
      practiceId,
      patientId: quote.patientId,
      number,
      kind: "cash",
      amount,
      vat: lines.reduce((sum, item) => sum + item.vat, 0),
      lines,
      status: "issued",
      issuedAt: Date.now(),
      dueDate: args.dueDate,
    });
    await ctx.db.patch(quote._id, { status: "invoiced", invoiceId });
    await audit(ctx, user, "Invoiced a quote", `${quote.number} → ${number}`);
    return invoiceId;
  },
});

export const remove = mutation({
  args: { token: v.string(), quoteId: v.id("quotes") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const quote = await ownQuote(ctx, practiceIdOf(user), args.quoteId);
    if (quote.status === "invoiced") throw new Error("An invoiced quote cannot be deleted.");
    await ctx.db.delete(quote._id);
    await audit(ctx, user, "Deleted a quote", quote.number);
    return null;
  },
});
