import { v } from "convex/values";
import { Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { ADMIN_ROLES, assertDate, assertRole, audit, BILLING_ROLES, nextNumber, practiceIdOf, requireUser } from "./lib/auth";
import { balances, buildLedger, chartOf, depreciationSchedule, fyStart, signed } from "./lib/ledger";
import { assertOpen } from "./lib/period";
import { windhoekToday } from "./lib/reference";

const accountType = v.union(v.literal("asset"), v.literal("liability"), v.literal("equity"), v.literal("income"), v.literal("expense"));

async function reader(ctx: Parameters<typeof requireUser>[0], token: string) {
  const user = await requireUser(ctx, token);
  assertRole(user, BILLING_ROLES);
  return user;
}

/* ---------------- Chart of accounts ---------------- */

export const chart = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await reader(ctx, args.token);
    const practiceId = practiceIdOf(user);
    const today = windhoekToday();
    const { entries, chart } = await buildLedger(ctx, practiceId, today);
    const totals = balances(entries, () => true);
    return chart.map((account) => {
      const row = totals.get(account.code) ?? { debit: 0, credit: 0 };
      return { ...account, balance: signed(account.type, row.debit, row.credit) };
    });
  },
});

/** Categories offered when recording money out: every account marked as a category. */
export const categories = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await reader(ctx, args.token);
    return (await chartOf(ctx, practiceIdOf(user)))
      .filter((account) => account.category && account.active)
      .map((account) => ({ code: account.code, name: account.name, type: account.type }));
  },
});

export const saveAccount = mutation({
  args: { token: v.string(), code: v.optional(v.string()), name: v.string(), type: accountType, category: v.boolean(), active: v.boolean() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    const name = args.name.trim();
    if (name.length < 2) throw new Error("Give the account a name.");
    const chart = await chartOf(ctx, practiceId);
    if (chart.some((account) => account.name.toLowerCase() === name.toLowerCase() && account.code !== args.code)) {
      throw new Error("An account with that name already exists.");
    }
    const prefix = { asset: "1", liability: "2", equity: "3", income: "4", expense: "6" }[args.type];
    let code = args.code?.trim();
    if (!code) {
      const used = chart.filter((account) => account.code.startsWith(prefix)).map((account) => Number(account.code));
      code = String(Math.max(Number(`${prefix}000`), ...used.filter((value) => value < Number(`${prefix}999`))) + 1);
      if (args.type === "expense" && Number(code) < 6170) code = String(Math.max(6170, Number(code)));
    }
    if (!/^\d{4}$/.test(code)) throw new Error("Account codes are four digits.");
    const target = chart.find((account) => account.code === code);
    if (target && target.type !== args.type) throw new Error("That code belongs to another kind of account.");
    if (target?.system && !args.active && ["1000", "1010", "1100", "1110", "1200", "2000", "2200", "3200", "4000"].includes(code)) {
      throw new Error("This account is used by the system and cannot be switched off.");
    }
    const existing = (await ctx.db.query("accounts").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect()).find(
      (row) => row.code === code,
    );
    if (existing) await ctx.db.patch(existing._id, { name, category: args.category, active: args.active });
    else await ctx.db.insert("accounts", { practiceId, code, name, type: args.type, category: args.category, active: args.active });
    await audit(ctx, user, target ? "Updated an account" : "Added an account", `${code} ${name}`);
    return code;
  },
});

/* ---------------- Reports ---------------- */

export const trialBalance = query({
  args: { token: v.string(), asAt: v.string() },
  handler: async (ctx, args) => {
    const user = await reader(ctx, args.token);
    assertDate(args.asAt, "As at");
    const { entries, chart, practice } = await buildLedger(ctx, practiceIdOf(user), args.asAt);
    const start = fyStart(args.asAt, practice?.yearEndMonth ?? 2);
    const type = new Map(chart.map((account) => [account.code, account.type]));
    const isResult = (code: string) => ["income", "expense"].includes(type.get(code) ?? "");
    const totals = balances(entries, (entry) => !isResult(entry.account) || entry.date >= start);
    let priorProfit = 0;
    for (const entry of entries) if (isResult(entry.account) && entry.date < start) priorProfit += entry.credit - entry.debit;
    const rows = chart
      .map((account) => {
        const row = totals.get(account.code) ?? { debit: 0, credit: 0 };
        let net = row.debit - row.credit;
        if (account.code === "3200") net -= priorProfit;
        return { code: account.code, name: account.name, type: account.type, debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0 };
      })
      .filter((row) => row.debit || row.credit);
    return {
      yearStart: start,
      rows,
      debit: rows.reduce((sum, row) => sum + row.debit, 0),
      credit: rows.reduce((sum, row) => sum + row.credit, 0),
    };
  },
});

