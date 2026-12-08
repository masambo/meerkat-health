import { Doc, Id } from "../_generated/dataModel";
import { QueryCtx } from "../_generated/server";
import { accountOf } from "./money";
import { windhoekToday } from "./reference";

export type AccountType = "asset" | "liability" | "equity" | "income" | "expense";
export type Account = { code: string; name: string; type: AccountType; category: boolean; system: boolean; active: boolean };

/** The default chart of accounts. Codes follow the usual small-practice layout and can be mapped in Sage, Xero or Pastel. */
const DEFAULTS: [string, string, AccountType, boolean?][] = [
  ["1000", "Cash on hand", "asset"],
  ["1010", "Bank", "asset"],
  ["1100", "Medical aid debtors", "asset"],
  ["1110", "Patient debtors", "asset"],
  ["1200", "Stock on hand", "asset"],
  ["1400", "Provisional tax paid", "asset", true],
  ["1500", "Equipment and furniture", "asset"],
  ["1510", "Accumulated depreciation", "asset"],
  ["2000", "Suppliers", "liability"],
  ["2010", "Stock and medicines", "liability", true],
  ["2200", "VAT control", "liability", true],
  ["2300", "Loans", "liability", true],
  ["2400", "PAYE and staff deductions", "liability", true],
  ["3000", "Owner's capital", "equity"],
  ["3100", "Owner's drawings", "equity", true],
  ["3200", "Retained earnings", "equity"],
  ["4000", "Medical aid fees", "income"],
  ["4010", "Patient fees", "income"],
  ["4020", "Sales of medicine and stock", "income"],
  ["4900", "Other income", "income"],
  ["5000", "Cost of stock sold and dispensed", "expense"],
  ["5010", "Consumables used", "expense"],
  ["5020", "Stock losses and count differences", "expense"],
  ["6000", "Rent", "expense", true],
  ["6010", "Salaries and wages", "expense", true],
  ["6020", "Utilities", "expense", true],
  ["6030", "Telephone and internet", "expense", true],
  ["6040", "Insurance", "expense", true],
  ["6050", "Professional fees", "expense", true],
  ["6060", "Equipment repairs", "expense", true],
  ["6070", "Laboratory fees", "expense", true],
  ["6080", "Bank charges", "expense", true],
  ["6090", "Software and subscriptions", "expense", true],
  ["6100", "Training and registration", "expense", true],
  ["6110", "Motor and travel", "expense", true],
  ["6120", "Cleaning", "expense", true],
  ["6130", "Stationery", "expense", true],
  ["6140", "Consumables bought", "expense", true],
  ["6150", "Advertising", "expense", true],
  ["6160", "Interest paid", "expense", true],
  ["6900", "Bad debts written off", "expense"],
  ["6950", "Depreciation", "expense"],
  ["6960", "Cash over and short", "expense"],
  ["6990", "Other expenses", "expense", true],
];

/** Older entries used these category names. They map onto the chart. */
const LEGACY: Record<string, string> = {
  Consumables: "6140",
  "Telephone and internet": "6030",
  Other: "6990",
};

export async function chartOf(ctx: QueryCtx, practiceId: Id<"practices">): Promise<Account[]> {
  const custom = await ctx.db.query("accounts").withIndex("by_practice", (q) => q.eq("practiceId", practiceId)).collect();
  const list: Account[] = DEFAULTS.map(([code, name, type, category]) => ({ code, name, type, category: Boolean(category), system: true, active: true }));
  for (const row of custom) {
    const existing = list.find((account) => account.code === row.code);
    if (existing) {
      existing.name = row.name;
      existing.active = row.active;
      existing.category = row.category;
    } else list.push({ code: row.code, name: row.name, type: row.type, category: row.category, system: false, active: row.active });
  }
  return list.sort((a, b) => a.code.localeCompare(b.code));
}

export function accountForCategory(chart: Account[], category: string) {
  return chart.find((account) => account.name === category)?.code ?? LEGACY[category] ?? "6990";
}

export type Entry = {
  date: string;
  account: string;
  debit: number;
  credit: number;
  source: string;
  key: string;
  reference: string;
  description: string;
};

export function fyStart(date: string, yearEndMonth: number) {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const startMonth = (yearEndMonth % 12) + 1;
  const startYear = month >= startMonth ? year : year - 1;
  return `${startYear}-${String(startMonth).padStart(2, "0")}-01`;
}

