"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import {
  Activity,
  Banknote,
  BookOpen,
  Boxes,
  Calculator,
  ReceiptText,
  CalendarClock,
  CalendarDays,
  HandCoins,
  ChartColumn,
  ClipboardPlus,
  FileSignature,
  FileText,
  FlaskConical,
  Glasses,
  LayoutDashboard,
  LogOut,
  Package,
  Pill,
  Receipt,
  Scan,
  ScrollText,
  Settings,
  ShieldCheck,
  TestTube,
  Users,
  Wallet,
  ArrowRight,
  BedDouble,
  CalendarRange,
  ChevronLeft,
  Menu,
  Plus,
  Search,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import { ROLE_LABEL } from "@/lib/format";
import { InactiveSession, useMe } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LoadingState } from "@/components/bits";
import { applyBrand, BrandTheme } from "@/components/brand-theme";
import { SETTINGS_SECTIONS } from "@/components/settings/sections";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Workplace =
  | "clinic"
  | "pharmacy"
  | "dental"
  | "optometry"
  | "radiology"
  | "pathology"
  | "physio"
  | "specialist"
  | "hospital"
  | "other";

type NavItem = {
  href: string;
  label: string;
  icon: typeof Users;
  roles: string[];
  when?: (kind: Workplace) => boolean;
  /** Pages reached from a card hub instead of the sidebar. The first hub the user can open wins. */
  hubs?: string[];
  /** Only individual pages exist under this path, so it is not offered in search. */
  noIndex?: boolean;
};

