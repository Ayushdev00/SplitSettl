"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowLeftRight,
  BarChart3,
  Cloud,
  History,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ScanLine,
  Search,
  Settings,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { useCloudSyncStatus } from "@/lib/cloud-sync";
import { logoutLocalAccount, useLocalAuth } from "@/lib/local-auth-store";
import { useLocalGroups } from "@/lib/local-groups-store";
import { useLocalProfile } from "@/lib/local-profile-store";
import { cn, formatInrFromPaise } from "@/lib/utils";
import { SplitSmartLogo } from "@/components/brand/splitsmart-logo";
import { MemberAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { useExpenseDrawer } from "@/components/workspace/expense-drawer-context";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: "Overview",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/groups", label: "Groups & Expenses", icon: Users },
      { href: "/settlements", label: "Settlements", icon: ArrowLeftRight },
      { href: "/activity", label: "Activity History", icon: History },
    ],
  },
  {
    title: "Intelligence",
    items: [
      { href: "/assistant", label: "Smart Assistant", icon: Sparkles },
      { href: "/scanner", label: "Receipt Scanner", icon: ScanLine },
      { href: "/analytics", label: "Budgets & Analytics", icon: BarChart3 },
    ],
  },
  {
    title: "Preferences",
    items: [{ href: "/settings", label: "Settings", icon: Settings }],
  },
];

const MOBILE_BOTTOM_NAV: NavItem[] = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/groups", label: "Groups", icon: Users },
  { href: "/settlements", label: "Settle", icon: ArrowLeftRight },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/activity", label: "History", icon: History },
];

