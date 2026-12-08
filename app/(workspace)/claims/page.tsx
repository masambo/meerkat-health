"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { useState } from "react";
import {
  ArrowRight,
  CircleAlert,
  FileCheck2,
  FileText,
  Search,
  Wallet,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import {
  Empty,
  LoadingState,
  PageHeader,
  StatCard,
  StatusPill,
  selectClass,
} from "@/components/bits";
import { Input } from "@/components/ui/input";
import { label, nad } from "@/lib/format";
import { useMe } from "@/lib/session";

const FILTERS = [
  "draft",
  "validated",
  "ready",
  "submitted",
  "part_paid",
  "rejected",
  "resubmitted",
  "paid",
  "written_off",
];
const TABS = [
  { id: "all", title: "All claims", statuses: FILTERS },
  {
    id: "attention",
    title: "Needs action",
    statuses: ["draft", "validated", "ready", "rejected"],
  },
  {
    id: "submitted",
    title: "Submitted",
    statuses: ["submitted", "resubmitted", "part_paid"],
  },
  { id: "paid", title: "Paid", statuses: ["paid"] },
];

export default function ClaimsPage() {
  const { token } = useMe();
  const [tab, setTab] = useState("all");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const claims = useQuery(api.claims.list, token ? { token } : "skip");
  const active = TABS.find((item) => item.id === tab) ?? TABS[0];
  const filtered =
    claims?.filter(
      (claim) =>
        active.statuses.includes(claim.status) &&
        (!status || claim.status === status) &&
        `${claim.reference} ${claim.patientName} ${claim.externalReference ?? ""}`
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    ) ?? [];
  const outstanding =
    claims
      ?.filter((claim) =>
        ["submitted", "resubmitted", "part_paid"].includes(claim.status),
      )
      .reduce((sum, claim) => sum + Math.max(0, claim.total - claim.paid), 0) ??
    0;

  return (
    <div>
      <PageHeader
        eyebrow="Revenue cycle"
        title="The claims desk"
        description="Check, submit, and follow up. Every claim has a clear next step."
      />
      {claims === undefined ? (
        <LoadingState label="Loading the claims desk…" />
      ) : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                title: "All claims",
                value: String(claims.length),
                Icon: FileText,
                color: "bg-secondary text-primary",
              },
              {
                title: "Awaiting payment",
                value: nad(outstanding),
                Icon: Wallet,
                color: "bg-secondary text-primary",
              },
              {
                title: "Paid in full",
                value: String(
                  claims.filter((claim) => claim.status === "paid").length,
                ),
                Icon: FileCheck2,
                color: "bg-emerald-50 text-emerald-600",
              },
              {
                title: "Rejected claims",
                value: String(
                  claims.filter((claim) => claim.status === "rejected").length,
                ),
                Icon: CircleAlert,
                color: "bg-amber-50 text-amber-600",
              },
            ].map(({ title, value, Icon, color }) => (
              <StatCard
                key={title}
                title={title}
                value={value}
                Icon={Icon}
                tone={color.includes("emerald") ? "good" : color.includes("amber") ? "warn" : "default"}
              />
            ))}
          </div>
          <section className="overflow-hidden rounded-xl border border-border bg-white">
            <div
              className="flex gap-5 overflow-x-auto border-b border-border px-5"
              aria-label="Claim views"
            >
              {TABS.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    setTab(item.id);
                    setStatus("");
                  }}
                  aria-pressed={tab === item.id}
                  className={`flex shrink-0 items-center gap-2 border-b-2 py-4 text-xs ${tab === item.id ? "border-primary font-bold text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
                >
                  {item.title}
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-xs ${tab === item.id ? "bg-secondary" : "bg-muted"}`}
                  >
                    {
                      claims.filter((claim) =>
                        item.statuses.includes(claim.status),
                      ).length
                    }
                  </span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap justify-between gap-3 p-4 sm:px-5">
              <div className="relative w-full sm:max-w-xs">
                <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search claim, patient or receipt…"
                  aria-label="Search claims"
                  className="pl-9 text-xs"
                />
              </div>
              <select
                aria-label="Filter claim status"
                className={`${selectClass} w-full text-xs sm:w-auto`}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="">All statuses</option>
                {FILTERS.filter((item) => active.statuses.includes(item)).map(
                  (item) => (
                    <option key={item} value={item}>
                      {label(item)}
                    </option>
                  ),
                )}
              </select>
            </div>
            {filtered.length === 0 ? (
              <div className="px-5 pb-5">
                <Empty
                  title="No claims in this view"
                  detail={
                    search || status
                      ? "Try a different search or status filter."
                      : "Prepare a claim by running the checks from a patient visit."
                  }
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="text-muted-foreground">
                    <tr>
                      <th className="px-5 font-medium">Claim reference</th>
                      <th className="px-4 font-medium">Patient</th>
                      <th className="px-4 font-medium">Status</th>
                      <th className="px-4 text-right font-medium">
                        Claim total
                      </th>
                      <th className="px-4 text-right font-medium">Received</th>
                      <th className="px-4">
                        <span className="sr-only">Open claim</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((claim) => (
                      <tr key={claim.id} className="border-t border-border/70">
                        <td className="px-5">
                          <Link
                            href={`/claims/${claim.id}`}
                            className="font-bold text-primary hover:underline"
                          >
                            {claim.reference}
                          </Link>
                          {claim.externalReference && (
                            <span className="block max-w-52 break-words text-xs text-muted-foreground">
                              Receipt {claim.externalReference}
                            </span>
                          )}
                        </td>
                        <td className="px-4 font-medium">
                          {claim.patientName}
                        </td>
                        <td className="px-4">
                          <StatusPill status={claim.status} />
                        </td>
                        <td className="px-4 text-right tabular-nums">
                          {nad(claim.total)}
                        </td>
                        <td className="px-4 text-right text-muted-foreground tabular-nums">
                          {nad(claim.paid)}
                        </td>
                        <td className="px-4">
                          <Link
                            href={`/claims/${claim.id}`}
                            aria-label={`Open ${claim.reference}`}
                            className="inline-flex rounded-lg p-2 text-muted-foreground hover:bg-secondary hover:text-primary"
                          >
                            <ArrowRight className="size-3.5" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="border-t border-border px-5 py-4 text-xs text-muted-foreground">
              Showing {filtered.length} of {claims.length} claims · Amounts in
              Namibian dollars
            </div>
          </section>
        </>
      )}
    </div>
  );
}
