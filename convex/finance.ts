import { v } from "convex/values";
import { assertOpen } from "./lib/period";
import { Doc, Id } from "./_generated/dataModel";
import { mutation, MutationCtx, query, QueryCtx } from "./_generated/server";
import {
  ADMIN_ROLES,
  assertDate,
  assertRole,
  audit,
  BILLING_ROLES,
  nextNumber,
  practiceIdOf,
  requireUser,
} from "./lib/auth";
import { accountOf, DEFAULT_VAT_RATE, METHODS, PaymentMethod, paymentMethod } from "./lib/money";
import { windhoekToday } from "./lib/reference";

export async function receiptNumber(ctx: MutationCtx, practiceId: Id<"practices">, date: string) {
  const year = Number(date.slice(0, 4));
  return `RCT-${year}-${String(await nextNumber(ctx, practiceId, `receipt-${year}`, 1)).padStart(4, "0")}`;
}

const methodOf = (payment: Doc<"payments">): PaymentMethod =>
  payment.method ?? (payment.source === "patient" ? "cash" : "eft");

async function load(ctx: QueryCtx, practiceId: Id<"practices">) {
  const [payments, expenses, cashUps, invoices, patients] = await Promise.all([
    ctx.db.query("payments").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ctx.db.query("expenses").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ctx.db.query("cashUps").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ctx.db.query("invoices").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
    ctx.db.query("patients").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
  ]);
  return {
    payments,
    expenses,
    cashUps,
    invoices,
    names: new Map(patients.map((patient) => [patient._id as string, `${patient.firstName} ${patient.lastName}`])),
  };
}

/* ---------------- Taking payment on an invoice ---------------- */

export const takePayment = mutation({
  args: {
    token: v.string(),
    invoiceId: v.id("invoices"),
    amount: v.number(),
    method: paymentMethod,
    date: v.string(),
    reference: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.date, "Payment date");
    if (!Number.isInteger(args.amount) || args.amount <= 0) throw new Error("Enter the amount received.");
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.practiceId !== practiceIdOf(user)) throw new Error("Invoice not found.");
    await assertOpen(ctx, invoice.practiceId, args.date);
    if (invoice.status !== "issued") throw new Error(invoice.status === "paid" ? "This invoice is already paid." : "This invoice was voided.");
    const paid = (await ctx.db.query("payments").withIndex("by_patient", (q) => q.eq("patientId", invoice.patientId)).collect())
      .filter((payment) => payment.invoiceId === invoice._id)
      .reduce((sum, payment) => sum + payment.amount, 0);
    const outstanding = invoice.amount - paid;
    if (args.amount > outstanding) throw new Error(`Only ${(outstanding / 100).toFixed(2)} is outstanding on this invoice.`);
    if (args.method !== "cash" && args.method !== "card" && !args.reference?.trim()) {
      throw new Error("Add the transaction or cheque reference.");
    }
    const receipt = await receiptNumber(ctx, invoice.practiceId, args.date);
    const id = await ctx.db.insert("payments", {
      practiceId: invoice.practiceId,
      patientId: invoice.patientId,
      invoiceId: invoice._id,
      amount: args.amount,
      date: args.date,
      source: "patient",
      method: args.method,
      reference: args.reference?.trim() || undefined,
      receiptNumber: receipt,
      receivedBy: user._id,
    });
    if (args.amount === outstanding) await ctx.db.patch(invoice._id, { status: "paid" });
    await audit(ctx, user, "Took a payment", `${receipt} · ${invoice.number}`);
    return { paymentId: id, receipt, settled: args.amount === outstanding };
  },
});