/**
 * Refined Linear-inspired AppShell with sectioned collapsible sidebar, global search,
 * user profile pill, global Add Expense trigger, floating AI shortcut, and mobile bottom bar.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { groups } = useLocalGroups();
  const { profile } = useLocalProfile();
  const { session, isSignedIn, authMode, sessionChecked } = useLocalAuth();
  const { syncState, refreshNow } = useCloudSyncStatus();
  const { openAddExpense } = useExpenseDrawer();

  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchFocused, setSearchFocused] = React.useState(false);

  React.useEffect(() => {
    if (sessionChecked && !isSignedIn) {
      router.replace(`/signup?redirect=${encodeURIComponent(pathname)}`);
    }
  }, [sessionChecked, isSignedIn, pathname, router]);

  const searchResults = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const matchedGroups = groups
      .filter(
        (g) =>
          g.name.toLowerCase().includes(q) ||
          g.members.some((m) => m.name.toLowerCase().includes(q))
      )
      .slice(0, 4)
      .map((g) => ({
        id: `grp-${g.id}`,
        title: g.name,
        subtitle: `${g.members.length} members · Group`,
        href: `/groups?group=${g.id}`,
        amount: null as number | null,
      }));

    const matchedExpenses = groups
      .flatMap((g) =>
        g.expenses
          .filter(
            (e) =>
              e.title.toLowerCase().includes(q) ||
              e.category.toLowerCase().includes(q)
          )
          .map((e) => ({
            id: `exp-${e.id}`,
            title: e.title,
            subtitle: `${g.name} · ${e.dateIso}`,
            href: `/groups?group=${g.id}`,
            amount: e.totalPaise,
          }))
      )
      .slice(0, 5);

    return [...matchedGroups, ...matchedExpenses];
  }, [groups, searchQuery]);

  if (!isSignedIn) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-4 text-center">
        <SplitSmartLogo />
        <p className="text-xs text-muted-foreground">
          {sessionChecked
            ? "Redirecting to create your account..."
            : "Checking your account session..."}
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-accent-foreground focus:outline-none"
      >
        Skip to main content
      </a>

      {/* Desktop Sectioned Collapsible Sidebar */}
      <aside
        aria-label="Sidebar"
        className={cn(
          "hidden shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200 md:flex",
          collapsed ? "w-[68px]" : "w-[236px]"
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-border px-3.5">
          <Link href="/" aria-label="splitsettl. home">
            <SplitSmartLogo showWordmark={!collapsed} size="sm" />
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-surface-elevated hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
            )}
          </button>
        </div>

        <nav
          className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4"
          aria-label="Workspace navigation"
        >
          {NAV_SECTIONS.map((section) => (
            <div key={section.title}>
              {!collapsed && (
                <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                  {section.title}
                </p>
              )}
              <div className="space-y-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      title={collapsed ? item.label : undefined}
                      className={cn(
                        "group relative flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "bg-accent-muted text-foreground"
                          : "text-muted-foreground hover:bg-surface-elevated hover:text-foreground",
                        collapsed && "justify-center px-0"
                      )}
                    >
                      {active && !collapsed && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-0.5 rounded-r bg-accent"
                        />
                      )}
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0 transition-colors",
                          active
                            ? "text-accent"
                            : "text-muted-foreground group-hover:text-foreground"
                        )}
                      />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-border p-3">
          <div
            className={cn(
              "flex items-center gap-2",
              collapsed ? "flex-col" : "justify-between"
            )}
          >
            <Link
              href="/settings"
              title={collapsed ? session?.fullName || profile.displayName : undefined}
              className="flex min-w-0 items-center gap-2 rounded-lg p-1 text-xs font-medium text-foreground hover:bg-surface-elevated"
            >
              <MemberAvatar
                name={session?.fullName || profile.displayName || "User"}
                size="xs"
              />
              {!collapsed && (
                <div className="min-w-0">
                  <span className="block truncate">
                    {session?.fullName || profile.displayName || "Guest"}
                  </span>
                  <span className="block truncate text-[10px] text-muted-foreground">
                    {authMode === "cloud"
                      ? syncState === "syncing"
                        ? "Syncing to Neon..."
                        : syncState === "error"
                          ? "Sync retry needed"
                          : "Neon Cloud Sync"
                      : isSignedIn
                        ? session?.email
                        : "Guest mode"}
                  </span>
                </div>
              )}
            </Link>

            <div className="flex items-center gap-1">
              {isSignedIn ? (
                <button
                  type="button"
                  onClick={async () => {
                    await logoutLocalAccount();
                    router.push("/login");
                  }}
                  title="Sign out"
                  aria-label="Sign out"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-elevated hover:text-foreground cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              ) : (
                !collapsed && (
                  <Link
                    href="/login"
                    title="Sign in"
                    aria-label="Sign in"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-surface-elevated hover:text-accent"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                  </Link>
                )
              )}
              <ThemeToggle />
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Global Top Header */}
        <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-3 border-b border-border bg-background/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex flex-1 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-border bg-surface text-muted-foreground hover:text-foreground md:hidden"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>

            <Link href="/dashboard" className="md:hidden">
              <SplitSmartLogo showWordmark={false} size="sm" />
            </Link>

            {/* Global Search */}
            <div className="relative hidden max-w-sm flex-1 sm:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                placeholder="Search groups, friends, or expenses..."
                aria-label="Global search"
                className="h-9 w-full rounded-[10px] border border-border bg-surface pl-9 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none"
              />

              {searchFocused && searchQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 top-11 z-50 overflow-hidden rounded-2xl border border-border bg-surface shadow-xl">
                  {searchResults.length === 0 ? (
                    <p className="px-4 py-3 text-xs text-muted-foreground">
                      No matching groups or expenses found.
                    </p>
                  ) : (
                    <div className="divide-y divide-border">
                      {searchResults.map((res) => (
                        <button
                          key={res.id}
                          type="button"
                          onMouseDown={() => {
                            router.push(res.href);
                            setSearchQuery("");
                          }}
                          className="flex w-full items-center justify-between px-3.5 py-2.5 text-left transition-colors hover:bg-surface-elevated cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-foreground">
                              {res.title}
                            </p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {res.subtitle}
                            </p>
                          </div>
                          {res.amount !== null && (
                            <span className="ml-2 shrink-0 font-mono text-xs font-semibold text-foreground tabular-nums">
                              {formatInrFromPaise(res.amount)}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {authMode === "cloud" && (
              <button
                type="button"
                onClick={() => {
                  void refreshNow();
                }}
                title="Click to refresh shared groups from Neon Postgres"
                className="hidden items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-accent/40 hover:text-foreground sm:inline-flex cursor-pointer"
              >
                <Cloud
                  className={cn(
                    "h-3 w-3",
                    syncState === "error"
                      ? "text-negative"
                      : syncState === "syncing" || syncState === "loading"
                        ? "animate-pulse text-amber-400"
                        : "text-accent"
                  )}
                />
                <span>
                  {syncState === "syncing"
                    ? "Syncing..."
                    : syncState === "loading"
                      ? "Loading..."
                      : syncState === "error"
                        ? "Sync error"
                        : "Synced"}
                </span>
              </button>
            )}
            <div className="md:hidden">
              <ThemeToggle />
            </div>
            {!isSignedIn ? (
              <Link href="/login" className="hidden sm:inline-flex">
                <Button variant="outline" size="sm">
                  Sign in
                </Button>
              </Link>
            ) : (
              <Link
                href="/settings"
                className="hidden items-center gap-2 rounded-full border border-border bg-surface py-1 pl-1.5 pr-3 text-xs font-medium text-foreground transition-colors hover:border-border-strong sm:inline-flex md:hidden"
              >
                <MemberAvatar name={session?.fullName || profile.displayName || "User"} size="xs" />
                <span>{session?.fullName || profile.displayName}</span>
              </Link>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => openAddExpense()}
              className="hidden sm:inline-flex"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Expense
            </Button>
          </div>
        </header>

        {/* Mobile Full-Menu Drawer */}
        {mobileMenuOpen && (
          <div className="border-b border-border bg-surface px-4 py-3 md:hidden">
            <nav className="space-y-3" aria-label="Mobile navigation">
              {NAV_SECTIONS.map((section) => (
                <div key={section.title}>
                  <p className="mb-1 px-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {section.title}
                  </p>
                  <div className="space-y-0.5">
                    {section.items.map((item) => {
                      const Icon = item.icon;
                      const active = pathname === item.href;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setMobileMenuOpen(false)}
                          className={cn(
                            "flex min-h-[42px] items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm font-medium",
                            active
                              ? "bg-accent-muted text-foreground"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <Icon className="h-4 w-4 text-accent" />
                          <span>{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
              <Link
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className="flex min-h-[42px] items-center gap-2.5 rounded-[10px] px-3 py-2 text-xs text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to landing page</span>
              </Link>
            </nav>
          </div>
        )}

        {/* Page Content */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 p-4 pb-24 focus:outline-none sm:p-6 md:p-8"
        >
          {children}
        </main>

        {/* Subtle Floating Smart Assistant Shortcut (Desktop) */}
        {pathname !== "/assistant" && (
          <Link
            href="/assistant"
            aria-label="Open Smart Expense Assistant"
            className="fixed bottom-6 right-6 z-30 hidden items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-2 text-xs font-medium text-foreground shadow-lg transition-all hover:border-accent/50 hover:bg-surface-elevated md:inline-flex"
          >
            <Sparkles className="h-3.5 w-3.5 text-accent" />
            <span>Ask AI Copilot</span>
          </Link>
        )}

        {/* Mobile Floating Add Expense Button */}
        <button
          type="button"
          onClick={() => openAddExpense()}
          aria-label="Add expense"
          className="fixed bottom-20 right-4 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full bg-accent text-accent-foreground shadow-lg transition-transform active:scale-95 md:hidden"
        >
          <Plus className="h-5 w-5" />
        </button>

        {/* Compact Mobile Bottom Navigation Bar */}
        <nav
          aria-label="Mobile quick navigation"
          className="fixed bottom-0 left-0 right-0 z-40 grid grid-cols-5 border-t border-border bg-surface/95 backdrop-blur-md md:hidden"
        >
          {MOBILE_BOTTOM_NAV.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-[56px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors",
                  active
                    ? "text-accent"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
