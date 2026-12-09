"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import { Empty, LoadingState, PageHeader, StatCard, StatusPill } from "@/components/bits";
import { Card, CardContent } from "@/components/ui/card";
import { workplaceLabel } from "@/convex/lib/reference";
import { CorrectPracticeType } from "@/components/custom/practice-type";
import { formatDay, errorText, greeting, label, localToday, nad } from "@/lib/format";
import { HomeHero } from "@/components/home/hero";
import { Upcoming } from "@/components/home/upcoming";
import { useMe } from "@/lib/session";
import {
  ArrowRight,
  BedDouble,
  CalendarDays,
  Check,
  CircleCheck,
  ChevronRight,
  Clock3,
  FileText,
  Plus,
  Users,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DashboardInsights } from "@/components/dashboard-insights";

/** "Dr Iyaloo Hamutenya" is greeted as "Dr Iyaloo", "Tuli Nghiitwikwa" as "Tuli". */
function callName(name: string) {
  const parts = name.trim().split(/\s+/);
  return /^(dr|prof|mr|mrs|ms|miss|sr|sister)\.?$/i.test(parts[0] ?? "") && parts[1] ? `${parts[0]} ${parts[1]}` : (parts[0] ?? "");
}

export default function HomePage() {
  const { token, me } = useMe();
  const today = localToday();
  const home = useQuery(api.reports.home, token ? { token, today } : "skip");
  const kind = me?.practice?.kind ?? "clinic";
  const pharmacy = kind === "pharmacy";
  const dental = kind === "dental";
  const optometry = kind === "optometry";
  const radiology = kind === "radiology";
  const pathology = kind === "pathology";
  const physio = kind === "physio";
  const specialist = kind === "specialist";
  const hospital = kind === "hospital";
  const canBill =
    me?.user.role === "practice_admin" || me?.user.role === "secretary";
  const shelf = useQuery(
    api.stock.summary,
    token && pharmacy && canBill ? { token, today } : "skip",
  );
  const lab = useQuery(
    api.lab.summary,
    token && dental ? { token, today } : "skip",
  );
  const orders = useQuery(
    api.orders.summary,
    token && optometry ? { token } : "skip",
  );
  const imaging = useQuery(
    api.imaging.summary,
    token && radiology ? { token } : "skip",
  );
  const specimens = useQuery(
    api.specimens.summary,
    token && pathology ? { token } : "skip",
  );
  const courses = useQuery(
    api.courses.summary,
    token && physio ? { token } : "skip",
  );
  const referrals = useQuery(
    api.referrals.summary,
    token && specialist ? { token } : "skip",
  );
  const ward = useQuery(
    api.hospital.summary,
    token && hospital ? { token } : "skip",
  );
  const authMode = useQuery(api.auth.mode, {});
  const demoOn = authMode?.demo === true;
  const loadShelf = useMutation(api.stock.ensureSamples);
  const loadLab = useMutation(api.lab.ensureSamples);
  const loadOrders = useMutation(api.orders.ensureSamples);
  const loadImaging = useMutation(api.imaging.ensureSamples);
  const loadSpecimens = useMutation(api.specimens.ensureSamples);
  const loadCourses = useMutation(api.courses.ensureSamples);
  const loadReferrals = useMutation(api.referrals.ensureSamples);
  const loadWards = useMutation(api.hospital.ensureSamples);
  const practices = useQuery(
    api.practice.listAll,
    token && me?.user.role === "platform_admin" ? { token } : "skip",
  );

  if (me?.user.role === "platform_admin") {
    return (
      <div>
        <PageHeader
          eyebrow="Platform"
          title="Practices"
          description="Onboarding and support. Patient records stay inside each practice."
        />
        <div className="grid gap-3">
          {(practices ?? []).map((practice) => (
            <Card key={practice.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold">{practice.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {workplaceLabel(practice.kind ?? "clinic", practice.discipline)} · {practice.city} ·{" "}
                    {practice.practiceNumber}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <p className="text-sm">{practice.acceptedFunds.join(", ")}</p>
                  {token ? <CorrectPracticeType token={token} practice={practice} /> : null}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (!home || home.kind !== "practice" || !me?.setup) {
    return <LoadingState label="Getting your day ready…" />;
  }

  const steps = [
    [me.setup.practiceNumber, "Practice number saved"],
    [me.setup.hasDoctor, "At least one doctor"],
    [me.setup.hasPrices, "Price list loaded"],
    [me.setup.hasFunds, "Funds selected"],
  ] as const;
  const incomplete = steps.some(([done]) => !done);
  const moneyChange =
    home.lastMonthToDate > 0 ? Math.round(((home.monthIncome - home.lastMonthToDate) / home.lastMonthToDate) * 100) : null;
  const moneyTrend = moneyChange === null ? undefined : { text: `${Math.abs(moneyChange)}%`, up: moneyChange >= 0 };

  return (
    <div>
      <HomeHero
        eyebrow={formatDay(today, "full")}
        title={`${greeting()}, ${callName(me.user.name)}`}
        meter={
          pharmacy
            ? undefined
            : [
                { label: "Completed", value: home.done },
                { label: kind === "dental" ? "In the chair" : "In the practice", value: home.arrivals },
                { label: "Still expected", value: home.expected },
              ]
        }
        summary={
          <>
            {(
            {
              pharmacy:
                "Your counter, stock, and patient accounts at a glance.",
              dental:
                "Your chair list, laboratory work, and practice at a glance.",
              optometry:
                "Your eye tests, optical orders, and practice at a glance.",
              radiology:
                "Your imaging list, reports, and practice at a glance.",
              pathology:
                "Your collections, specimens, and practice at a glance.",
              physio:
                "Your sessions, treatment courses, and practice at a glance.",
              specialist:
                "Your consultations, referrals, and practice at a glance.",
              hospital:
                "Your wards, admissions, and outpatients at a glance.",
            } as Record<string, string>
          )[kind] ?? "Here’s what’s happening at your practice today."}{" "}
            {pharmacy ? null : (
              <>
                <b className="font-medium text-foreground">{home.expected}</b> still expected today
                {canBill ? (
                  <>
                    , <b className="font-medium text-foreground">{home.claimsWaiting}</b> {home.claimsWaiting === 1 ? "claim needs" : "claims need"} you
                  </>
                ) : null}
                .
              </>
            )}
          </>
        }
        actions={
          <>
            {canBill ? (
              <Button asChild>
                <Link href={pharmacy ? "/dispense" : "/patients/new"}>
                  <Plus />
                  {pharmacy ? "Dispense" : "Add patient"}
                </Link>
              </Button>
            ) : null}
            {kind !== "pharmacy" ? (
              <Button asChild variant="outline">
                <Link href="/today">
                  <CalendarDays />
                  Today’s list
                </Link>
              </Button>
            ) : null}
            {canBill ? (
              <Button asChild variant="outline">
                <Link href={pharmacy ? "/invoices" : "/quotes/new"}>
                  <FileText />
                  {pharmacy ? "Invoices" : "New quote"}
                </Link>
              </Button>
            ) : null}
          </>
        }
      />
      {incomplete && me.user.role === "practice_admin" ? (
        <Card className="mb-6 border-primary/20">
          <CardContent>
            <div className="flex items-center justify-between gap-3">
              <p className="font-bold">Let’s get your practice ready</p>
              <span className="text-xs text-primary">
                {steps.filter(([done]) => done).length} of 4 complete
              </span>
            </div>
            <ul className="mt-4 grid gap-2 text-xs sm:grid-cols-2 xl:grid-cols-4">
              {steps.map(([done, text]) => (
                <li
                  key={text}
                  className={done ? "text-emerald-700" : "text-muted-foreground"}
                >
                  <span className="inline-flex items-center gap-2">
                    <span
                      className={`flex size-5 items-center justify-center rounded-full ${done ? "bg-emerald-50" : "bg-muted"}`}
                    >
                      {done ? (
                        <Check className="size-3" />
                      ) : (
                        <span className="size-1 rounded-full bg-current" />
                      )}
                    </span>
                    {text}
                  </span>
                </li>
              ))}
            </ul>
            <Link
              href="/settings"
              className="mt-3 inline-block text-sm font-bold text-primary"
            >
              Open practice settings
            </Link>
          </CardContent>
        </Card>
      ) : null}
      <div className="stagger grid grid-cols-2 gap-3 xl:grid-cols-4">
        {(() => {
          const here = (name: string) => [
            [name, String(home.arrivals), "/today"],
            ["Still expected", String(home.expected), "/today"],
          ];
          const cards =
            kind === "pharmacy"
              ? [
                  ["Expiring soon", String(shelf?.expiring ?? 0), "/shelf"],
                  ["Low on the shelf", String(shelf?.low ?? 0), "/shelf"],
                  [
                    "Invoices overdue",
                    String(home.overdueInvoices),
                    "/invoices",
                  ],
                  ["Patients owe", nad(home.openAmount), "/invoices"],
                ]
              : kind === "dental"
                ? [
                    ...here("In the chair"),
                    ["At the lab", String(lab?.atLab ?? 0), "/lab"],
                    ["Ready to fit", String(lab?.ready ?? 0), "/lab"],
                  ]
                : kind === "optometry"
                  ? [
                      ...here("In the room"),
                      ["On order", String(orders?.ordered ?? 0), "/orders"],
                      [
                        "Ready to collect",
                        String(orders?.ready ?? 0),
                        "/orders",
                      ],
                    ]
                  : kind === "radiology"
                    ? [
                        ...here("In the room"),
                        [
                          "To image",
                          String(imaging?.toImage ?? 0),
                          "/worklist",
                        ],
                        [
                          "To report",
                          String(imaging?.toReport ?? 0),
                          "/worklist",
                        ],
                      ]
                    : kind === "pathology"
                      ? [
                          ...here("In the room"),
                          [
                            "Received",
                            String(specimens?.received ?? 0),
                            "/bench",
                          ],
                          [
                            "In process",
                            String(specimens?.inProcess ?? 0),
                            "/bench",
                          ],
                        ]
                      : kind === "physio"
                        ? [
                            ...here("In the room"),
                            [
                              "On a course",
                              String(courses?.active ?? 0),
                              "/courses",
                            ],
                            [
                              "Sessions left",
                              String(courses?.remaining ?? 0),
                              "/courses",
                            ],
                          ]
                        : kind === "hospital"
                          ? [
                              ["Admitted", String(ward?.occupied ?? 0), "/beds"],
                              ["Free beds", String(ward?.free ?? 0), "/beds"],
                              ["Beds to clean", String(ward?.cleaning ?? 0), "/beds"],
                              ...here("Outpatients in"),
                            ].slice(0, 4)
                        : kind === "specialist"
                          ? [
                              ...here("In the room"),
                              [
                                "Waiting",
                                String(referrals?.waiting ?? 0),
                                "/referrals",
                              ],
                              [
                                "Letter to send",
                                String(referrals?.toLetter ?? 0),
                                "/referrals",
                              ],
                            ]
                          : [
                              [
                                "Patients today",
                                String(
                                  home.arrivals + home.expected + home.done,
                                ),
                                "/today",
                              ],
                              [
                                "Patients in the practice",
                                String(home.arrivals),
                                "/today",
                              ],
                              canBill
                                ? [
                                    "Claims to action",
                                    String(home.claimsWaiting),
                                    "/claims",
                                  ]
                                : [
                                    "Still expected",
                                    String(home.expected),
                                    "/today",
                                  ],
                              canBill
                                ? [
                                    "Collected this month",
                                    nad(home.monthIncome),
                                    "/payments",
                                  ]
                                : [
                                    "Visits completed",
                                    String(home.done),
                                    "/today",
                                  ],
                            ];
          const open = new Set([
            "/today",
            "/lab",
            "/orders",
            "/worklist",
            "/bench",
            "/courses",
            "/referrals",
            "/beds",
          ]);
          // Each figure gets the icon that means it, not one picked by position.
          const iconFor = (title: string) =>
            /bed|admitted/i.test(title)
              ? BedDouble
              : /claim/i.test(title)
              ? FileText
              : /collected|owe|overdue|invoice/i.test(title)
                ? Wallet
                : /completed|done|fit|collect/i.test(title)
                  ? CircleCheck
                  : /expected|waiting|letter|order|lab|expir|low|process|report/i.test(title)
                    ? Clock3
                    : Users;
          const hints: Record<string, string> = {
            "Patients today": "Expected, here, and completed",
            "Patients in the practice": "Arrived or in consultation",
            "Claims to action": "To prepare, send, or follow up",
            "Collected this month": "Recorded patient & fund payments",
            "Visits completed": "Finished for today",
            "Still expected": "Not checked in yet",
            "In the room": "Arrived or in consultation",
            "In the chair": "Arrived or in consultation",
            "Patients owe": "Open patient invoice balances",
            "Invoices overdue": "Past their payment due date",
            "Expiring soon": "Batches expiring within 90 days",
            "Low on the shelf": "Batches running low",
            "At the lab": "Work with the laboratory",
            "Ready to fit": "Returned from the laboratory",
            "On order": "Waiting on the supplier",
            "Ready to collect": "Ready for your patient",
            "To image": "Booked studies to complete",
            "To report": "Imaging awaiting a report",
            Received: "Specimens ready to process",
            "In process": "Specimens being processed",
            "On a course": "Active treatment courses",
            "Sessions left": "Across active courses",
            Waiting: "Referrals waiting to be seen",
            Admitted: "Patients in a bed now",
            "Free beds": "Ready for an admission",
            "Beds to clean": "After a discharge or a move",
            "Outpatients in": "Arrived or in consultation",
            "Letter to send": "Follow up after consultation",
          };
          return cards.map(([title, value, href]) => {
            const Icon = iconFor(title);
            return (
              <Link
                key={title}
                href={canBill || open.has(href) ? href : "/home"}
                className="group"
              >
                <StatCard
                  title={title}
                  value={value}
                  Icon={Icon}
                  trend={title === "Collected this month" ? moneyTrend : undefined}
                  hint={hints[title] ?? "Your practice at a glance"}
                />
              </Link>
            );
          });
        })()}
      </div>
      {(() => {
        const pill = "rounded px-1.5 py-0.5 text-xs ";
        const cobalt = `${pill}bg-primary/8 text-primary`;
        const amber = `${pill}bg-amber-100 text-amber-900`;
        const run = (
          load: (args: { token: string; today: string }) => Promise<unknown>,
          success: string,
        ) => {
          if (!token) return;
          void load({ token, today })
            .then(() => toast.success(success))
            .catch((error) => toast.error(errorText(error)));
        };
        const board = hospital
          ? {
              title: "Admissions",
              href: "/beds",
              open: "Open the wards",
              loading: ward === undefined,
              empty: Boolean(ward?.empty),
              quiet: "No patients are admitted.",
              emptyTitle: "No wards are set up",
              emptyDetail:
                "Add your wards and beds on the Beds page, or load the sample hospital: three wards with a patient admitted and a week of shifts.",
              loadLabel: "Load the sample hospital",
              onLoad: () => run(loadWards, "Sample hospital loaded"),
              rows: (ward?.admissions ?? []).map((row) => ({
                id: row.id,
                title: row.patientName,
                meta: `${row.wardName} · ${row.bedLabel} · ${row.reason}`,
                badge: `Since ${formatDay(row.admittedDate, "short")}`,
                className: cobalt,
              })),
            }
          : dental
          ? {
              title: "Laboratory",
              href: "/lab",
              open: "Open the laboratory",
              loading: lab === undefined,
              empty: Boolean(lab?.empty),
              quiet: "No work is still at the laboratory.",
              emptyTitle: "Nothing is at the laboratory",
              emptyDetail:
                "Load the pilot sample. One crown is still out, and one denture is back and ready to fit. The dental codes are samples, not Namaf’s structure.",
              loadLabel: "Load the sample laboratory",
              onLoad: () => run(loadLab, "Sample laboratory loaded"),
              rows: (lab?.attention ?? []).map((job) => ({
                id: job.id,
                title: job.work,
                meta: `${job.patientName} · ${job.laboratory} · due ${formatDay(job.dueDate)}`,
                badge:
                  job.flag === "overdue"
                    ? "Overdue"
                    : job.flag === "ready"
                      ? "Ready to fit"
                      : "At the lab",
                className:
                  job.flag === "overdue"
                    ? `${pill}bg-red-50 text-red-800`
                    : job.flag === "ready"
                      ? cobalt
                      : amber,
              })),
            }
          : optometry
            ? {
                title: "Orders",
                href: "/orders",
                open: "Open orders",
                loading: orders === undefined,
                empty: Boolean(orders?.empty),
                quiet: "Nothing is waiting to be collected.",
                emptyTitle: "No spectacles are on order",
                emptyDetail:
                  "Load the pilot sample. One pair is still at the supplier, and one is ready to collect. The optical codes are samples, not Namaf’s structure.",
                loadLabel: "Load the sample orders",
                onLoad: () => run(loadOrders, "Sample orders loaded"),
                rows: (orders?.attention ?? []).map((order) => ({
                  id: order.id,
                  title: order.description,
                  meta: `${order.patientName} · ${order.supplier} · ordered ${formatDay(order.orderedDate)}`,
                  badge:
                    order.status === "ready_to_collect"
                      ? "Ready to collect"
                      : "On order",
                  className:
                    order.status === "ready_to_collect" ? cobalt : amber,
                })),
              }
            : radiology
              ? {
                  title: "Worklist",
                  href: "/worklist",
                  open: "Open the worklist",
                  loading: imaging === undefined,
                  empty: Boolean(imaging?.empty),
                  quiet: "No studies are waiting to be imaged or reported.",
                  emptyTitle: "The worklist is empty",
                  emptyDetail:
                    "Load the pilot sample. One chest X-ray is still to be done, and one ultrasound is waiting for a report. The codes are samples, not Namaf’s structure.",
                  loadLabel: "Load the sample worklist",
                  onLoad: () => run(loadImaging, "Sample worklist loaded"),
                  rows: (imaging?.attention ?? []).map((study) => ({
                    id: study.id,
                    title: study.study,
                    meta: `${study.patientName} · ${label(study.modality)} · requested ${formatDay(study.requestedDate)}`,
                    badge: label(study.status),
                    className: study.status === "imaged" ? amber : cobalt,
                  })),
                }
              : pathology
                ? {
                    title: "Bench",
                    href: "/bench",
                    open: "Open the bench",
                    loading: specimens === undefined,
                    empty: Boolean(specimens?.empty),
                    quiet: "No specimens are still on the bench.",
                    emptyTitle: "The bench is clear",
                    emptyDetail:
                      "Load the pilot sample. One full blood count has just arrived, and one malaria smear is in process. The codes are samples, not Namaf’s structure.",
                    loadLabel: "Load the sample bench",
                    onLoad: () => run(loadSpecimens, "Sample bench loaded"),
                    rows: (specimens?.attention ?? []).map((row) => ({
                      id: row.id,
                      title: row.test,
                      meta: `${row.patientName} · ${label(row.sample)} · received ${formatDay(row.receivedDate)}`,
                      badge: label(row.status),
                      className: row.status === "in_process" ? amber : cobalt,
                    })),
                  }
                : physio
                  ? {
                      title: "Courses",
                      href: "/courses",
                      open: "Open courses",
                      loading: courses === undefined,
                      empty: Boolean(courses?.empty),
                      quiet: "No treatment courses are still open.",
                      emptyTitle: "No courses are open",
                      emptyDetail:
                        "Load the pilot sample. Two treatment courses are open, with sessions still to do. The codes are samples, not Namaf’s structure.",
                      loadLabel: "Load the sample courses",
                      onLoad: () => run(loadCourses, "Sample courses loaded"),
                      rows: (courses?.attention ?? []).map((row) => ({
                        id: row.id,
                        title: row.condition,
                        meta: `${row.patientName} · ${row.sessionsDone} of ${row.sessionsPlanned} sessions`,
                        badge: "Active",
                        className: cobalt,
                      })),
                    }
                  : specialist
                    ? {
                        title: "Referrals",
                        href: "/referrals",
                        open: "Open referrals",
                        loading: referrals === undefined,
                        empty: Boolean(referrals?.empty),
                        quiet: "No referrals are waiting.",
                        emptyTitle: "No referrals are waiting",
                        emptyDetail:
                          "Load the pilot sample. One referral is still waiting, and one patient has been seen and still needs a letter. The codes are samples, not Namaf’s structure.",
                        loadLabel: "Load the sample referrals",
                        onLoad: () =>
                          run(loadReferrals, "Sample referrals loaded"),
                        rows: (referrals?.attention ?? []).map((row) => ({
                          id: row.id,
                          title: row.reason,
                          meta: `${row.patientName} · ${row.fromPractice} · received ${formatDay(row.receivedDate)}`,
                          badge: label(row.status),
                          className: row.status === "seen" ? cobalt : amber,
                        })),
                      }
                    : null;
        if (!board) return null;
        return (
          <section className="mt-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold">{board.title}</h2>
              <Link
                href={board.href}
                className="text-sm font-bold text-primary"
              >
                {board.open}
              </Link>
            </div>
            {board.loading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : board.empty ? (
              <Card>
                <CardContent>
                  <p className="font-bold">{board.emptyTitle}</p>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {board.emptyDetail}
                  </p>
                  {demoOn ? (
                  <button
                    className="mt-3 text-sm font-bold text-primary"
                    onClick={board.onLoad}
                  >
                    {board.loadLabel}
                  </button>
                  ) : null}
                </CardContent>
              </Card>
            ) : board.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">{board.quiet}</p>
            ) : (
              <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-white">
                {board.rows.map((row) => (
                  <Link
                    key={row.id}
                    href={board.href}
                    className="flex items-center justify-between gap-4 px-4 py-3 transition-colors hover:bg-primary/4"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">
                        {row.title}
                      </span>
                      <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
                        {row.meta}
                      </span>
                    </span>
                    <span className={`shrink-0 ${row.className}`}>{row.badge}</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        );
      })()}
      {pharmacy ? (
        <section className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold">Shelf</h2>
            <Link href="/dispense" className="text-sm font-bold text-primary">
              Dispense
            </Link>
          </div>
          {shelf === undefined ? (
            <p className="text-sm text-muted-foreground">Loading the shelf…</p>
          ) : shelf.empty ? (
            <Card>
              <CardContent>
                <p className="font-bold">The shelf is empty</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Load the pilot sample medicines. They are not a licensed
                  medicine file. One batch is already expired so it cannot be
                  dispensed, and one expires within 90 days.
                </p>
                {demoOn ? (
<button
                  className="mt-3 text-sm font-bold text-primary"
                  onClick={() => {
                    if (!token) return;
                    void loadShelf({ token, today })
                      .then(() => toast.success("Sample shelf loaded"))
                      .catch((error) => toast.error(errorText(error)));
                  }}
                >
                  Load the sample shelf
                </button>
                ) : null}
              </CardContent>
            </Card>
          ) : (
            <div className="grid">
              {(shelf?.attention ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No batches are low, expiring, or expired.
                </p>
              ) : (
                shelf?.attention.map((batch) => (
                  <Link
                    key={batch.id}
                    href="/shelf"
                    className="flex items-center justify-between row-item bg-white px-4 py-3"
                  >
                    <span>
                      <span className="font-bold">{batch.description}</span>
                      <span className="mt-0.5 block text-sm text-muted-foreground">
                        Batch {batch.batchNumber} · {batch.quantity} left ·
                        expires {formatDay(batch.expiry)}
                      </span>
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-bold ${batch.flag === "expired" ? "bg-red-50 text-red-800" : batch.flag === "expiring" ? "bg-amber-100 text-amber-900" : "bg-primary/8 text-primary"}`}
                    >
                      {batch.flag === "expired"
                        ? "Expired"
                        : batch.flag === "expiring"
                          ? "Expiring"
                          : "Low"}
                    </span>
                  </Link>
                ))
              )}
            </div>
          )}
        </section>
      ) : kind === "clinic" ? (
        <div className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <section className="min-w-0 overflow-hidden rounded-xl border border-border bg-white">
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-5">
              <div>
                <h2 className="text-xl font-light">Today at the practice</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Your next patients, all in view.
                </p>
              </div>
              <Link
                href="/today"
                className="flex items-center gap-1 text-xs font-medium text-primary"
              >
                View all
                <ChevronRight className="size-3" />
              </Link>
            </div>
            {home.today.length === 0 ? (
              <div className="p-5">
                <Empty
                  title="A fresh start to the day"
                  detail="Check in your first patient from today’s list."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-left text-xs">
                  <thead>
                    <tr>
                      <th className="px-5 font-medium text-muted-foreground">
                        Patient
                      </th>
                      <th className="px-4 font-medium text-muted-foreground">
                        Status
                      </th>
                      <th className="px-4">
                        <span className="sr-only">Open record</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {home.today.map((person, index) => (
                      <tr key={person.id} className="border-t border-border/70">
                        <td className="px-5">
                          <Link
                            href={`/patients/${person.patientId}`}
                            className="flex items-center gap-3 font-medium"
                          >
                            <span
                              className={`flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${index % 2 === 0 ? "bg-ink text-ink-foreground" : "bg-highlight text-highlight-foreground"}`}
                            >
                              {person.patientName
                                .split(" ")
                                .map((name) => name[0])
                                .slice(0, 2)
                                .join("")}
                            </span>
                            {person.patientName}
                          </Link>
                        </td>
                        <td className="px-4">
                          <StatusPill status={person.status} />
                        </td>
                        <td className="px-4 text-right">
                          <Link
                            href={`/patients/${person.patientId}`}
                            className="inline-flex rounded-lg p-2 text-muted-foreground hover:bg-secondary hover:text-primary"
                            aria-label={`Open ${person.patientName}`}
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
            <div className="flex items-center gap-2 border-t border-border bg-primary/4 px-5 py-3 text-xs text-muted-foreground">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              {home.done} {home.done === 1 ? "visit" : "visits"} completed today
            </div>
          </section>
          <Upcoming today={today} bookedDays={home.bookedDays} appointments={home.upcoming} />
        </div>
      ) : null}
      {canBill ? (
        <DashboardInsights
          today={today}
          openAmount={home.openAmount}
          overdueAmount={home.overdueAmount}
          overdueCount={home.overdueInvoices}
          incomeByMonth={home.incomeByMonth}
          lastMonthToDate={home.lastMonthToDate}
        />
      ) : null}
    </div>
  );
}
