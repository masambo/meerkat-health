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
  ChevronRight,
  Menu,
  Plus,
  Search,
  Stethoscope,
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

type Workplace =
  | "clinic"
  | "pharmacy"
  | "dental"
  | "optometry"
  | "radiology"
  | "pathology"
  | "physio"
  | "specialist"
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
      item.href === "/today" && kind !== "clinic" && kind !== "pharmacy"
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
  const currentPage = settingsPage?.title ?? current?.label ?? "Visit";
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

  return (
    <div className="min-h-svh bg-background lg:pl-[232px]">
      <a
        href="#main-content"
        className="sr-only z-[100] rounded-lg bg-white p-3 text-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <BrandTheme brand={me.practice?.brand} />
      <aside className={`no-print fixed inset-y-0 left-0 z-40 hidden w-[232px] flex-col bg-sidebar text-sidebar-foreground lg:flex ${lightSidebar ? "border-r border-border" : ""}`}>
        <Link
          href="/home"
          className={`flex h-14 shrink-0 items-center px-5 ${logoUrl ? "border-b border-border bg-white" : ""}`}
          aria-label={`${practiceName} overview`}
        >
          {brandMark}
        </Link>
        {logoUrl ? null : (
          <div className="mx-3 flex items-center gap-2.5 rounded-md border border-sidebar-border px-2.5 py-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded bg-sidebar-chip text-sidebar-chip-foreground">
              <Stethoscope className="size-4" />
            </span>
            <div className="min-w-0">
              <p
                className="truncate text-[13px] font-bold leading-5"
                title={practiceName}
              >
                {practiceName}
              </p>
              <p className="truncate text-xs leading-4 text-sidebar-muted">
                {me.practice?.city || "Platform workspace"}
              </p>
            </div>
          </div>
        )}
        <div className="sidebar-scroll flex-1 overflow-y-auto">
          {navigation}
        </div>
        <div className="flex items-center gap-2.5 border-t border-sidebar-border px-4 py-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sidebar-accent text-xs font-bold">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold leading-5">
              {me.user.name}
            </p>
            <p className="text-xs leading-4 text-sidebar-muted">
              {ROLE_LABEL[role]}
            </p>
          </div>
          <button
            onClick={leave}
            aria-label="Sign out"
            title="Sign out"
            className="rounded-md p-2 text-sidebar-muted hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            <LogOut className="size-4" />
          </button>
        </div>
      </aside>
      <div className="flex min-h-svh min-w-0 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border bg-white/95 px-4 backdrop-blur-lg sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="size-5" />
            </Button>
            <div className="flex min-w-0 items-center gap-1.5 text-[13px]">
              <span className="hidden max-w-[220px] truncate text-muted-foreground sm:inline">
                {practiceName}
              </span>
              <ChevronRight className="hidden size-3.5 text-muted-foreground/60 sm:block" />
              {currentHub ? (
                <>
                  <Link
                    href={currentHub.href}
                    className="truncate text-muted-foreground hover:text-primary"
                  >
                    {currentHub.label}
                  </Link>
                  <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" />
                </>
              ) : null}
              <span className="truncate font-bold">{currentPage}</span>
            </div>
            {me.user.demoHint ? (
              <span className="hidden rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-xs text-amber-800 sm:inline-flex">
                Demo data
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-3 sm:gap-4">
            <button
              onClick={() => setSearchOpen(true)}
              className="flex h-8 items-center gap-2 rounded-md border border-border bg-muted/60 px-2.5 text-[13px] text-muted-foreground transition-colors hover:border-primary/30 hover:bg-white md:w-64"
              aria-label="Search patients and pages"
            >
              <Search className="size-3.5" />
              <span className="hidden flex-1 truncate text-left whitespace-nowrap md:inline">
                Search patients or pages…
              </span>
              <kbd className="hidden rounded border border-border bg-white px-1 text-[11px] md:inline">
                Ctrl K
              </kbd>
            </button>
            <span
              role="status"
              className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:flex"
            >
              <span
                className={`size-1.5 rounded-full ${connection.isWebSocketConnected ? "bg-emerald-500" : "bg-amber-500 animate-pulse"}`}
              />
              {connection.isWebSocketConnected ? "Connected" : "Reconnecting"}
            </span>
            <span className="flex items-center gap-2.5 md:border-l md:border-border md:pl-4" title={me.user.name}>
              <span className="flex size-9 items-center justify-center rounded-full bg-gradient-to-br from-primary to-[color-mix(in_srgb,var(--primary)_60%,#fff)] text-xs font-bold text-primary-foreground shadow-[0_4px_12px_-4px_var(--primary)] ring-2 ring-white">
                {initials}
              </span>
              <span className="hidden leading-tight md:block">
                <span className="block max-w-[140px] truncate text-[13px] font-bold">{me.user.name}</span>
                <span className="block text-[11px] text-muted-foreground">{ROLE_LABEL[role]}</span>
              </span>
            </span>
          </div>
        </header>
        <main
          id="main-content"
          tabIndex={-1}
          className="workspace-content mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 outline-none sm:px-8 sm:py-8"
        >
          {allowed(role, pathname, kind) ? (
            children
          ) : (
            <>
              <div className="rounded-xl border border-border bg-white p-10 text-center">
                <ShieldCheck className="mx-auto mb-4 size-8 text-primary" />
                <h1 className="text-xl font-bold">Page unavailable</h1>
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
        <DialogContent className="inset-y-0 left-0 top-0 flex h-svh max-h-svh w-[290px] max-w-[85vw] translate-x-0 translate-y-0 flex-col overflow-y-auto rounded-none border-0 bg-sidebar p-0 text-sidebar-foreground sm:max-w-[290px]">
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