export const incomeStatement = query({
  args: { token: v.string(), from: v.string(), to: v.string() },
  handler: async (ctx, args) => {
    const user = await reader(ctx, args.token);
    assertDate(args.from, "From");
    assertDate(args.to, "To");
    const { entries, chart } = await buildLedger(ctx, practiceIdOf(user), args.to);
    const totals = balances(entries, (entry) => entry.date >= args.from && entry.date <= args.to);
    const line = (type: "income" | "expense") =>
      chart
        .filter((account) => account.type === type)
        .map((account) => {
          const row = totals.get(account.code) ?? { debit: 0, credit: 0 };
          return { code: account.code, name: account.name, amount: signed(type, row.debit, row.credit) };
        })
        .filter((row) => row.amount);
    const income = line("income");
    const expenses = line("expense");
    const cost = expenses.filter((row) => row.code.startsWith("5"));
    const overheads = expenses.filter((row) => !row.code.startsWith("5"));
    const sum = (rows: { amount: number }[]) => rows.reduce((total, row) => total + row.amount, 0);
    return {
      income,
      cost,
      overheads,
      totalIncome: sum(income),
      totalCost: sum(cost),
      grossProfit: sum(income) - sum(cost),
      totalOverheads: sum(overheads),
      netProfit: sum(income) - sum(cost) - sum(overheads),
    };
  },
});

export const balanceSheet = query({
  args: { token: v.string(), asAt: v.string() },
  handler: async (ctx, args) => {
    const user = await reader(ctx, args.token);
    assertDate(args.asAt, "As at");
    const { entries, chart, practice } = await buildLedger(ctx, practiceIdOf(user), args.asAt);
    const start = fyStart(args.asAt, practice?.yearEndMonth ?? 2);
    const totals = balances(entries, () => true);
    const type = new Map(chart.map((account) => [account.code, account.type]));
    let currentProfit = 0;
    let priorProfit = 0;
    for (const entry of entries) {
      const kind = type.get(entry.account);
      if (kind !== "income" && kind !== "expense") continue;
      if (entry.date >= start) currentProfit += entry.credit - entry.debit;
      else priorProfit += entry.credit - entry.debit;
    }
    const section = (kind: "asset" | "liability" | "equity") =>
      chart
        .filter((account) => account.type === kind)
        .map((account) => {
          const row = totals.get(account.code) ?? { debit: 0, credit: 0 };
          let amount = signed(kind, row.debit, row.credit);
          if (account.code === "3200") amount += priorProfit;
          return { code: account.code, name: account.name, amount };
        })
        .filter((row) => row.amount);
    const assets = section("asset");
    const liabilities = section("liability");
    const equity = [...section("equity"), ...(currentProfit ? [{ code: "", name: "Profit for the year to date", amount: currentProfit }] : [])];
    const sum = (rows: { amount: number }[]) => rows.reduce((total, row) => total + row.amount, 0);
    return {
      yearStart: start,
      assets,
      liabilities,
      equity,
      totalAssets: sum(assets),
      totalLiabilities: sum(liabilities),
      totalEquity: sum(equity),
      balanced: sum(assets) === sum(liabilities) + sum(equity),
    };
  },
});

export const accountLedger = query({
  args: { token: v.string(), code: v.string(), from: v.string(), to: v.string() },
  handler: async (ctx, args) => {
    const user = await reader(ctx, args.token);
    const { entries, chart } = await buildLedger(ctx, practiceIdOf(user), args.to);
    const account = chart.find((row) => row.code === args.code);
    if (!account) throw new Error("Account not found.");
    let balance = 0;
    for (const entry of entries) if (entry.account === account.code && entry.date < args.from) balance += signed(account.type, entry.debit, entry.credit);
    const opening = balance;
    const rows = entries
      .filter((entry) => entry.account === account.code && entry.date >= args.from)
      .map((entry) => {
        balance += signed(account.type, entry.debit, entry.credit);
        return { ...entry, balance };
      });
    return { account, opening, closing: balance, rows: rows.slice(-1000) };
  },
});