/** A printable receipt. */
export const receipt = query({
  args: { token: v.string(), paymentId: v.id("payments") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const payment = await ctx.db.get(args.paymentId);
    if (!payment || payment.practiceId !== practiceIdOf(user)) return null;
    const [practice, patient, invoice, clerk] = await Promise.all([
      ctx.db.get(payment.practiceId),
      ctx.db.get(payment.patientId),
      payment.invoiceId ? ctx.db.get(payment.invoiceId) : Promise.resolve(null),
      payment.receivedBy ? ctx.db.get(payment.receivedBy) : Promise.resolve(null),
    ]);
    let balance: number | null = null;
    if (invoice) {
      const paid = (await ctx.db.query("payments").withIndex("by_patient", (q) => q.eq("patientId", invoice.patientId)).collect())
        .filter((row) => row.invoiceId === invoice._id && row._creationTime <= payment._creationTime)
        .reduce((sum, row) => sum + row.amount, 0);
      balance = invoice.status === "void" ? 0 : invoice.amount - paid;
    }
    return {
      number: payment.receiptNumber ?? `PMT-${payment._id.slice(-6).toUpperCase()}`,
      date: payment.date,
      amount: payment.amount,
      method: methodOf(payment),
      reference: payment.reference ?? payment.payrunReference ?? "",
      practice: practice
        ? { name: practice.name, address: practice.address, city: practice.city, phone: practice.phone, email: practice.email, practiceNumber: practice.practiceNumber, vatNumber: practice.vatRegistered ? practice.vatNumber ?? "" : "" }
        : null,
      patient: patient ? `${patient.firstName} ${patient.lastName}` : "",
      invoice: invoice ? { number: invoice.number, amount: invoice.amount, id: invoice._id } : null,
      balance,
      clerk: clerk?.name ?? "",
    };
  },
});

/** A printable invoice, with lines and VAT. Visit invoices take their lines from the visit. */
export const invoiceDocument = query({
  args: { token: v.string(), invoiceId: v.id("invoices") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const invoice = await ctx.db.get(args.invoiceId);
    if (!invoice || invoice.practiceId !== practiceIdOf(user)) return null;
    const [practice, patient] = await Promise.all([ctx.db.get(invoice.practiceId), ctx.db.get(invoice.patientId)]);
    let lines = invoice.lines?.map((line) => ({ ...line, total: line.quantity * line.unitPrice })) ?? null;
    if (!lines && invoice.visitId && invoice.kind === "cash") {
      const items = await ctx.db.query("visitItems").withIndex("by_visit", (q) => q.eq("visitId", invoice.visitId!)).collect();
      lines = items.map((item) => ({
        description: item.description,
        code: item.tariffCode,
        quantity: item.quantity,
        unitPrice: Math.round(item.amount / Math.max(item.quantity, 1)),
        vat: 0,
        total: item.amount,
        itemId: undefined,
      }));
    }
    if (!lines) {
      const claim = invoice.claimId ? await ctx.db.get(invoice.claimId) : null;
      lines = [
        {
          description: claim ? `Medical aid shortfall on ${claim.reference}` : "Services",
          code: undefined,
          quantity: 1,
          unitPrice: invoice.amount,
          vat: 0,
          total: invoice.amount,
          itemId: undefined,
        },
      ];
    }
    const payments = (await ctx.db.query("payments").withIndex("by_patient", (q) => q.eq("patientId", invoice.patientId)).collect()).filter(
      (payment) => payment.invoiceId === invoice._id,
    );
    const paid = payments.reduce((sum, payment) => sum + payment.amount, 0);
    return {
      id: invoice._id,
      number: invoice.number,
      kind: invoice.kind,
      status: invoice.status,
      issued: windhoekToday(invoice.issuedAt),
      dueDate: invoice.dueDate,
      amount: invoice.amount,
      vat: invoice.vat ?? 0,
      lines,
      paid,
      balance: invoice.status === "void" ? 0 : invoice.amount - paid,
      payments: payments.map((payment) => ({
        id: payment._id,
        date: payment.date,
        amount: payment.amount,
        method: methodOf(payment),
        receipt: payment.receiptNumber ?? "",
      })),
      practice: practice
        ? {
            name: practice.name,
            address: practice.address,
            city: practice.city,
            phone: practice.phone,
            email: practice.email,
            practiceNumber: practice.practiceNumber,
            vatNumber: practice.vatRegistered ? practice.vatNumber ?? "" : "",
            bankDetails: practice.bankDetails ?? "",
          }
        : null,
      patient: patient
        ? { id: patient._id, name: `${patient.firstName} ${patient.lastName}`, address: patient.address ?? "", phone: patient.phone ?? "", idNumber: patient.idNumber }
        : null,
    };
  },
});

/* ---------------- Day end ---------------- */

