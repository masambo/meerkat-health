"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { ArrowRight, CircleCheck, CircleAlert } from "lucide-react";
import { AreaChart, Donut } from "@/components/charts";
import { CountUp } from "@/components/count-up";
import { api } from "@/convex/_generated/api";
import { useMe } from "@/lib/session";
import { label, nad } from "@/lib/format";

export function DashboardInsights({
  today,
  openAmount,
  overdueAmount,
  overdueCount,
  incomeByMonth,
  lastMonthToDate,
}: {
  today: string;
  openAmount: number;
  overdueAmount: number;
  overdueCount: number;
  incomeByMonth: { month: string; amount: number }[];
  lastMonthToDate: number;
}) {
  const { token } = useMe();
  const claims = useQuery(api.claims.list, token ? { token } : "skip");
  const summary = useQuery(
    api.reports.summary,
    token ? { token, from: `${today.slice(0, 7)}-01`, to: today } : "skip",
  );
  const groups = [
    {
      name: "To prepare",
      statuses: ["draft", "validated", "ready"],
      color: "var(--chart-3)",
    },
    {
      name: "Awaiting payment",
      statuses: ["submitted", "resubmitted", "part_paid"],
      color: "var(--primary)",
    },
    { name: "Paid", statuses: ["paid"], color: "#2a9e7e" },
    { name: "Rejected", statuses: ["rejected"], color: "#dc8562" },
    { name: "Written off", statuses: ["written_off"], color: "#a4afc0" },
  ].map((group) => ({
    ...group,
    count:
      claims?.filter((claim) => group.statuses.includes(claim.status)).length ??
      0,
  }));
  const total = claims?.length ?? 0;
  const rejected =
    claims?.filter((claim) => claim.status === "rejected").slice(0, 2) ?? [];
  const incomeColors = ["var(--primary)", "var(--highlight)", "#2a9e7e"];

  const thisMonth = incomeByMonth[incomeByMonth.length - 1]?.amount ?? 0;
  const change = lastMonthToDate > 0 ? Math.round(((thisMonth - lastMonthToDate) / lastMonthToDate) * 100) : null;
  const monthName = (key: string, style: "short" | "long") =>
    new Intl.DateTimeFormat("en-NA", { month: style, year: style === "long" ? "numeric" : undefined, timeZone: "UTC" }).format(
      new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1)),
    );

  return (
    <div className="stagger mt-6 grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <section className="min-w-0 rounded-xl border border-border bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold">Money in</h2>
            <p className="mt-1 text-xs text-muted-foreground">Payments recorded, last six months. Point at a month for its total.</p>
          </div>
          <div className="text-right">
            <p className="text-2xl font-bold tracking-[-0.03em] tabular-nums">
              <CountUp text={nad(thisMonth)} />
            </p>
            <p className="mt-0.5 flex items-center justify-end gap-1.5 text-xs text-muted-foreground">
              {change !== null ? (
                <span className={`rounded-full px-1.5 py-px font-bold ${change >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                  {change >= 0 ? "↑" : "↓"} {Math.abs(change)}%
                </span>
              ) : null}
              this month{change !== null ? " vs the same days last month" : ""}
            </p>
          </div>
        </div>
        <div className="mt-4">
          <AreaChart
            label="Payments recorded per month"
            format={nad}
            points={incomeByMonth.map((item) => ({ label: monthName(item.month, "short"), detail: monthName(item.month, "long"), value: item.amount }))}
          />
        </div>
        <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex flex-wrap gap-2">
            {(summary?.income ?? []).map((source, index) => (
              <span key={source.source} className="inline-flex items-center gap-1.5 rounded-full bg-muted/70 px-2.5 py-1 text-xs">
                <span className="size-2 rounded-full" style={{ backgroundColor: incomeColors[index] }} />
                <span className="text-muted-foreground">{label(source.source)}</span>
                <b className="tabular-nums">{nad(source.amount)}</b>
              </span>
            ))}
          </div>
          <Link href="/invoices" className="flex items-center gap-3 rounded-lg bg-primary/4 px-3 py-2 text-xs hover:bg-secondary">
            <span>
              <span className="block text-muted-foreground">Patients owe</span>
              <b className="text-sm tabular-nums">{nad(openAmount)}</b>
            </span>
            <span className="text-right">
              <span className="block font-medium text-[#b05d3b]">{overdueCount} overdue</span>
              <span className="text-muted-foreground tabular-nums">{nad(overdueAmount)}</span>
            </span>
          </Link>
        </div>
      </section>

      <section className="min-w-0 rounded-xl border border-border bg-white p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold">Your claims, at a glance</h2>
            <p className="mt-1 text-xs text-muted-foreground">From the first check to the final payment.</p>
          </div>
          <Link href="/claims" className="rounded-lg p-2 text-muted-foreground hover:bg-secondary hover:text-primary" aria-label="View all claims">
            <ArrowRight className="size-4" />
          </Link>
        </div>
        {claims === undefined ? (
          <div className="shimmer mt-6 h-40 rounded-xl" aria-hidden="true" />
        ) : (
          <>
            <div className="mt-5 flex flex-wrap items-center gap-6">
              <Donut
                label={groups.map((group) => `${group.name}: ${group.count}`).join(", ")}
                parts={groups.map((group) => ({ name: group.name, value: group.count, color: group.color }))}
              >
                <span className="text-3xl font-bold tracking-tight tabular-nums">
                  <CountUp text={String(total)} />
                </span>
                <span className="text-xs text-muted-foreground">claims</span>
              </Donut>
              <ul className="min-w-[160px] flex-1 space-y-2.5">
                {groups.map((group) => (
                  <li key={group.name} className="flex items-center gap-2 text-xs">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: group.color }} />
                    <span className="text-muted-foreground">{group.name}</span>
                    <span className="ml-auto font-bold tabular-nums">{group.count}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="mt-5 border-t border-border pt-4">
              {rejected.length ? (
                <>
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-bold text-[#b05d3b]">
                    <CircleAlert className="size-3.5" />
                    Needs your attention
                  </p>
                  {rejected.map((claim) => (
                    <Link
                      key={claim.id}
                      href={`/claims/${claim.id}`}
                      className="flex items-center justify-between gap-2 rounded-lg py-1.5 text-xs hover:text-primary"
                    >
                      <span className="truncate">
                        <span className="font-bold">{claim.reference}</span>
                        <span className="ml-2 text-muted-foreground">{claim.patientName}</span>
                      </span>
                      <ArrowRight className="size-3 shrink-0" />
                    </Link>
                  ))}
                </>
              ) : (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <CircleCheck className="size-4 text-emerald-600" />
                  No rejected claims to follow up.
                </p>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