/** Every ledger line in a period, for import into the accountant's package. */
export const generalLedger = query({
  args: { token: v.string(), from: v.string(), to: v.string() },
  handler: async (ctx, args) => {
    const user = await reader(ctx, args.token);
    const { entries, chart } = await buildLedger(ctx, practiceIdOf(user), args.to);
    const name = new Map(chart.map((account) => [account.code, account.name]));
    return entries.filter((entry) => entry.date >= args.from).map((entry) => ({ ...entry, accountName: name.get(entry.account) ?? "" }));
  },
});

export const agedCreditors = query({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await reader(ctx, args.token);
    const expenses = await ctx.db.query("expenses").withIndex("by_practice", (q) => q.eq("practiceId", practiceIdOf(user))).collect();
    const rows = new Map<string, { payee: string; buckets: number[]; total: number }>();
    for (const expense of expenses) {
      if (expense.status !== "unpaid") continue;
      const due = expense.dueDate ?? expense.date;
      const late = Math.floor((Date.parse(args.today) - Date.parse(due)) / 86_400_000);
      const bucket = late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4;
      const row = rows.get(expense.payee) ?? { payee: expense.payee, buckets: [0, 0, 0, 0, 0], total: 0 };
      row.buckets[bucket] += expense.amount;
      row.total += expense.amount;
      rows.set(expense.payee, row);
    }
    const list = [...rows.values()].sort((a, b) => b.total - a.total);
    return { rows: list, totals: [0, 1, 2, 3, 4].map((index) => list.reduce((sum, row) => sum + row.buckets[index], 0)), total: list.reduce((sum, row) => sum + row.total, 0) };
  },
});

/** A planning figure for provisional tax. The rate is set by the practice on its accountant's advice. */
export const taxEstimate = query({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await reader(ctx, args.token);
    const { entries, chart, practice } = await buildLedger(ctx, practiceIdOf(user), args.today);
    const endMonth = practice?.yearEndMonth ?? 2;
    const start = fyStart(args.today, endMonth);
    const type = new Map(chart.map((account) => [account.code, account.type]));
    let profit = 0;
    let provisional = 0;
    let vatOwed = 0;
    let paye = 0;
    for (const entry of entries) {
      const kind = type.get(entry.account);
      if ((kind === "income" || kind === "expense") && entry.date >= start) profit += entry.credit - entry.debit;
      if (entry.account === "1400" && entry.date >= start) provisional += entry.debit - entry.credit;
      if (entry.account === "2200") vatOwed += entry.credit - entry.debit;
      if (entry.account === "2400") paye += entry.credit - entry.debit;
    }
    const startDate = new Date(`${start}T00:00:00Z`);
    const yearEnd = new Date(Date.UTC(startDate.getUTCFullYear() + 1, startDate.getUTCMonth(), 0)).toISOString().slice(0, 10);
    const firstDue = new Date(Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + 6, 0)).toISOString().slice(0, 10);
    const elapsed = Math.max(1, Math.round((Date.parse(args.today) - Date.parse(start)) / 86_400_000) + 1);
    const annualised = Math.round((profit * 365) / elapsed);
    const rate = practice?.taxRate ?? 3000;
    const estimate = Math.max(0, Math.round((annualised * rate) / 10_000));
    return {
      yearStart: start,
      yearEnd,
      firstDue,
      secondDue: yearEnd,
      profitToDate: profit,
      annualised,
      rate,
      estimate,
      provisionalPaid: provisional,
      stillToPay: Math.max(estimate - provisional, 0),
      vatOwed,
      paye,
      lockedUntil: practice?.lockedUntil ?? null,
    };
  },
});

/* ---------------- Manual journals ---------------- */

export const journals = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await reader(ctx, args.token);
    const rows = await ctx.db.query("journals").withIndex("by_practice", (q) => q.eq("practiceId", practiceIdOf(user))).collect();
    return rows.sort((a, b) => b.date.localeCompare(a.date) || b.time - a.time).slice(0, 200);
  },
});

const journalLine = v.object({ account: v.string(), debit: v.number(), credit: v.number(), description: v.optional(v.string()) });