export const dayEnd = query({
  args: { token: v.string(), date: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.date, "Date");
    const practiceId = practiceIdOf(user);
    const data = await load(ctx, practiceId);
    const open = data.payments.filter((payment) => payment.date === args.date && !payment.cashUpId && payment.source === "patient");
    const expected = { cash: 0, card: 0, eft: 0, mobile: 0, cheque: 0 };
    for (const payment of open) expected[methodOf(payment)] += payment.amount;
    const petty = data.expenses.filter(
      (expense) => expense.status === "paid" && expense.paidOn === args.date && expense.method === "cash" && !expense.cashUpId,
    );
    const pettyCash = petty.reduce((sum, expense) => sum + expense.amount, 0);
    const people = new Map<string, string>();
    for (const row of data.cashUps) if (!people.has(row.userId)) people.set(row.userId, (await ctx.db.get(row.userId))?.name ?? "Staff");
    return {
      expected,
      pettyCash,
      expectedCash: expected.cash - pettyCash,
      takings: METHODS.reduce((sum, method) => sum + expected[method], 0),
      payments: open
        .map((payment) => ({
          id: payment._id,
          receipt: payment.receiptNumber ?? "",
          patient: data.names.get(payment.patientId) ?? "",
          method: methodOf(payment),
          amount: payment.amount,
          reference: payment.reference ?? "",
        }))
        .sort((a, b) => a.receipt.localeCompare(b.receipt)),
      petty: petty.map((expense) => ({ id: expense._id, payee: expense.payee, category: expense.category, amount: expense.amount })),
      history: data.cashUps
        .sort((a, b) => b.time - a.time)
        .slice(0, 30)
        .map((row) => ({
          id: row._id,
          date: row.date,
          takings: METHODS.reduce((sum, method) => sum + row.expected[method], 0),
          countedCash: row.countedCash,
          variance: row.variance,
          banked: row.banked,
          note: row.note ?? "",
          who: people.get(row.userId) ?? "Staff",
        })),
    };
  },
});

export const closeDay = mutation({
  args: { token: v.string(), date: v.string(), countedCash: v.number(), banked: v.number(), note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.date, "Date");
    for (const [value, name] of [
      [args.countedCash, "Counted cash"],
      [args.banked, "Cash banked"],
    ] as const) {
      if (!Number.isInteger(value) || value < 0) throw new Error(`${name} must be zero or more.`);
    }
    if (args.banked > args.countedCash) throw new Error("You cannot bank more cash than you counted.");
    const practiceId = practiceIdOf(user);
    await assertOpen(ctx, practiceId, args.date);
    const payments = (await ctx.db.query("payments").withIndex("by_practice_date", (q) => q.eq("practiceId", practiceId).eq("date", args.date)).collect()).filter(
      (payment) => !payment.cashUpId && payment.source === "patient",
    );
    const expenses = (await ctx.db.query("expenses").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect()).filter(
      (expense) => expense.status === "paid" && expense.paidOn === args.date && expense.method === "cash" && !expense.cashUpId,
    );
    if (!payments.length && !expenses.length && args.countedCash === 0) throw new Error("Nothing was taken on this day.");
    const expected = { cash: 0, card: 0, eft: 0, mobile: 0, cheque: 0 };
    for (const payment of payments) expected[methodOf(payment)] += payment.amount;
    const pettyCash = expenses.reduce((sum, expense) => sum + expense.amount, 0);
    const variance = args.countedCash - (expected.cash - pettyCash);
    if (variance !== 0 && !args.note?.trim()) throw new Error("The cash is out. Add a note explaining the difference.");
    const id = await ctx.db.insert("cashUps", {
      practiceId,
      date: args.date,
      expected,
      pettyCash,
      countedCash: args.countedCash,
      variance,
      banked: args.banked,
      note: args.note?.trim() || undefined,
      userId: user._id,
      time: Date.now(),
    });
    for (const payment of payments) await ctx.db.patch(payment._id, { cashUpId: id });
    for (const expense of expenses) await ctx.db.patch(expense._id, { cashUpId: id });
    await audit(ctx, user, "Closed the day", `${args.date}${variance ? ` · cash ${variance > 0 ? "over" : "short"} ${(Math.abs(variance) / 100).toFixed(2)}` : ""}`);
    return { id, variance };
  },
});

/* ---------------- Cash book ---------------- */