const NAV: NavItem[] = [
  {
    href: "/home",
    label: "Overview",
    icon: LayoutDashboard,
    roles: ["practice_admin", "secretary", "doctor", "platform_admin"],
  },
  {
    href: "/diary",
    label: "Diary",
    icon: CalendarClock,
    roles: ["practice_admin", "secretary", "doctor"],
    when: (kind: Workplace) => kind !== "pharmacy",
  },
  {
    href: "/today",
    label: "Today",
    icon: CalendarDays,
    roles: ["practice_admin", "secretary", "doctor"],
    when: (kind: Workplace) => kind !== "pharmacy",
  },
  {
    href: "/patients",
    label: "Patients",
    icon: Users,
    roles: ["practice_admin", "secretary", "doctor"],
  },
  {
    href: "/dispense",
    label: "Dispense",
    icon: Pill,
    roles: ["practice_admin", "secretary"],
    when: (kind: Workplace) => kind === "pharmacy",
  },
  {
    href: "/shelf",
    label: "Shelf",
    icon: Package,
    roles: ["practice_admin", "secretary"],
    when: (kind: Workplace) => kind === "pharmacy",
  },
  {
    href: "/lab",
    label: "Lab",
    icon: FlaskConical,
    roles: ["practice_admin", "secretary", "doctor"],
    when: (kind: Workplace) => kind === "dental",
  },
  {
    href: "/orders",
    label: "Orders",
    icon: Glasses,
    roles: ["practice_admin", "secretary", "doctor"],
    when: (kind: Workplace) => kind === "optometry",
  },
  {
    href: "/worklist",
    label: "Worklist",
    icon: Scan,
    roles: ["practice_admin", "secretary", "doctor"],
    when: (kind: Workplace) => kind === "radiology",
  },
  {
    href: "/bench",
    label: "Bench",
    icon: TestTube,
    roles: ["practice_admin", "secretary", "doctor"],
    when: (kind: Workplace) => kind === "pathology",
  },
  {
    href: "/courses",
    label: "Courses",
    icon: Activity,
    roles: ["practice_admin", "secretary", "doctor"],
    when: (kind: Workplace) => kind === "physio",
  },
  {
    href: "/referrals",
    label: "Referrals",
    icon: ClipboardPlus,
    roles: ["practice_admin", "secretary", "doctor"],
    when: (kind: Workplace) => kind === "specialist",
  },
  {
    href: "/beds",
    label: "Beds",
    icon: BedDouble,
    roles: ["practice_admin", "secretary", "doctor"],
    when: (kind: Workplace) => kind === "hospital",
  },
  {
    href: "/shifts",
    label: "Shifts",
    icon: CalendarRange,
    roles: ["practice_admin", "secretary", "doctor"],
    when: (kind: Workplace) => kind === "hospital",
  },
  {
    href: "/money",
    label: "Money",
    icon: Banknote,
    roles: ["practice_admin", "secretary"],
  },
  {
    href: "/invoices",
    label: "Invoices",
    icon: Receipt,
    roles: ["practice_admin", "secretary"],
    hubs: ["/money"],
  },
  {
    href: "/quotes",
    label: "Quotes",
    icon: FileSignature,
    roles: ["practice_admin", "secretary"],
    hubs: ["/money"],
  },
  {
    href: "/debtors",
    label: "Debtors",
    icon: HandCoins,
    roles: ["practice_admin", "secretary"],
    hubs: ["/money"],
  },
  {
    href: "/payments",
    label: "Payments",
    icon: Wallet,
    roles: ["practice_admin", "secretary"],
    hubs: ["/money"],
  },
  {
    href: "/cashbook",
    label: "Cash book",
    icon: BookOpen,
    roles: ["practice_admin", "secretary"],
    hubs: ["/money"],
  },
  {
    href: "/expenses",
    label: "Expenses",
    icon: ReceiptText,
    roles: ["practice_admin", "secretary"],
    hubs: ["/money"],
  },
  {
    href: "/accounts",
    label: "Accounts and tax",
    icon: Calculator,
    roles: ["practice_admin", "secretary"],
    hubs: ["/money"],
  },
  {
    href: "/stock",
    label: "Stock",
    icon: Boxes,
    roles: ["practice_admin", "secretary", "doctor"],
  },
  {
    href: "/receipts",
    label: "Receipts",
    icon: Receipt,
    roles: ["practice_admin", "secretary"],
    noIndex: true,
    hubs: ["/money"],
  },
  {
    href: "/claims",
    label: "Claims",
    icon: FileText,
    roles: ["practice_admin", "secretary", "doctor"],
    hubs: ["/money"],
  },
  {
    href: "/reports",
    label: "Reports",
    icon: ChartColumn,
    roles: ["practice_admin", "secretary"],
    hubs: ["/money"],
  },
  {
    href: "/rules",
    label: "Claim rules",
    icon: ShieldCheck,
    roles: ["practice_admin", "secretary", "doctor", "platform_admin"],
    hubs: ["/settings", "/money"],
  },
  {
    href: "/audit",
    label: "Audit log",
    icon: ScrollText,
    roles: ["practice_admin"],
    hubs: ["/settings"],
  },
  {
    href: "/settings",
    label: "Practice",
    icon: Settings,
    roles: ["practice_admin"],
  },
];

const PAGE_KIND: Record<string, Workplace> = {
  "/shelf": "pharmacy",
  "/dispense": "pharmacy",
  "/lab": "dental",
  "/orders": "optometry",
  "/worklist": "radiology",
  "/bench": "pathology",
  "/courses": "physio",
  "/referrals": "specialist",
  "/beds": "hospital",
  "/shifts": "hospital",
};

function workplaceBlocked(pathname: string, kind: Workplace) {
  const match = Object.entries(PAGE_KIND).find(([href]) =>
    pathname.startsWith(href),
  );
  if (match && match[1] !== kind) return true;
  if (
    (pathname.startsWith("/today") || pathname.startsWith("/diary")) &&
    kind === "pharmacy"
  )
    return true;
  return false;
}

function allowed(role: string, pathname: string, kind: Workplace) {
  if (workplaceBlocked(pathname, kind)) return false;
  if (pathname.startsWith("/visits")) return role !== "platform_admin";
  const item = NAV.find(
    (entry) => pathname === entry.href || pathname.startsWith(`${entry.href}/`),
  );
  if (!item) return true;
  return item.roles.includes(role);
}