function monthEnds(after: string, upTo: string) {
  const out: string[] = [];
  let year = Number(after.slice(0, 4));
  let month = Number(after.slice(5, 7));
  for (let guard = 0; guard < 600; guard += 1) {
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const end = `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
    if (end > upTo) break;
    if (end >= after) out.push(end);
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return out;
}

/** Straight-line depreciation, charged at each month end from the month of purchase. */
export function depreciationSchedule(asset: Doc<"assets">, upTo: string) {
  const base = asset.cost - asset.residual;
  const monthly = Math.floor(base / asset.lifeMonths);
  const stop = asset.disposed && asset.disposed < upTo ? asset.disposed : upTo;
  const ends = monthEnds(asset.acquired, stop).slice(0, asset.lifeMonths);
  return ends.map((date, index) => ({ date, amount: index === asset.lifeMonths - 1 ? base - monthly * (asset.lifeMonths - 1) : monthly }));
}

/**
 * The general ledger, derived from the practice's own documents. Every source document produces a balanced set of lines,
 * so the books always agree with the claims, invoices, receipts, bills and stock that staff see.
 */
export async function buildLedger(ctx: QueryCtx, practiceId: Id<"practices">, upTo: string) {
  const practice = await ctx.db.get(practiceId);
  const registered = Boolean(practice?.vatRegistered);
  const q = <T extends "claims" | "claimEvents" | "invoices" | "payments" | "expenses" | "stockMoves" | "cashUps" | "journals" | "assets" | "patients" | "coverages">(table: T) =>
    ctx.db.query(table).withIndex("by_practice" as never, ((index: { eq: (field: string, value: unknown) => unknown }) => index.eq("practiceId", practiceId)) as never).collect() as Promise<Doc<T>[]>;
  const [claims, events, invoices, payments, expenses, moves, cashUps, journals, assets, patients, coverages, chart, items] = await Promise.all([
    q("claims"),
    q("claimEvents"),
    q("invoices"),
    q("payments"),
    q("expenses"),
    q("stockMoves"),
    q("cashUps"),
    q("journals"),
    q("assets"),
    q("patients"),
    q("coverages"),
    chartOf(ctx, practiceId),
    ctx.db.query("stockItems").withIndex("by_practice", (index) => index.eq("practiceId", practiceId)).collect(),
  ]);
  const name = new Map(patients.map((patient) => [patient._id as string, `${patient.firstName} ${patient.lastName}`]));
  const fund = new Map(coverages.map((coverage) => [coverage._id as string, coverage.fund]));
  const itemName = new Map(items.map((item) => [item._id as string, item.name]));
  const entries: Entry[] = [];
  const post = (
    date: string,
    source: string,
    key: string,
    reference: string,
    description: string,
    lines: [account: string, debit: number, credit: number][],
  ) => {
    if (date > upTo) return;
    lines.forEach(([account, debit, credit], index) => {
      if (!debit && !credit) return;
      entries.push({ date, account, debit, credit, source, key: lines.length > 2 || source === "journal" ? `${key}:${index}` : key, reference, description });
    });
  };

  const paidByClaim = new Map<string, number>();
  for (const payment of payments) if (payment.claimId) paidByClaim.set(payment.claimId, (paidByClaim.get(payment.claimId) ?? 0) + payment.amount);
  const claimById = new Map(claims.map((claim) => [claim._id as string, claim]));

  for (const claim of claims) {
    if (!claim.submittedAt) continue;
    const who = `${name.get(claim.patientId) ?? ""} · ${(claim.coverageId && fund.get(claim.coverageId)) || "Medical aid"}`;
    post(windhoekToday(claim.submittedAt), "claim", claim._id, claim.reference, `Claim submitted · ${who}`, [
      ["1100", claim.total, 0],
      ["4000", 0, claim.total],
    ]);
  }
  for (const event of events) {
    if (event.status !== "written_off") continue;
    const claim = claimById.get(event.claimId);
    if (!claim) continue;
    const amount = Math.max(claim.total - (paidByClaim.get(claim._id) ?? 0), 0);
    post(windhoekToday(event.time), "write_off", event._id, claim.reference, "Claim written off", [
      ["6900", amount, 0],
      ["1100", 0, amount],
    ]);
  }
  for (const invoice of invoices) {
    if (invoice.status === "void") continue;
    const date = windhoekToday(invoice.issuedAt);
    const who = name.get(invoice.patientId) ?? "";
    const vat = invoice.vat ?? 0;
    if (invoice.kind === "copay") {
      post(date, "invoice", invoice._id, invoice.number, `Shortfall moved to the patient · ${who}`, [
        ["1110", invoice.amount, 0],
        ["1100", 0, invoice.amount],
      ]);
    } else {
      post(date, "invoice", invoice._id, invoice.number, `${invoice.kind === "sale" ? "Counter sale" : "Cash visit"} · ${who}`, [
        ["1110", invoice.amount, 0],
        [invoice.kind === "sale" ? "4020" : "4010", 0, invoice.amount - vat],
        ["2200", 0, vat],
      ]);
    }
  }
  for (const payment of payments) {
    const money = accountOf(payment.method, payment.source) === "cash" ? "1000" : "1010";
    const debtor = payment.invoiceId ? "1110" : payment.claimId ? "1100" : payment.source === "patient" ? "1110" : "1100";
    const claim = payment.claimId ? claimById.get(payment.claimId) : undefined;
    post(
      payment.date,
      "payment",
      payment._id,
      payment.receiptNumber ?? claim?.reference ?? payment.payrunReference ?? "",
      `${payment.source === "patient" ? "Payment from" : "Medical aid paid for"} ${name.get(payment.patientId) ?? "patient"}`,
      [
        [money, payment.amount, 0],
        [debtor, 0, payment.amount],
      ],
    );
  }
  for (const expense of expenses) {
    if (expense.status === "void") continue;
    const account = expense.stock ? "2010" : accountForCategory(chart, expense.category);
    const vat = registered ? expense.vat : 0;
    post(expense.date, "bill", expense._id, expense.reference ?? "", `${expense.payee} · ${expense.category}`, [
      [account, expense.amount - vat, 0],
      ["2200", vat, 0],
      ["2000", 0, expense.amount],
    ]);
    if (expense.status === "paid" && expense.paidOn) {
      const money = expense.method === "cash" ? "1000" : "1010";
      post(expense.paidOn, "bill_paid", expense._id, expense.reference ?? "", `Paid ${expense.payee}`, [
        ["2000", expense.amount, 0],
        [money, 0, expense.amount],
      ]);
    }
  }
  for (const move of moves) {
    const value = Math.abs(move.quantity) * move.unitCost;
    if (!value) continue;
    const what = `${itemName.get(move.itemId) ?? "Stock"} × ${Math.abs(move.quantity)}`;
    const pair = (debit: string, credit: string): [string, number, number][] => [
      [debit, value, 0],
      [credit, 0, value],
    ];
    const lines =
      move.kind === "receive"
        ? pair("1200", "2010")
        : move.kind === "sale" || move.kind === "dispense"
          ? pair("5000", "1200")
          : move.kind === "restock"
            ? pair("1200", "5000")
            : move.kind === "use"
              ? pair("5010", "1200")
              : move.kind === "return"
                ? pair("2010", "1200")
                : move.quantity < 0
                  ? pair("5020", "1200")
                  : pair("1200", "5020");
    post(move.date, "stock", move._id, move.reference ?? "", `Stock ${move.kind.replace("_", " ")} · ${what}`, lines);
  }
  for (const row of cashUps) {
    if (row.variance) {
      post(row.date, "cash_up", `${row._id}:variance`, "Day end", row.variance < 0 ? "Cash short at day end" : "Cash over at day end", [
        [row.variance < 0 ? "6960" : "1000", Math.abs(row.variance), 0],
        [row.variance < 0 ? "1000" : "6960", 0, Math.abs(row.variance)],
      ]);
    }
    if (row.banked) {
      post(row.date, "cash_up", `${row._id}:banked`, "Day end", "Cash deposited", [
        ["1010", row.banked, 0],
        ["1000", 0, row.banked],
      ]);
    }
  }
  for (const journal of journals) {
    post(
      journal.date,
      "journal",
      journal._id,
      journal.number,
      journal.memo,
      journal.lines.map((line) => [line.account, line.debit, line.credit]),
    );
  }
  for (const asset of assets) {
    post(asset.acquired, "asset", `${asset._id}:buy`, asset.reference ?? "", `Bought ${asset.name}`, [
      ["1500", asset.cost, 0],
      [asset.paidFrom, 0, asset.cost],
    ]);
    const schedule = depreciationSchedule(asset, upTo);
    for (const month of schedule) {
      post(month.date, "depreciation", `${asset._id}:${month.date}`, "", `Depreciation · ${asset.name}`, [
        ["6950", month.amount, 0],
        ["1510", 0, month.amount],
      ]);
    }
    if (asset.disposed) {
      const accumulated = depreciationSchedule(asset, asset.disposed).reduce((sum, month) => sum + month.amount, 0);
      const proceeds = asset.proceeds ?? 0;
      const gain = proceeds - (asset.cost - accumulated);
      post(asset.disposed, "asset", `${asset._id}:sell`, asset.reference ?? "", `Disposed of ${asset.name}`, [
        ["1010", proceeds, 0],
        ["1510", accumulated, 0],
        ["1500", 0, asset.cost],
        [gain >= 0 ? "4900" : "6950", gain < 0 ? -gain : 0, gain > 0 ? gain : 0],
      ]);
    }
  }
  return { entries: entries.sort((a, b) => a.date.localeCompare(b.date)), chart, practice };
}

export function balances(entries: Entry[], filter: (entry: Entry) => boolean) {
  const out = new Map<string, { debit: number; credit: number }>();
  for (const entry of entries) {
    if (!filter(entry)) continue;
    const row = out.get(entry.account) ?? { debit: 0, credit: 0 };
    row.debit += entry.debit;
    row.credit += entry.credit;
    out.set(entry.account, row);
  }
  return out;
}

/** Positive means the account's normal side: debit for assets and expenses, credit for the rest. */
export function signed(type: AccountType, debit: number, credit: number) {
  return type === "asset" || type === "expense" ? debit - credit : credit - debit;
}