export const postJournal = mutation({
  args: { token: v.string(), date: v.string(), memo: v.string(), lines: v.array(journalLine) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    assertDate(args.date, "Date");
    const practiceId = practiceIdOf(user);
    await assertOpen(ctx, practiceId, args.date);
    if (!args.memo.trim()) throw new Error("Say what the journal is for.");
    const chart = await chartOf(ctx, practiceId);
    const lines = args.lines.filter((line) => line.debit || line.credit);
    if (lines.length < 2) throw new Error("A journal needs at least two lines.");
    for (const line of lines) {
      if (!chart.some((account) => account.code === line.account && account.active)) throw new Error(`Account ${line.account} is not in the chart.`);
      for (const amount of [line.debit, line.credit]) if (!Number.isInteger(amount) || amount < 0) throw new Error("Amounts must be zero or more, in cents.");
      if (line.debit && line.credit) throw new Error("A line is either a debit or a credit.");
    }
    const debit = lines.reduce((sum, line) => sum + line.debit, 0);
    const credit = lines.reduce((sum, line) => sum + line.credit, 0);
    if (debit !== credit) throw new Error(`Debits (${(debit / 100).toFixed(2)}) and credits (${(credit / 100).toFixed(2)}) must be equal.`);
    const year = Number(args.date.slice(0, 4));
    const number = `JNL-${year}-${String(await nextNumber(ctx, practiceId, `journal-${year}`, 1)).padStart(4, "0")}`;
    const id = await ctx.db.insert("journals", { practiceId, number, date: args.date, memo: args.memo.trim(), lines, userId: user._id, time: Date.now() });
    await audit(ctx, user, "Posted a journal", `${number} · ${args.memo.trim()}`);
    return { id, number };
  },
});

export const reverseJournal = mutation({
  args: { token: v.string(), journalId: v.id("journals"), date: v.string() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const journal = await ctx.db.get(args.journalId);
    if (!journal || journal.practiceId !== practiceIdOf(user)) throw new Error("Journal not found.");
    if (journal.reversedBy || journal.reversalOf) throw new Error("This journal has already been reversed, or is itself a reversal.");
    await assertOpen(ctx, journal.practiceId, args.date);
    const year = Number(args.date.slice(0, 4));
    const number = `JNL-${year}-${String(await nextNumber(ctx, journal.practiceId, `journal-${year}`, 1)).padStart(4, "0")}`;
    const id = await ctx.db.insert("journals", {
      practiceId: journal.practiceId,
      number,
      date: args.date,
      memo: `Reversal of ${journal.number}: ${journal.memo}`,
      lines: journal.lines.map((line) => ({ ...line, debit: line.credit, credit: line.debit })),
      reversalOf: journal._id,
      userId: user._id,
      time: Date.now(),
    });
    await ctx.db.patch(journal._id, { reversedBy: id });
    await audit(ctx, user, "Reversed a journal", journal.number);
    return id;
  },
});

/* ---------------- Fixed assets ---------------- */

export const assets = query({
  args: { token: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const user = await reader(ctx, args.token);
    const rows = await ctx.db.query("assets").withIndex("by_practice", (q) => q.eq("practiceId", practiceIdOf(user))).collect();
    return rows
      .map((asset) => {
        const depreciated = depreciationSchedule(asset, args.today).reduce((sum, month) => sum + month.amount, 0);
        return {
          ...asset,
          depreciated,
          bookValue: asset.disposed ? 0 : asset.cost - depreciated,
          monthly: Math.floor((asset.cost - asset.residual) / asset.lifeMonths),
        };
      })
      .sort((a, b) => b.acquired.localeCompare(a.acquired));
  },
});

export const addAsset = mutation({
  args: {
    token: v.string(),
    name: v.string(),
    acquired: v.string(),
    cost: v.number(),
    residual: v.number(),
    lifeMonths: v.number(),
    paidFrom: v.string(),
    reference: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    assertDate(args.acquired, "Date bought");
    const practiceId = practiceIdOf(user);
    await assertOpen(ctx, practiceId, args.acquired);
    if (!args.name.trim()) throw new Error("Name the asset.");
    if (!Number.isInteger(args.cost) || args.cost <= 0) throw new Error("Enter the cost.");
    if (!Number.isInteger(args.residual) || args.residual < 0 || args.residual >= args.cost) throw new Error("The value at the end must be less than the cost.");
    if (!Number.isInteger(args.lifeMonths) || args.lifeMonths < 6 || args.lifeMonths > 600) throw new Error("Useful life is between 6 months and 50 years.");
    if (!["1000", "1010", "2000", "2300", "3000"].includes(args.paidFrom)) throw new Error("Choose how it was paid for.");
    const id = await ctx.db.insert("assets", {
      practiceId,
      name: args.name.trim(),
      acquired: args.acquired,
      cost: args.cost,
      residual: args.residual,
      lifeMonths: args.lifeMonths,
      paidFrom: args.paidFrom,
      reference: args.reference?.trim() || undefined,
      userId: user._id,
    });
    await audit(ctx, user, "Added a fixed asset", args.name.trim());
    return id;
  },
});

