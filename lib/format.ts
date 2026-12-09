export function localToday() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function addDays(iso: string, days: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  const nextMonth = String(date.getMonth() + 1).padStart(2, "0");
  const nextDay = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${nextMonth}-${nextDay}`;
}

export function nad(cents: number) {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(Math.round(cents));
  const whole = Math.floor(absolute / 100).toLocaleString("en-US");
  const fraction = String(absolute % 100).padStart(2, "0");
  return `${sign}N$${whole}.${fraction}`;
}

export function parseNad(input: string) {
  const normalized = input.replace(/[N$\s,]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function formatDay(
  iso: string,
  style: "long" | "full" | "short" = "long",
) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 10),
  );
  return new Intl.DateTimeFormat("en-NA", {
    weekday: style === "full" ? "long" : undefined,
    day: "numeric",
    month: style === "short" ? "short" : "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatWhen(time: number) {
  return new Intl.DateTimeFormat("en-NA", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Windhoek",
  }).format(time);
}

export function errorText(error: unknown) {
  const raw = error instanceof Error ? error.message : "Something went wrong.";
  const match = raw.match(/Uncaught Error:\s*([\s\S]+)$/);
  return (match?.[1] ?? raw).trim();
}

export const CLAIM_LABEL: Record<string, string> = {
  accepted: "Accepted",
  declined: "Declined",
  invoiced: "Invoiced",
  expired: "Expired",
  draft: "Draft",
  validated: "Checked",
  ready: "Ready",
  submitted: "Submitted",
  paid: "Paid",
  part_paid: "Part paid",
  rejected: "Rejected",
  resubmitted: "Resubmitted",
  written_off: "Written off",
  expected: "Expected",
  arrived: "Arrived",
  in_consult: "In consult",
  done: "Done",
  issued: "Issued",
  cancelled: "Cancelled",
  no_show: "No-show",
  completed: "Completed",
  matched: "Matched",
  exception: "Exception",
  resolved: "Resolved",
  duplicate: "Duplicate",
  void: "Void",
  queued: "Queued",
  sent: "Sent",
  failed: "Failed",
  open: "Open",
  billed: "Billed",
  closed: "Closed",
  medical_aid: "Medical aid",
  patient: "Patient",
  payrun: "Payrun",
  cash: "Cash",
  copay: "Co-payment",
  at_lab: "At the lab",
  ready_to_fit: "Ready to fit",
  fitted: "Fitted",
  on_order: "On order",
  ready_to_collect: "Ready to collect",
  collected: "Collected",
  spectacles: "Spectacles",
  contacts: "Contact lenses",
  booked: "Booked",
  imaged: "Imaged",
  reported: "Reported",
  received: "Received",
  in_process: "In process",
  result_ready: "Result ready",
  active: "Active",
  complete: "Complete",
  waiting: "Waiting",
  seen: "Seen",
  letter_sent: "Letter sent",
  xray: "X-ray",
  ultrasound: "Ultrasound",
  ct: "CT",
  blood: "Blood",
  urine: "Urine",
  swab: "Swab",
  sale: "Counter sale",
  overdue: "Overdue",
  card: "Card",
  eft: "EFT",
  mobile: "Mobile money",
  cheque: "Cheque",
  unpaid: "Unpaid",
  ordered: "Ordered",
  part_received: "Part received",
  out: "Out of stock",
  low: "Reorder",
  expiring: "Expiring",
  ok: "In stock",
  receive: "Received",
  use: "Used in practice",
  write_off: "Written off",
  count: "Stock count",
  return: "Returned",
  dispense: "Dispensed",
};

export const METHOD_LABEL: Record<string, string> = {
  cash: "Cash",
  card: "Card",
  eft: "EFT",
  mobile: "Mobile money",
  cheque: "Cheque",
};

export const ROLE_LABEL: Record<string, string> = {
  platform_admin: "Platform admin",
  practice_admin: "Practice admin",
  doctor: "Doctor",
  secretary: "Secretary",
};

const TONE: Record<string, string> = {
  sent: "bg-sky-50 text-sky-800",
  accepted: "bg-emerald-100 text-emerald-800",
  declined: "bg-red-100 text-red-800",
  invoiced: "bg-highlight/55 text-highlight-foreground",
  expired: "bg-slate-200 text-slate-600",
  draft: "bg-slate-100 text-slate-700",
  validated: "bg-sky-50 text-sky-800",
  ready: "bg-highlight/55 text-highlight-foreground",
  submitted: "bg-indigo-50 text-indigo-800",
  resubmitted: "bg-indigo-50 text-indigo-800",
  paid: "bg-emerald-100 text-emerald-800",
  part_paid: "bg-amber-100 text-amber-900",
  rejected: "bg-red-100 text-red-800",
  written_off: "bg-slate-200 text-slate-600",
  expected: "bg-slate-100 text-slate-700",
  arrived: "bg-highlight/55 text-highlight-foreground",
  in_consult: "bg-amber-100 text-amber-900",
  done: "bg-emerald-100 text-emerald-800",
  issued: "bg-amber-100 text-amber-900",
  cancelled: "bg-slate-200 text-slate-600",
  no_show: "bg-amber-100 text-amber-900",
  completed: "bg-emerald-100 text-emerald-800",
  matched: "bg-emerald-100 text-emerald-800",
  exception: "bg-red-100 text-red-800",
  resolved: "bg-sky-50 text-sky-800",
  duplicate: "bg-slate-100 text-slate-700",
  void: "bg-slate-200 text-slate-600",
  queued: "bg-highlight/55 text-highlight-foreground",
  open: "bg-slate-100 text-slate-700",
  billed: "bg-highlight/55 text-highlight-foreground",
  at_lab: "bg-amber-100 text-amber-900",
  ready_to_fit: "bg-highlight/55 text-highlight-foreground",
  fitted: "bg-emerald-100 text-emerald-800",
  on_order: "bg-amber-100 text-amber-900",
  ready_to_collect: "bg-highlight/55 text-highlight-foreground",
  collected: "bg-emerald-100 text-emerald-800",
  booked: "bg-slate-100 text-slate-700",
  imaged: "bg-amber-100 text-amber-900",
  reported: "bg-emerald-100 text-emerald-800",
  received: "bg-slate-100 text-slate-700",
  in_process: "bg-amber-100 text-amber-900",
  result_ready: "bg-emerald-100 text-emerald-800",
  active: "bg-highlight/55 text-highlight-foreground",
  complete: "bg-emerald-100 text-emerald-800",
  waiting: "bg-amber-100 text-amber-900",
  seen: "bg-highlight/55 text-highlight-foreground",
  letter_sent: "bg-emerald-100 text-emerald-800",
  unpaid: "bg-amber-100 text-amber-900",
  ordered: "bg-indigo-50 text-indigo-800",
  part_received: "bg-amber-100 text-amber-900",
  out: "bg-red-100 text-red-800",
  low: "bg-amber-100 text-amber-900",
  expiring: "bg-orange-100 text-orange-800",
  ok: "bg-emerald-100 text-emerald-800",
  sale: "bg-highlight/55 text-highlight-foreground",
  overdue: "bg-red-100 text-red-800",
};

export function statusClass(status: string) {
  return TONE[status] ?? "bg-slate-100 text-slate-700";
}

export function label(status: string) {
  return CLAIM_LABEL[status] ?? status;
}

/** "Good morning" before noon, "Good afternoon" until five, then "Good evening". */
export function greeting() {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}
