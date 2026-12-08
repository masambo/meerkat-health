import { addDays, localToday } from "@/lib/format";
import type { InvoiceData, QuoteData, ReceiptData, StatementData } from "./bodies";

/** Example documents for previews. Amounts are in cents. */
export function sampleDocuments(vatRegistered: boolean) {
  const today = localToday();
  const vat = (gross: number) => (vatRegistered ? Math.round((gross * 15) / 115) : 0);
  const lines = [
    { code: "0190", description: "Consultation, established patient", quantity: 1, unitPrice: 52000 },
    { code: "M-AMOX500", description: "Amoxicillin 500 mg capsules", quantity: 15, unitPrice: 850 },
    { code: "0308", description: "Wound dressing, small", quantity: 1, unitPrice: 18500 },
  ].map((line) => ({ ...line, total: line.quantity * line.unitPrice, vat: vat(line.quantity * line.unitPrice) }));
  const amount = lines.reduce((sum, line) => sum + line.total, 0);

  const invoice: InvoiceData = {
    number: "INV-2026-0142",
    status: "issued",
    issued: today,
    dueDate: addDays(today, 30),
    amount,
    vat: lines.reduce((sum, line) => sum + line.vat, 0),
    paid: 30000,
    balance: amount - 30000,
    lines,
    payments: [{ id: "sample", date: today, amount: 30000, method: "card", receipt: "RC-2026-0310" }],
    patient: { name: "Ndapewa Shikongo", address: "14 Nelson Mandela Avenue, Windhoek", phone: "081 234 5678" },
  };

  const quote: QuoteData = {
    reference: "Q-7F3A21C9",
    date: today,
    validUntil: addDays(today, 30),
    patient: { name: "Ndapewa Shikongo", lines: ["ID 85031200345", "Medical aid Namibia Medical Care · 4402187 · 00"] },
    items: [
      { tooth: 16, tariffCode: "8351", description: "Composite filling, two surfaces", fee: 98000 },
      { tooth: 26, tariffCode: "8132", description: "Root canal treatment, molar", fee: 465000 },
      { tooth: 26, tariffCode: "8409", description: "Porcelain crown", fee: 720000 },
      { tariffCode: "8155", description: "Scale and polish", fee: 64000 },
    ],
    provider: { name: "Dr Iyaloo Hamutenya", qualification: "Dentist", providerNumber: "0412345" },
  };

  const statement: StatementData = {
    date: today,
    patient: { name: "Ndapewa Shikongo", address: "14 Nelson Mandela Avenue, Windhoek", phone: "081 234 5678", cover: "Namibia Medical Care · 4402187" },
    balance: 141250,
    lines: [
      { date: addDays(today, -74), description: "Shortfall on claim CLM-2026-0088", reference: "INV-2026-0091", debit: 42000, credit: 0, balance: 42000 },
      { date: addDays(today, -60), description: "Payment, EFT", reference: "RC-2026-0201", debit: 0, credit: 20000, balance: 22000 },
      { date: addDays(today, -21), description: "Consultation and dressing", reference: "INV-2026-0128", debit: 61250, credit: 0, balance: 83250 },
      { date: addDays(today, -2), description: "Consultation and medicine", reference: "INV-2026-0142", debit: 58000, credit: 0, balance: 141250 },
    ],
    ageing: [
      { label: "Not yet due", total: 58000 },
      { label: "30 days", total: 61250 },
      { label: "60 days", total: 22000 },
      { label: "90 days", total: 0 },
      { label: "120+ days", total: 0 },
    ],
    atAid: [{ reference: "CLM-2026-0131", fund: "Namibia Medical Care", outstanding: 38400 }],
  };

  const receipt: ReceiptData = {
    number: "RC-2026-0310",
    patient: "Ndapewa Shikongo",
    amount: 30000,
    method: "card",
    reference: "Auth 448120",
    date: today,
    invoice: { number: invoice.number, amount },
    balance: amount - 30000,
    clerk: "Reception",
  };

  return { invoice, quote, statement, receipt };
}
