"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { CircleCheck, FilePlus2, Hourglass, Plus, Stethoscope } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { addDays } from "@/convex/lib/reference";
import { Empty, LoadingState, PageHeader, StatCard, StatusPill, PersonCell } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorText, formatDay, localToday, nad } from "@/lib/format";
import { useMe } from "@/lib/session";

const FILTERS = [
  ["open", "Open"],
  ["accepted", "Accepted"],
  ["invoiced", "Invoiced"],
  ["closed", "Expired or declined"],
  ["all", "All"],
] as const;
type Filter = (typeof FILTERS)[number][0];

const IN_FILTER: Record<Filter, (state: string) => boolean> = {
  open: (state) => state === "draft" || state === "sent",
  accepted: (state) => state === "accepted",
  invoiced: (state) => state === "invoiced",
  closed: (state) => state === "expired" || state === "declined",
  all: () => true,
};

export default function QuotesPage() {
  const { token } = useMe();
  const router = useRouter();
  const today = localToday();
  const data = useQuery(api.quotes.list, token ? { token, today } : "skip");
  const fromPlan = useMutation(api.quotes.fromPlan);
  const [filter, setFilter] = useState<Filter>("open");
  const [search, setSearch] = useState("");
  const [copying, setCopying] = useState<string | null>(null);

  if (!data) return <LoadingState label="Loading quotes…" />;

  const open = data.quotes.filter((quote) => IN_FILTER.open(quote.state));
  const accepted = data.quotes.filter((quote) => quote.state === "accepted");
  const soon = open.filter((quote) => quote.validUntil <= addDays(today, 7));
  const needle = search.trim().toLowerCase();
  const shown = data.quotes
    .filter((quote) => IN_FILTER[filter](quote.state))
    .filter((quote) => !needle || quote.number.toLowerCase().includes(needle) || quote.patientName.toLowerCase().includes(needle));

  function copy(recordId: Id<"clinicalRecords">) {
    if (!token) return;
    setCopying(recordId);
    void fromPlan({ token, recordId, today })
      .then((id) => {
        toast.success("Quote created from the treatment plan");
        router.push(`/quotes/${id}`);
      })
      .catch((error) => toast.error(errorText(error)))
      .finally(() => setCopying(null));
  }

  return (
    <div>
      <PageHeader
        eyebrow="Money"
        title="Quotes"
        description="Give patients an estimate before treatment starts. Print or send it with your logo, mark it accepted, then turn it into an invoice in one step."
        action={
          <Button asChild>
            <Link href="/quotes/new">
              <Plus /> New quote
            </Link>
          </Button>
        }
      />

      <div className="stagger mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard title="Open quotes" value={String(open.length)} hint={`${nad(open.reduce((sum, quote) => sum + quote.total, 0))} quoted`} Icon={FilePlus2} />
        <StatCard
          title="Accepted, to invoice"
          value={String(accepted.length)}
          hint={nad(accepted.reduce((sum, quote) => sum + quote.total, 0))}
          Icon={CircleCheck}
          tone={accepted.length ? "good" : "default"}
        />
        <StatCard
          title="Expiring this week"
          value={String(soon.length)}
          hint="Follow up before they lapse"
          Icon={Hourglass}
          tone={soon.length ? "warn" : "default"}
        />
      </div>

      {data.plans.length ? (
        <section className="mb-6 animate-in fade-in-0 rounded-xl border border-primary/20 bg-primary/[0.04] p-4 duration-500">
          <div className="mb-3 flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Stethoscope className="size-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold">Treatment plans from the doctors</h2>
              <p className="text-[13px] text-muted-foreground">
                Written on a visit. Make one a quote to track it, mark it accepted and invoice it.
              </p>
            </div>
          </div>
          <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {data.plans.map((plan) => (
              <li key={plan.id} className="flex items-center gap-3 rounded-lg border bg-white px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold">{plan.patientName}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDay(plan.date, "short")} · {plan.lines} {plan.lines === 1 ? "item" : "items"} · <b className="text-foreground">{nad(plan.total)}</b>
                  </p>
                </div>
                <Button size="sm" variant="outline" asChild>
                  <Link href={`/records/${plan.id}`}>View</Link>
                </Button>
                <Button size="sm" disabled={copying === plan.id} onClick={() => copy(plan.id)}>
                  Make a quote
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {FILTERS.map(([key, text]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full border px-3 py-1 text-xs transition-colors ${filter === key ? "border-primary bg-primary text-primary-foreground" : "bg-white hover:bg-muted"}`}
          >
            {text}
          </button>
        ))}
        <Input className="ml-auto w-64" placeholder="Search number or patient" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>

      {shown.length === 0 ? (
        <Empty
          title={data.quotes.length ? "No quotes here" : "No quotes yet"}
          detail={data.quotes.length ? "Try another filter." : "Create a quote for a patient, or make one from a doctor's treatment plan."}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b bg-muted/40">
                <th className="px-4 py-2.5">Quote</th>
                <th className="px-4 py-2.5">Patient</th>
                <th className="px-4 py-2.5">Date</th>
                <th className="px-4 py-2.5">Valid until</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody>
              {shown.map((quote) => (
                <tr key={quote.id} className="border-b last:border-0">
                  <td className="px-4 py-2.5 font-bold">
                    <Link href={`/quotes/${quote.id}`} className="hover:underline">
                      {quote.number}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">
                    <PersonCell name={quote.patientName} />
                  </td>
                  <td className="px-4 py-2.5">{formatDay(quote.date, "short")}</td>
                  <td className={`px-4 py-2.5 ${quote.state === "expired" ? "text-muted-foreground line-through" : ""}`}>
                    {formatDay(quote.validUntil, "short")}
                  </td>
                  <td className="px-4 py-2.5 text-right font-bold tabular-nums">{nad(quote.total)}</td>
                  <td className="px-4 py-2.5">
                    <StatusPill status={quote.state} />
                  </td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    {quote.invoiceId ? (
                      <Button size="sm" variant="ghost" asChild>
                        <Link href={`/invoices/${quote.invoiceId}`}>Invoice</Link>
                      </Button>
                    ) : null}
                    <Button size="sm" variant="ghost" asChild>
                      <Link href={`/quotes/${quote.id}`}>Open</Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