export const cashBook = query({
  args: { token: v.string(), from: v.string(), to: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.from, "From");
    assertDate(args.to, "To");
    const practiceId = practiceIdOf(user);
    const data = await load(ctx, practiceId);
    type Row = { date: string; account: "cash" | "bank"; description: string; reference: string; method: string; amountIn: number; amountOut: number; order: number };
    const all: Row[] = [];
    for (const payment of data.payments) {
      const method = methodOf(payment);
      all.push({
        date: payment.date,
        account: accountOf(method, payment.source) as "cash" | "bank",
        description:
          payment.source === "patient" ? `Payment from ${data.names.get(payment.patientId) ?? "patient"}` : `Medical aid payment${payment.payrunReference ? ` ${payment.payrunReference}` : ""}`,
        reference: payment.receiptNumber ?? payment.reference ?? "",
        method,
        amountIn: payment.amount,
        amountOut: 0,
        order: 1,
      });
    }
    for (const expense of data.expenses) {
      if (expense.status !== "paid" || !expense.paidOn) continue;
      const method = expense.method ?? "eft";
      all.push({
        date: expense.paidOn,
        account: method === "cash" ? "cash" : "bank",
        description: `${expense.payee} · ${expense.category}`,
        reference: expense.reference ?? "",
        method,
        amountIn: 0,
        amountOut: expense.amount,
        order: 2,
      });
    }
    for (const row of data.cashUps) {
      if (row.variance) {
        all.push({
          date: row.date,
          account: "cash",
          description: row.variance > 0 ? "Cash over at day end" : "Cash short at day end",
          reference: row.note ?? "",
          method: "cash",
          amountIn: Math.max(row.variance, 0),
          amountOut: Math.max(-row.variance, 0),
          order: 3,
        });
      }
      if (row.banked) {
        all.push({ date: row.date, account: "cash", description: "Cash banked", reference: "", method: "cash", amountIn: 0, amountOut: row.banked, order: 4 });
        all.push({ date: row.date, account: "bank", description: "Cash deposit", reference: "", method: "cash", amountIn: row.banked, amountOut: 0, order: 4 });
      }
    }
    const opening = { cash: 0, bank: 0 };
    for (const row of all) if (row.date < args.from) opening[row.account] += row.amountIn - row.amountOut;
    const running = { ...opening };
    const rows = all
      .filter((row) => row.date >= args.from && row.date <= args.to)
      .sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order)
      .map((row) => {
        running[row.account] += row.amountIn - row.amountOut;
        return { ...row, balance: running[row.account] };
      });
    return {
      opening,
      closing: running,
      totalIn: rows.reduce((sum, row) => sum + row.amountIn, 0),
      totalOut: rows.reduce((sum, row) => sum + row.amountOut, 0),
      rows,
    };
  },
});

/* ---------------- Expenses and supplier bills ---------------- */

export const expenses = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const rows = await ctx.db.query("expenses").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
    return rows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  },
});

export const saveExpense = mutation({
  args: {
    token: v.string(),
    supplierId: v.optional(v.id("suppliers")),
    payee: v.string(),
    category: v.string(),
    date: v.string(),
    dueDate: v.optional(v.string()),
    reference: v.optional(v.string()),
    amount: v.number(),
    vat: v.number(),
    paid: v.optional(v.object({ method: paymentMethod, date: v.string() })),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.date, "Invoice date");
    if (args.dueDate) assertDate(args.dueDate, "Due date");
    if (args.paid) assertDate(args.paid.date, "Date paid");
    if (!Number.isInteger(args.amount) || args.amount <= 0) throw new Error("Enter the amount, VAT included.");
    if (!Number.isInteger(args.vat) || args.vat < 0 || args.vat >= args.amount) throw new Error("VAT must be less than the total.");
    const practiceId = practiceIdOf(user);
    await assertOpen(ctx, practiceId, args.date);
    if (args.paid) await assertOpen(ctx, practiceId, args.paid.date);
    let payee = args.payee.trim();
    if (args.supplierId) {
      const supplier = await ctx.db.get(args.supplierId);
      if (!supplier || supplier.practiceId !== practiceId) throw new Error("Supplier not found.");
      payee = payee || supplier.name;
    }
    if (!payee) throw new Error("Who was paid?");
    const id = await ctx.db.insert("expenses", {
      practiceId,
      supplierId: args.supplierId,
      payee,
      category: args.category.trim() || "Other",
      date: args.date,
      dueDate: args.dueDate,
      reference: args.reference?.trim() || undefined,
      amount: args.amount,
      vat: args.vat,
      status: args.paid ? "paid" : "unpaid",
      paidOn: args.paid?.date,
      method: args.paid?.method,
      note: args.note?.trim() || undefined,
      createdAt: Date.now(),
    });
    await audit(ctx, user, args.paid ? "Recorded an expense" : "Recorded a supplier bill", `${payee} · ${(args.amount / 100).toFixed(2)}`);
    return id;
  },
});

