import { internalMutation } from "./_generated/server";
import { balanceText, CONSENT_SMS, windhoekToday } from "./lib/reference";

export const queueOverdueReminders = internalMutation({
  args: {},
  handler: async (ctx) => {
    const today = windhoekToday();
    const invoices = await ctx.db.query("invoices").collect();
    let queued = 0;
    for (const invoice of invoices) {
      if (invoice.status !== "issued" || invoice.dueDate >= today) continue;
      const patient = await ctx.db.get(invoice.patientId);
      if (!patient?.phone || patient.smsOptOut) continue;
      const consents = await ctx.db
        .query("consents")
        .withIndex("by_patient", (q) => q.eq("patientId", patient._id))
        .collect();
      if (!consents.some((consent) => consent.type === CONSENT_SMS && consent.granted)) continue;
      const messages = await ctx.db
        .query("messages")
        .withIndex("by_patient", (q) => q.eq("patientId", patient._id))
        .collect();
      const recent = messages.some(
        (message) => message.text.includes(invoice.number) && message.time > Date.now() - 7 * 86_400_000,
      );
      if (recent) continue;
      await ctx.db.insert("messages", {
        practiceId: invoice.practiceId,
        patientId: patient._id,
        invoiceId: invoice._id,
        text: balanceText(invoice.number, invoice.amount),
        status: "queued",
        time: Date.now(),
        channel: "sms",
      });
      queued += 1;
    }
    return queued;
  },
});
