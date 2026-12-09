"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Plus,
  Search,
  Upload,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { Empty, LoadingState, PageHeader, StatCard } from "@/components/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDay } from "@/lib/format";
import { useMe } from "@/lib/session";

export default function PatientsPage() {
  const { token, me } = useMe();
  const [search, setSearch] = useState("");
  const [cover, setCover] = useState("all");
  const [page, setPage] = useState(1);
  const patients = useQuery(api.patients.list, token ? { token } : "skip");
  const canEdit =
    me?.user.role === "practice_admin" || me?.user.role === "secretary";
  const needle = search.trim().toLowerCase();
  const filtered =
    patients?.filter((patient) => {
      const cash = patient.cashPatient || !patient.fund;
      return (
        (cover === "all" || (cover === "cash" ? cash : !cash)) &&
        [
          patient.firstName,
          patient.lastName,
          patient.idNumber,
          patient.phone,
          patient.memberNumber,
          patient.fund,
        ]
          .join(" ")
          .toLowerCase()
          .includes(needle)
      );
    }) ?? [];
  const pageCount = Math.max(1, Math.ceil(filtered.length / 10));
  const currentPage = Math.min(page, pageCount);
  const rows = filtered.slice((currentPage - 1) * 10, currentPage * 10);
  const cashCount =
    patients?.filter((patient) => patient.cashPatient || !patient.fund)
      .length ?? 0;

  return (
    <div>
      <PageHeader
        eyebrow="Patient care"
        title="Your patient register"
        description="Every patient’s details, cover, and consent. Connected in one place."
        action={
          canEdit ? (
            <>
            <Button variant="outline" asChild>
              <Link href="/patients/import">
                <Upload />
                Import
              </Link>
            </Button>
            <Button asChild>
              <Link href="/patients/new">
                <Plus />
                Register patient
              </Link>
            </Button>
            </>
          ) : null
        }
      />
      {patients === undefined ? (
        <LoadingState label="Loading your patient register…" />
      ) : (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-3">
            {[
              {
                title: "Registered patients",
                value: patients.length,
                Icon: Users,
                color: "bg-secondary text-primary",
              },
              {
                title: "Medical aid patients",
                value: patients.length - cashCount,
                Icon: CreditCard,
                color: "bg-emerald-50 text-emerald-600",
              },
              {
                title: "Cash patients",
                value: cashCount,
                Icon: Wallet,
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
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border p-4 sm:px-5">
              <div
                className="flex gap-1 rounded-lg bg-muted p-1"
                aria-label="Filter by payment type"
              >
                {[
                  ["all", "All patients"],
                  ["aid", "Medical aid"],
                  ["cash", "Cash"],
                ].map(([value, title]) => (
                  <button
                    key={value}
                    onClick={() => {
                      setCover(value);
                      setPage(1);
                    }}
                    aria-pressed={cover === value}
                    className={`rounded-md px-3 py-2 text-xs transition-colors ${cover === value ? "bg-white font-bold text-primary shadow-xs" : "text-muted-foreground hover:text-foreground"}`}
                  >
                    {title}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-[280px]">
                <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Search name, ID, phone, or member…"
                  aria-label="Search patients"
                  className="h-10 border-border bg-primary/4 pl-9 pr-8 text-xs"
                />
                {search ? (
                  <button
                    onClick={() => {
                      setSearch("");
                      setPage(1);
                    }}
                    aria-label="Clear search"
                    className="absolute right-2 top-3 text-muted-foreground"
                  >
                    <X className="size-4" />
                  </button>
                ) : null}
              </div>
            </div>
            {!filtered.length ? (
              <div className="p-6">
                <Empty
                  title={
                    search || cover !== "all"
                      ? "No matching patients"
                      : "Your first patient starts here"
                  }
                  detail={
                    search || cover !== "all"
                      ? "Try a different name, ID, or payment type."
                      : "Register a patient to bring their details, visits, and cover together."
                  }
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left text-xs">
                  <thead className="text-muted-foreground">
                    <tr>
                      <th className="px-5 font-medium">Patient</th>
                      <th className="px-4 font-medium">ID number</th>
                      <th className="px-4 font-medium">Medical cover</th>
                      <th className="px-4 font-medium">Contact</th>
                      <th className="px-4">
                        <span className="sr-only">Open record</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((patient, index) => (
                      <tr
                        key={patient.id}
                        className="border-t border-border/70"
                      >
                        <td className="px-5">
                          <Link
                            href={`/patients/${patient.id}`}
                            className="flex items-center gap-3"
                          >
                            <span
                              className={`flex size-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${index % 3 === 0 ? "bg-ink text-ink-foreground" : index % 3 === 1 ? "bg-highlight text-highlight-foreground" : "bg-[#ece8de] text-[#5d574a]"}`}
                            >
                              {patient.firstName[0]}
                              {patient.lastName[0]}
                            </span>
                            <span>
                              <span className="block font-bold hover:text-primary">
                                {patient.lastName}, {patient.firstName}
                              </span>
                              <span className="mt-1 block text-xs text-muted-foreground">
                                Born {formatDay(patient.dateOfBirth, "short")}
                              </span>
                            </span>
                          </Link>
                        </td>
                        <td className="px-4 text-muted-foreground tabular-nums">
                          {patient.idNumber}
                        </td>
                        <td className="px-4">
                          {patient.cashPatient || !patient.fund ? (
                            <span className="rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">
                              Cash patient
                            </span>
                          ) : (
                            <>
                              <span className="block font-medium">
                                {patient.fund}
                              </span>
                              <span className="mt-1 block text-xs text-muted-foreground">
                                {patient.memberNumber} · Dependant{" "}
                                {patient.dependantCode}
                              </span>
                            </>
                          )}
                        </td>
                        <td className="px-4">
                          <a
                            href={`tel:${patient.phone}`}
                            className="text-muted-foreground hover:text-primary"
                          >
                            {patient.phone || "—"}
                          </a>
                        </td>
                        <td className="px-4">
                          <Link
                            href={`/patients/${patient.id}`}
                            aria-label={`Open ${patient.firstName} ${patient.lastName}`}
                            className="inline-flex rounded-lg p-2 text-muted-foreground hover:bg-secondary hover:text-primary"
                          >
                            <ArrowRight className="size-4" />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4">
              <p className="text-xs text-muted-foreground">
                {filtered.length
                  ? `${(currentPage - 1) * 10 + 1}–${Math.min(currentPage * 10, filtered.length)} of ${filtered.length}`
                  : "0"}{" "}
                patients{search ? " match your search" : ""}
              </p>
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Previous page"
                  disabled={currentPage <= 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  <ChevronLeft />
                </Button>
                <span className="text-xs text-muted-foreground">
                  Page {currentPage} of {pageCount}
                </span>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Next page"
                  disabled={currentPage >= pageCount}
                  onClick={() => setPage(currentPage + 1)}
                >
                  <ChevronRight />
                </Button>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