export const payExpense = mutation({
  args: { token: v.string(), expenseId: v.id("expenses"), method: paymentMethod, date: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.date, "Date paid");
    const expense = await ctx.db.get(args.expenseId);
    if (!expense || expense.practiceId !== practiceIdOf(user)) throw new Error("Bill not found.");
    if (expense.status !== "unpaid") throw new Error("This bill is not open.");
    await assertOpen(ctx, expense.practiceId, args.date);
    await ctx.db.patch(expense._id, { status: "paid", paidOn: args.date, method: args.method });
    await audit(ctx, user, "Paid a supplier bill", `${expense.payee} · ${expense.reference ?? ""}`);
    return expense._id;
  },
});

export const voidExpense = mutation({
  args: { token: v.string(), expenseId: v.id("expenses") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const expense = await ctx.db.get(args.expenseId);
    if (!expense || expense.practiceId !== practiceIdOf(user)) throw new Error("Expense not found.");
    if (expense.cashUpId) throw new Error("This expense is part of a closed day. Record a correcting entry instead.");
    if (expense.status === "void") throw new Error("Already voided.");
    await assertOpen(ctx, expense.practiceId, expense.paidOn && expense.paidOn > expense.date ? expense.paidOn : expense.date);
    await ctx.db.patch(expense._id, { status: "void" });
    await audit(ctx, user, "Voided an expense", `${expense.payee} · ${expense.reference ?? ""}`);
    return expense._id;
  },
});

/* ---------------- Tax and accounts ---------------- */

export const taxSettings = mutation({
  args: { token: v.string(), vatRegistered: v.boolean(), vatNumber: v.optional(v.string()), vatRate: v.number(), bankDetails: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    if (!Number.isInteger(args.vatRate) || args.vatRate < 0 || args.vatRate > 5000) throw new Error("Enter a VAT rate between 0% and 50%.");
    if (args.vatRegistered && !args.vatNumber?.trim()) throw new Error("Enter the VAT registration number.");
    await ctx.db.patch(practiceIdOf(user), {
      vatRegistered: args.vatRegistered,
      vatNumber: args.vatNumber?.trim() || undefined,
      vatRate: args.vatRate,
      bankDetails: args.bankDetails?.trim() || undefined,
    });
    await audit(ctx, user, "Updated tax and banking details", args.vatRegistered ? `VAT ${args.vatNumber}` : "Not VAT registered");
    return true;
  },
});

export const vatReport = query({
  args: { token: v.string(), from: v.string(), to: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.from, "From");
    assertDate(args.to, "To");
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    const data = await load(ctx, practiceId);
    const inRange = (date: string) => date >= args.from && date <= args.to;
    const output = data.invoices
      .filter((invoice) => invoice.status !== "void" && inRange(windhoekToday(invoice.issuedAt)))
      .map((invoice) => ({
        date: windhoekToday(invoice.issuedAt),
        reference: invoice.number,
        party: data.names.get(invoice.patientId) ?? "",
        gross: invoice.amount,
        vat: invoice.vat ?? 0,
      }));
    const input = data.expenses
      .filter((expense) => expense.status !== "void" && inRange(expense.date))
      .map((expense) => ({ date: expense.date, reference: expense.reference ?? "", party: expense.payee, gross: expense.amount, vat: expense.vat }));
    const sum = (rows: { gross: number; vat: number }[], key: "gross" | "vat") => rows.reduce((total, row) => total + row[key], 0);
    const outputVat = sum(output, "vat");
    const inputVat = sum(input, "vat");
    return {
      registered: Boolean(practice?.vatRegistered),
      vatNumber: practice?.vatNumber ?? "",
      rate: practice?.vatRate ?? DEFAULT_VAT_RATE,
      sales: { gross: sum(output, "gross"), vat: outputVat, standardRated: sum(output.filter((row) => row.vat > 0), "gross"), other: sum(output.filter((row) => row.vat === 0), "gross") },
      purchases: { gross: sum(input, "gross"), vat: inputVat },
      payable: outputVat - inputVat,
      output: output.sort((a, b) => a.date.localeCompare(b.date)),
      input: input.sort((a, b) => a.date.localeCompare(b.date)),
    };
  },
});

