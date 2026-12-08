"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { PageHeader } from "@/components/bits";
import { HubCard, HubSection } from "@/components/hub";
import { localToday, nad } from "@/lib/format";
import { useMe } from "@/lib/session";

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export default function MoneyPage() {
  const { token } = useMe();
  const today = localToday();
  const data = useQuery(api.hub.money, token ? { token, today } : "skip");

  return (
    <div>
      <PageHeader
        eyebrow="Money"
        title="Money"
        description="Everything to do with getting paid and paying your way. Open a card to get started."
      />

      <HubSection title="Getting paid" description="Bill patients and medical aids, and follow up what is owed.">
        <HubCard
          href="/quotes"
          icon="quote"
          loading={!data}
          title="Quotes"
          description="Estimates for treatment before it starts. Turn an accepted quote into an invoice."
          stat={data ? plural(data.openQuotes, "open quote") : undefined}
          note={data ? (data.acceptedQuotes ? `${data.acceptedQuotes} accepted, to invoice` : `${nad(data.openQuotesValue)} quoted`) : undefined}
          tone={data?.acceptedQuotes ? "good" : "default"}
        />
        <HubCard
          href="/invoices"
          icon="invoice" loading={!data}
          title="Invoices"
          description="Cash visits, shortfalls and counter sales. Take payment and print receipts."
          stat={data ? plural(data.openInvoices, "open invoice") : undefined}
          note={data?.overdueInvoices ? `${data.overdueInvoices} overdue` : undefined}
          tone={data?.overdueInvoices ? "warn" : "default"}
        />
        <HubCard
          href="/claims"
          icon="claim" loading={!data}
          title="Medical aid claims"
          description="Check, send and track claims through to payment."
          stat={data ? plural(data.claimsToAction, "claim") + " to action" : undefined}
          note={data?.claimsRejected ? `${data.claimsRejected} rejected` : data ? `${data.claimsWithFund} with funds` : undefined}
          tone={data?.claimsRejected ? "warn" : "default"}
        />
        <HubCard
          href="/payments"
          icon="payment" loading={!data}
          title="Payments"
          description="Record money received and import medical aid remittances."
          stat={data ? nad(data.receivedThisMonth) : undefined}
          note={data ? `this month · ${plural(data.paymentsThisMonth, "payment")}` : undefined}
        />
      </HubSection>

      <HubSection title="Day to day" description="Close each day, follow up what patients owe, and keep track of what the practice spends." columns={3}>
        <HubCard
          href="/cashbook"
          icon="cashbook" loading={!data}
          title="Cash book and day end"
          description="Count the till, bank the cash and see running cash and bank balances."
          stat={data ? nad(data.takenToday) : undefined}
          note={data ? (data.dayClosed ? "today is closed" : "taken today, not closed") : undefined}
          tone={data?.dayClosed ? "good" : "default"}
        />
        <HubCard
          href="/debtors"
          icon="debtors" loading={!data}
          title="Debtors"
          description="Who owes what and for how long. Send statements and reminders."
          stat={data ? nad(data.patientsOwe) : undefined}
          note="owed by patients"
        />
        <HubCard
          href="/expenses"
          icon="expense" loading={!data}
          title="Expenses and bills"
          description="Supplier bills, rent, salaries and petty cash, with VAT to claim back."
          stat={data ? nad(data.unpaidBillsTotal) : undefined}
          note={data ? (data.lateBills ? `${data.lateBills} late` : `${plural(data.unpaidBills, "bill")} to pay`) : undefined}
          tone={data?.lateBills ? "warn" : "default"}
        />
      </HubSection>

      <HubSection title="Reports and tax" description="See how the practice is doing and keep NamRA and your accountant happy." columns={3}>
        <HubCard href="/accounts" icon="accounts" title="Accounts and tax" description="Income statement, balance sheet, VAT, provisional tax, bank reconciliation." />
        <HubCard href="/reports" icon="reports" title="Reports" description="Practice activity, income by source and claims performance." />
        <HubCard
          href="/rules"
          icon="rules"
          title="Claim rules"
          description="The checks every claim passes before it is sent."
        />
      </HubSection>
    </div>
  );
}
