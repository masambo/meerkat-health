export type Severity = "error" | "warning";

export type RuleRow = {
  code: string;
  severity: Severity;
  message: string;
  active: boolean;
};

export type CodeRow = {
  code: string;
  description: string;
  active: boolean;
  qualification?: string;
  benchmarkCents?: number;
  validFrom?: string;
};

export type ItemInput = {
  tariffCode: string;
  icd10: string;
  secondaryIcd10?: string[];
  quantity: number;
  amount: number;
  /** Medicine from the practice stock, billed by NAPPI code rather than a tariff. */
  medicine?: boolean;
};

export type CheckContext = {
  practiceNumber: string;
  providerNumber: string;
  qualification: string;
  isCash: boolean;
  fund: string;
  memberNumber: string;
  dependantCode: string;
  hasBillingConsent: boolean;
  serviceDate: string;
  today: string;
  items: ItemInput[];
  tariffs: Map<string, CodeRow>;
  diagnoses: Map<string, CodeRow>;
};

export type CheckHit = {
  code: string;
  severity: Severity;
  message: string;
};

export function secondaryDiagnoses(primary: string, input: string[]) {
  if (input.length > 9) throw new Error("Choose up to nine secondary diagnoses per service.");
  const codes = input.map((code) => code.trim().toUpperCase());
  if (codes.includes("")) throw new Error("Choose a code for each secondary diagnosis.");
  if (new Set([primary.trim().toUpperCase(), ...codes]).size !== codes.length + 1) {
    throw new Error("Each diagnosis on a service must be different.");
  }
  return codes;
}

function daysBetween(from: string, to: string) {
  const match = (value: string) => /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const start = match(from);
  const end = match(to);
  if (!start || !end) return null;
  const startUtc = Date.UTC(Number(start[1]), Number(start[2]) - 1, Number(start[3]));
  const endUtc = Date.UTC(Number(end[1]), Number(end[2]) - 1, Number(end[3]));
  const startDate = new Date(startUtc);
  const endDate = new Date(endUtc);
  if (
    startDate.getUTCFullYear() !== Number(start[1]) ||
    startDate.getUTCMonth() !== Number(start[2]) - 1 ||
    startDate.getUTCDate() !== Number(start[3]) ||
    endDate.getUTCFullYear() !== Number(end[1]) ||
    endDate.getUTCMonth() !== Number(end[2]) - 1 ||
    endDate.getUTCDate() !== Number(end[3])
  ) {
    return null;
  }
  return Math.round((endUtc - startUtc) / 86_400_000);
}

export function runChecks(rules: RuleRow[], context: CheckContext): CheckHit[] {
  const active = new Map(rules.filter((rule) => rule.active).map((rule) => [rule.code, rule]));
  const hits: CheckHit[] = [];
  const add = (code: string, when: boolean, detail?: string) => {
    const rule = active.get(code);
    if (!rule || !when) return;
    hits.push({
      code,
      severity: rule.severity,
      message: detail ? `${rule.message} ${detail}` : rule.message,
    });
  };

  add("practice_number", !/^\d{13}$/.test(context.practiceNumber));
  add("provider_present", !/^\d{13}$/.test(context.providerNumber));
  add("services_present", context.items.length === 0);
  add("consent_recorded", !context.hasBillingConsent);
  add("service_date", daysBetween(context.serviceDate, context.today) === null);

  const age = daysBetween(context.serviceDate, context.today);
  if (age !== null) {
    add("service_date_future", age < 0);
    add("submission_window", age > 120);
    add("submission_window_warn", age > 90 && age <= 120);
  }

  if (!context.isCash) {
    add(
      "membership",
      !context.fund.trim() || !context.memberNumber.trim() || !context.dependantCode.trim(),
    );
    add("dependant_code", !/^\d{2}$/.test(context.dependantCode));
  }

  const seenTariffs = new Set<string>();
  for (const item of context.items) {
    const tariff = context.tariffs.get(item.tariffCode);
    add("icd10_present", !item.icd10.trim(), `(${item.tariffCode || "line"})`);
    const codes = [item.icd10, ...(item.secondaryIcd10 ?? [])];
    for (const code of codes.filter((value) => value.trim())) {
      const diagnosis = context.diagnoses.get(code.trim().toUpperCase());
      const tooEarly = Boolean(diagnosis?.validFrom && context.serviceDate < diagnosis.validFrom);
      add("icd10_known", !diagnosis?.active || tooEarly, `(${item.tariffCode}, ${code}${tooEarly ? ", effective " + diagnosis?.validFrom : ""})`);
    }
    const tariffTooEarly = Boolean(tariff?.validFrom && context.serviceDate < tariff.validFrom);
    if (item.medicine) {
      add("quantity", item.quantity < 1, `(${item.tariffCode})`);
      add("amount_positive", item.amount <= 0, `(${item.tariffCode})`);
      continue;
    }
    add("tariff_known", !tariff?.active || tariffTooEarly, `(${item.tariffCode}${tariffTooEarly ? ", effective " + tariff?.validFrom : ""})`);
    add(
      "tariff_allowed",
      Boolean(tariff?.active && tariff.qualification && tariff.qualification !== context.qualification),
      `(${item.tariffCode} is for ${tariff?.qualification ?? "another qualification"})`,
    );
    add("quantity", item.quantity < 1, `(${item.tariffCode})`);
    add("amount_positive", item.amount <= 0, `(${item.tariffCode})`);
    if (seenTariffs.has(item.tariffCode)) add("duplicate_line", true, `(${item.tariffCode})`);
    seenTariffs.add(item.tariffCode);
    if (tariff?.benchmarkCents && item.quantity > 0) {
      const unit = Math.round(item.amount / item.quantity);
      add(
        "benchmark_amount",
        unit > Math.round(tariff.benchmarkCents * 1.1),
        `(${item.tariffCode})`,
      );
    }
  }

  return hits;
}