/** Income statement on an accrual basis: fees when claimed or invoiced, costs when incurred. */
export const profitAndLoss = query({
  args: { token: v.string(), from: v.string(), to: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    assertDate(args.from, "From");
    assertDate(args.to, "To");
    const practiceId = practiceIdOf(user);
    const practice = await ctx.db.get(practiceId);
    const registered = Boolean(practice?.vatRegistered);
    const inRange = (date: string) => date >= args.from && date <= args.to;
    const [claims, events, moves, data] = await Promise.all([
      ctx.db.query("claims").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("claimEvents").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      ctx.db.query("stockMoves").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      load(ctx, practiceId),
    ]);
    const medicalAid = claims.filter((claim) => claim.submittedAt && inRange(windhoekToday(claim.submittedAt))).reduce((sum, claim) => sum + claim.total, 0);
    const live = data.invoices.filter((invoice) => invoice.status !== "void" && inRange(windhoekToday(invoice.issuedAt)));
    const cashFees = live.filter((invoice) => invoice.kind === "cash").reduce((sum, invoice) => sum + invoice.amount - (invoice.vat ?? 0), 0);
    const sales = live.filter((invoice) => invoice.kind === "sale").reduce((sum, invoice) => sum + invoice.amount - (invoice.vat ?? 0), 0);
    const paidByClaim = new Map<string, number>();
    for (const payment of data.payments) if (payment.claimId) paidByClaim.set(payment.claimId, (paidByClaim.get(payment.claimId) ?? 0) + payment.amount);
    const claimById = new Map(claims.map((claim) => [claim._id as string, claim]));
    let writeOffs = 0;
    for (const event of events) {
      if (event.status !== "written_off" || !inRange(windhoekToday(event.time))) continue;
      const claim = claimById.get(event.claimId);
      if (claim) writeOffs += Math.max(claim.total - (paidByClaim.get(claim._id) ?? 0), 0);
    }
    const stockOut = (kinds: string[]) =>
      -moves.filter((move) => kinds.includes(move.kind) && inRange(move.date) && move.quantity < 0).reduce((sum, move) => sum + move.quantity * move.unitCost, 0);
    const costOfSales = stockOut(["sale", "dispense"]);
    const consumablesUsed = stockOut(["use"]);
    const stockLosses = stockOut(["write_off"]) + -moves.filter((move) => move.kind === "count" && inRange(move.date)).reduce((sum, move) => sum + move.quantity * move.unitCost, 0);
    const byCategory = new Map<string, number>();
    for (const expense of data.expenses) {
      if (expense.status === "void" || expense.stock || !inRange(expense.date)) continue;
      const net = registered ? expense.amount - expense.vat : expense.amount;
      byCategory.set(expense.category, (byCategory.get(expense.category) ?? 0) + net);
    }
    const income = medicalAid + cashFees + sales - writeOffs;
    const directCosts = costOfSales + consumablesUsed + stockLosses;
    const overheads = [...byCategory.entries()].sort((a, b) => b[1] - a[1]).map(([category, amount]) => ({ category, amount }));
    const overheadTotal = overheads.reduce((sum, row) => sum + row.amount, 0);
    const received = data.payments.filter((payment) => inRange(payment.date)).reduce((sum, payment) => sum + payment.amount, 0);
    const spent = data.expenses.filter((expense) => expense.status === "paid" && expense.paidOn && inRange(expense.paidOn)).reduce((sum, expense) => sum + expense.amount, 0);
    return {
      income: { medicalAid, cashFees, sales, writeOffs, total: income },
      direct: { costOfSales, consumablesUsed, stockLosses, total: directCosts },
      grossProfit: income - directCosts,
      overheads,
      overheadTotal,
      netProfit: income - directCosts - overheadTotal,
      cash: { received, spent, net: received - spent },
      unpaidBills: data.expenses.filter((expense) => expense.status === "unpaid").reduce((sum, expense) => sum + expense.amount, 0),
    };
  },
});