export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const { token, ready, clear, me } = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const signOut = useMutation(api.auth.signOut);
  const connection = useConvexConnectionState();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const patients = useQuery(
    api.patients.list,
    searchOpen &&
      token &&
      me &&
      me.user.role !== "platform_admin" &&
      search.trim().length >= 2
      ? { token, search: search.trim() }
      : "skip",
  );

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (!token || me === null) {
      if (token && me === null) clear();
      router.replace("/");
    }
  }, [ready, token, me, clear, router]);

  if (!ready || !token || me === undefined || me === null) {
    return (
      <>
        <div className="mx-auto w-full max-w-5xl px-6 py-20">
          <LoadingState label="Opening your practice…" />
        </div>
        <div hidden inert>
          <InactiveSession>{children}</InactiveSession>
        </div>
      </>
    );
  }

  const role = me.user.role;
  const kind = (me.practice?.kind ?? "clinic") as Workplace;
  const items = NAV.filter(
    (item) => item.roles.includes(role) && (!item.when || item.when(kind)),
  ).map((item) => ({
    ...item,
    label:
      item.href === "/today" && kind !== "clinic" && kind !== "pharmacy" && kind !== "hospital"
        ? "The book"
        : item.label,
  }));
  const practiceName = me.practice?.name ?? "Meerkat platform";
  const logoUrl = me.practice?.logoUrl ?? null;
  const lightSidebar = me.practice?.brand.sidebarStyle === "light";
  const brandMark = logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- the practice's own uploaded logo
    <img
      src={logoUrl}
      alt={practiceName}
      title={practiceName}
      className="max-h-9 w-auto max-w-[184px] object-contain"
    />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- vector brand logo, sharp at any size
    <img
      src={lightSidebar ? "/brand/meerkat-health-primary.svg" : "/brand/meerkat-health-reverse.svg"}
      alt="Meerkat Health"
      width={990}
      height={220}
      className="h-8 w-auto"
    />
  );
  const canBill = role === "practice_admin" || role === "secretary";
  const canOpen = (href: string) => items.some((item) => item.href === href);
  const hubFor = (item: NavItem) => item.hubs?.find(canOpen);
  const sidebar = items.filter((item) => !hubFor(item));
  const ADMIN_AREA = [
    "/money",
    "/claims",
    "/stock",
    "/reports",
    "/rules",
    "/audit",
    "/settings",
  ];
  const groups = [
    sidebar.filter((item) => !ADMIN_AREA.includes(item.href)),
    ADMIN_AREA.map((href) => sidebar.find((item) => item.href === href)).filter(
      (item): item is NavItem => Boolean(item),
    ),
  ].filter((group) => group.length);
  const matches = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);
  const current = items.find((item) => matches(item.href));
  const settingsPage = SETTINGS_SECTIONS.find(
    (section) => pathname === `/settings/${section.id}`,
  );
  const currentHubHref = settingsPage
    ? "/settings"
    : current
      ? hubFor(current)
      : undefined;
  const currentHub = items.find((item) => item.href === currentHubHref);
  const initials = me.user.name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("");

  function leave() {
    if (!token) return;
    void signOut({ token })
      .catch(() => undefined)
      .finally(() => {
        clear();
        applyBrand(null);
        router.replace("/");
      });
  }

  const navigation = (
    <nav aria-label="Main navigation" className="space-y-4 px-3 py-4">
      {groups.map((group, index) => (
        <div
          key={index}
          className={`space-y-1 ${index ? "border-t border-sidebar-border pt-4" : ""}`}
        >
          {group.map((item) => {
            const Icon = item.icon;
            const active =
              matches(item.href) || currentHubHref === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className="nav-item"
                onClick={() => setMobileOpen(false)}
              >
                <Icon className="size-[18px] shrink-0" strokeWidth={1.8} />
                {item.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const settingsItem = sidebar.find((item) => item.href === "/settings");
  const pills = groups.flat().filter((item) => item.href !== "/settings");
  const headerMark = logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- the practice's own uploaded logo
    <img
      src={logoUrl}
      alt={practiceName}
      title={practiceName}
      className="max-h-8 w-auto max-w-[160px] object-contain"
    />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element -- vector brand logo, sharp at any size
    <img
      src="/brand/meerkat-health-primary.svg"
      alt="Meerkat Health"
      width={990}
      height={220}
      className="h-7 w-auto"
    />
  );
  const roundButton =
    "glass-pill flex size-11 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-white";

  return (
    <div className="app-backdrop min-h-svh">
      <a
        href="#main-content"
        className="sr-only z-[100] rounded-full bg-white p-3 text-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <BrandTheme brand={me.practice?.brand} />
      <div className="flex min-h-svh min-w-0 flex-col">
        <header className="no-print sticky top-0 z-30 px-4 pt-4 sm:px-8">
          <div className="mx-auto flex max-w-[1360px] items-center gap-2 sm:gap-3">
            <button
              className={`${roundButton} lg:hidden`}
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="size-5" />
            </button>
            <Link
              href="/home"
              className="glass-pill flex h-12 min-w-0 shrink-0 items-center gap-3 rounded-full border-foreground/25! px-5"
              aria-label={`${practiceName} overview`}
            >
              {headerMark}
            </Link>
            {me.user.demoHint ? (
              <span className="hidden shrink-0 rounded-full bg-highlight px-3 py-1 text-xs text-highlight-foreground sm:inline-flex">
                Demo data
              </span>
            ) : null}
            {connection.isWebSocketConnected ? null : (
              <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs text-amber-900 sm:inline-flex">
                <span className="size-1.5 animate-pulse rounded-full bg-amber-500" />
                Reconnecting
              </span>
            )}
            <div className="min-w-0 flex-1" />
            <nav
              aria-label="Main navigation"
              className="glass-pill nav-scroll hidden min-w-0 items-center gap-0.5 overflow-x-auto rounded-full p-1 lg:flex"
            >
              {pills.map((item) => {
                const active =
                  matches(item.href) || currentHubHref === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className="nav-pill"
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            {settingsItem ? (
              <Link
                href={settingsItem.href}
                aria-current={
                  matches("/settings") || currentHubHref === "/settings"
                    ? "page"
                    : undefined
                }
                className="nav-pill glass-pill hidden h-12! gap-2 lg:inline-flex"
              >
                <Settings className="size-4" strokeWidth={1.8} />
                {settingsItem.label}
              </Link>
            ) : null}
            <button
              onClick={() => setSearchOpen(true)}
              className={`${roundButton} xl:w-auto xl:gap-2 xl:px-4`}
              aria-label="Search patients and pages"
              title="Search (Ctrl K)"
            >
              <Search className="size-4" />
              <span className="hidden text-[13px] text-muted-foreground xl:inline">
                Search
              </span>
              <kbd className="hidden rounded-full bg-white px-1.5 text-[10.5px] text-muted-foreground xl:inline">
                Ctrl K
              </kbd>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className={`${roundButton} relative`}
                  aria-label={`${me.user.name}, account menu`}
                  title={`${me.user.name} · ${connection.isWebSocketConnected ? "Connected" : "Reconnecting"}`}
                >
                  <span className="text-xs font-medium">{initials}</span>
                  <span
                    className={`absolute top-1 right-1 size-2.5 rounded-full ring-2 ring-white ${connection.isWebSocketConnected ? "bg-emerald-500" : "animate-pulse bg-amber-500"}`}
                    aria-hidden="true"
                  />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60 rounded-2xl p-1.5">
                <DropdownMenuLabel className="px-2.5 py-2 font-normal">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {me.user.name}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {ROLE_LABEL[role]}
                  </span>
                  <span className="mt-1 block truncate text-xs text-muted-foreground">
                    {practiceName}
                    {me.practice?.city ? ` · ${me.practice.city}` : ""}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={leave} className="rounded-xl">
                  <LogOut className="size-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <span role="status" className="sr-only">
          {connection.isWebSocketConnected ? "Connected" : "Reconnecting"}
        </span>
        <main
          id="main-content"
          tabIndex={-1}
          className="workspace-content mx-auto w-full max-w-[1360px] flex-1 px-4 pt-8 pb-10 outline-none sm:px-8"
        >
          {currentHub && allowed(role, pathname, kind) ? (
            <Link
              href={currentHub.href}
              className="no-print mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"
            >
              <ChevronLeft className="size-3.5" />
              {currentHub.label}
            </Link>
          ) : null}
          {allowed(role, pathname, kind) ? (
            children
          ) : (
            <>
              <div className="rounded-xl border border-border bg-white p-10 text-center">
                <ShieldCheck className="mx-auto mb-4 size-8 text-primary" />
                <h1 className="text-2xl font-light">Page unavailable</h1>
                <p className="mt-2 text-sm text-muted-foreground">
                  {workplaceBlocked(pathname, kind)
                    ? "This page belongs to a different workplace."
                    : "Your role cannot open this page."}
                </p>
                <Button asChild className="mt-5">
                  <Link href="/home">Back to overview</Link>
                </Button>
              </div>
              <div hidden inert>
                <InactiveSession>{children}</InactiveSession>
              </div>
            </>
          )}
        </main>
      </div>
      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent className="inset-y-0 left-0 top-0 flex h-svh max-h-svh w-[290px] max-w-[85vw] translate-x-0 translate-y-0 flex-col overflow-y-auto rounded-none rounded-r-[1.75rem] border-0 bg-sidebar p-0 text-sidebar-foreground sm:max-w-[290px]">
          <DialogHeader
            className={`border-b px-7 py-5 ${logoUrl ? "border-border bg-white text-foreground" : "border-sidebar-border"}`}
          >
            <DialogTitle>{brandMark}</DialogTitle>
            <DialogDescription
              className={logoUrl ? "sr-only" : "text-xs text-sidebar-muted"}
            >
              {practiceName}
            </DialogDescription>
          </DialogHeader>
          {navigation}
          <button
            onClick={leave}
            className="mx-7 mb-7 mt-auto flex items-center gap-2 text-xs text-sidebar-muted"
          >
            <LogOut className="size-4" />
            Sign out
          </button>
        </DialogContent>
      </Dialog>
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl">
          <DialogHeader className="px-6 pt-6">
            <DialogTitle>Find your way</DialogTitle>
            <DialogDescription>
              Search workspace pages or enter a patient’s name, ID, or phone.
            </DialogDescription>
          </DialogHeader>
          <div className="relative m-5">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input
              autoFocus
              aria-label="Search workspace"
              placeholder="Search patients and pages…"
              className="pl-10"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="max-h-[50svh] overflow-y-auto px-3 pb-4">
            {items
              .filter(
                (item) =>
                  !item.noIndex &&
                  (!search.trim() ||
                  item.label
                    .toLowerCase()
                    .includes(search.trim().toLowerCase())),
              )
              .map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setSearchOpen(false)}
                    className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:bg-secondary"
                  >
                    <Icon className="size-4 text-primary" />
                    <span className="flex-1">{item.label}</span>
                    <ArrowRight className="size-3 text-muted-foreground" />
                  </Link>
                );
              })}
            {search.trim().length >= 2 && role !== "platform_admin" ? (
              <div className="mt-2 border-t border-border pt-3">
                <p className="px-3 pb-2 text-xs text-muted-foreground">
                  Patients
                </p>
                {patients === undefined ? (
                  <p
                    className="px-3 py-4 text-sm text-muted-foreground"
                    role="status"
                  >
                    Searching patients…
                  </p>
                ) : patients.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-muted-foreground">
                    No matching patients.
                  </p>
                ) : (
                  patients.slice(0, 8).map((patient) => (
                    <Link
                      key={patient.id}
                      href={`/patients/${patient.id}`}
                      onClick={() => setSearchOpen(false)}
                      className="flex items-center gap-3 rounded-lg px-3 py-3 hover:bg-secondary"
                    >
                      <span className="flex size-8 items-center justify-center rounded-full bg-secondary text-xs font-bold text-primary">
                        {patient.firstName[0]}
                        {patient.lastName[0]}
                      </span>
                      <span className="flex-1">
                        <span className="block text-sm font-medium">
                          {patient.firstName} {patient.lastName}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {patient.phone}
                        </span>
                      </span>
                      <ArrowRight className="size-3 text-muted-foreground" />
                    </Link>
                  ))
                )}
              </div>
            ) : null}
            {canBill && search.trim().length >= 2 && patients?.length === 0 ? (
              <Button variant="secondary" className="ml-3 mt-2" asChild>
                <Link href="/patients/new" onClick={() => setSearchOpen(false)}>
                  <Plus />
                  Register a patient
                </Link>
              </Button>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