export const disposeAsset = mutation({
  args: { token: v.string(), assetId: v.id("assets"), date: v.string(), proceeds: v.number() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    const asset = await ctx.db.get(args.assetId);
    if (!asset || asset.practiceId !== practiceIdOf(user)) throw new Error("Asset not found.");
    if (asset.disposed) throw new Error("Already disposed of.");
    assertDate(args.date, "Date");
    if (args.date < asset.acquired) throw new Error("It cannot be sold before it was bought.");
    await assertOpen(ctx, asset.practiceId, args.date);
    if (!Number.isInteger(args.proceeds) || args.proceeds < 0) throw new Error("Enter what it was sold for, or 0.");
    await ctx.db.patch(asset._id, { disposed: args.date, proceeds: args.proceeds });
    await audit(ctx, user, "Disposed of a fixed asset", asset.name);
    return asset._id;
  },
});

/* ---------------- Bank reconciliation ---------------- */

async function bankEntries(ctx: Parameters<typeof buildLedger>[0], practiceId: Id<"practices">) {
  const { entries } = await buildLedger(ctx, practiceId, "9999-12-31");
  return entries.filter((entry) => entry.account === "1010").map((entry) => ({ ...entry, amount: entry.debit - entry.credit }));
}

export const bank = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await reader(ctx, args.token);
    const practiceId = practiceIdOf(user);
    const [lines, ledger] = await Promise.all([
      ctx.db.query("bankLines").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect(),
      bankEntries(ctx, practiceId),
    ]);
    const matched = new Set(lines.map((line) => line.match).filter(Boolean));
    const statementBalance = lines.reduce((sum, line) => sum + line.amount, 0);
    const ledgerBalance = ledger.reduce((sum, entry) => sum + entry.amount, 0);
    const open = ledger.filter((entry) => !matched.has(entry.key));
    return {
      lines: lines
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((line) => {
          const entry = line.match ? ledger.find((row) => row.key === line.match) : null;
          const suggestions = line.match
            ? []
            : open
                .filter((row) => row.amount === line.amount && Math.abs(Date.parse(row.date) - Date.parse(line.date)) <= 10 * 86_400_000)
                .slice(0, 3)
                .map((row) => ({ key: row.key, date: row.date, description: row.description, reference: row.reference }));
          return { ...line, matchedTo: entry ? `${entry.description}${entry.reference ? ` · ${entry.reference}` : ""}` : null, suggestions };
        }),
      unmatchedLedger: open.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 200),
      statementBalance,
      ledgerBalance,
      unmatchedLines: lines.filter((line) => !line.match).length,
    };
  },
});

export const importBank = mutation({
  args: { token: v.string(), batch: v.string(), lines: v.array(v.object({ date: v.string(), description: v.string(), amount: v.number() })) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const practiceId = practiceIdOf(user);
    if (!args.lines.length) throw new Error("The file has no transactions.");
    if (args.lines.length > 2000) throw new Error("Import at most 2,000 lines at a time.");
    const ledger = await bankEntries(ctx, practiceId);
    const taken = new Set(
      (await ctx.db.query("bankLines").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect()).map((line) => line.match).filter(Boolean),
    );
    let added = 0;
    let duplicates = 0;
    let auto = 0;
    const seen = new Map<string, number>();
    for (const line of args.lines) {
      assertDate(line.date, "Statement date");
      if (!Number.isInteger(line.amount) || line.amount === 0) continue;
      const base = `${line.date}|${line.amount}|${line.description.trim().toLowerCase()}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      const fingerprint = `${base}|${n}`;
      const exists = await ctx.db
        .query("bankLines")
        .withIndex("by_practice_fingerprint", (q) => q.eq("practiceId", practiceId).eq("fingerprint", fingerprint))
        .unique();
      if (exists) {
        duplicates += 1;
        continue;
      }
      const candidates = ledger.filter(
        (entry) => !taken.has(entry.key) && entry.amount === line.amount && Math.abs(Date.parse(entry.date) - Date.parse(line.date)) <= 5 * 86_400_000,
      );
      const match = candidates.length === 1 ? candidates[0].key : undefined;
      if (match) {
        taken.add(match);
        auto += 1;
      }
      await ctx.db.insert("bankLines", {
        practiceId,
        batch: args.batch.trim() || "Statement",
        date: line.date,
        description: line.description.trim().slice(0, 300),
        amount: line.amount,
        fingerprint,
        match,
        importedAt: Date.now(),
      });
      added += 1;
    }
    await audit(ctx, user, "Imported a bank statement", `${added} lines, ${auto} matched`);
    return { added, duplicates, auto };
  },
});

export const matchBankLine = mutation({
  args: { token: v.string(), lineId: v.id("bankLines"), key: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const line = await ctx.db.get(args.lineId);
    if (!line || line.practiceId !== practiceIdOf(user)) throw new Error("Statement line not found.");
    if (line.journalId) throw new Error("This line was posted with a journal. Reverse the journal instead.");
    if (args.key) {
      const ledger = await bankEntries(ctx, line.practiceId);
      const entry = ledger.find((row) => row.key === args.key);
      if (!entry) throw new Error("That book entry was not found.");
      if (entry.amount !== line.amount) throw new Error("The amounts do not agree.");
      const others = await ctx.db.query("bankLines").withIndex("by_practice", (q) => q.eq("practiceId", line.practiceId)).collect();
      if (others.some((row) => row.match === args.key)) throw new Error("That book entry is already matched to another line.");
    }
    await ctx.db.patch(line._id, { match: args.key });
    return line._id;
  },
});

/** Bank charges, interest, debit orders and other lines with nothing behind them in the books. */
export const postBankLine = mutation({
  args: { token: v.string(), lineId: v.id("bankLines"), account: v.string(), memo: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, BILLING_ROLES);
    const line = await ctx.db.get(args.lineId);
    if (!line || line.practiceId !== practiceIdOf(user)) throw new Error("Statement line not found.");
    if (line.match) throw new Error("This line is already matched.");
    await assertOpen(ctx, line.practiceId, line.date);
    const chart = await chartOf(ctx, line.practiceId);
    const account = chart.find((row) => row.code === args.account && row.active);
    if (!account || account.code === "1010") throw new Error("Choose the account this belongs to.");
    const amount = Math.abs(line.amount);
    const year = Number(line.date.slice(0, 4));
    const number = `JNL-${year}-${String(await nextNumber(ctx, line.practiceId, `journal-${year}`, 1)).padStart(4, "0")}`;
    const lines =
      line.amount > 0
        ? [
            { account: "1010", debit: amount, credit: 0 },
            { account: account.code, debit: 0, credit: amount },
          ]
        : [
            { account: account.code, debit: amount, credit: 0 },
            { account: "1010", debit: 0, credit: amount },
          ];
    const journalId = await ctx.db.insert("journals", {
      practiceId: line.practiceId,
      number,
      date: line.date,
      memo: args.memo?.trim() || line.description,
      lines,
      source: "bank",
      userId: user._id,
      time: Date.now(),
    });
    await ctx.db.patch(line._id, { match: `${journalId}:0`, journalId });
    await audit(ctx, user, "Posted a bank line", `${number} · ${account.name}`);
    return number;
  },
});

/* ---------------- Period lock and tax settings ---------------- */

export const lockPeriod = mutation({
  args: { token: v.string(), lockedUntil: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    if (args.lockedUntil) {
      assertDate(args.lockedUntil, "Lock date");
      if (args.lockedUntil >= windhoekToday()) throw new Error("You can only close periods that have ended.");
    }
    await ctx.db.patch(practiceIdOf(user), { lockedUntil: args.lockedUntil });
    await audit(ctx, user, args.lockedUntil ? "Closed the books" : "Reopened the books", args.lockedUntil ?? "all periods open");
    return args.lockedUntil ?? null;
  },
});

export const taxProfile = mutation({
  args: { token: v.string(), taxRate: v.number(), yearEndMonth: v.number() },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx, args.token);
    assertRole(user, ADMIN_ROLES);
    if (!Number.isInteger(args.taxRate) || args.taxRate < 0 || args.taxRate > 6000) throw new Error("Enter a tax rate between 0% and 60%.");
    if (!Number.isInteger(args.yearEndMonth) || args.yearEndMonth < 1 || args.yearEndMonth > 12) throw new Error("Choose the month the financial year ends.");
    await ctx.db.patch(practiceIdOf(user), { taxRate: args.taxRate, yearEndMonth: args.yearEndMonth });
    await audit(ctx, user, "Updated the tax profile", `${args.taxRate / 100}% · year ends month ${args.yearEndMonth}`);
    return true;
  },
});


