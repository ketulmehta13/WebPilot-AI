"use client";

import { AppWindow, ChartColumn, Hand, History, LayoutDashboard, Plus, Repeat, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { useResource } from "@/hooks/use-resource";
import { cn } from "@/lib/utils";
import { useLiveStore } from "@/store/live";
import { ProfileMenu } from "./profile-menu";
import { Realtime } from "./realtime";
import { TaskSearch } from "./task-search";

const NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/browser", label: "Browsers", icon: AppWindow },
  { href: "/dashboard/history", label: "History", icon: History },
  { href: "/dashboard/workflows", label: "Workflows", icon: Repeat },
  { href: "/dashboard/analytics", label: "Analytics", icon: ChartColumn },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

function Tabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="-mx-1 flex min-w-0 gap-1 overflow-x-auto px-1 py-1 [scrollbar-width:none]">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = href === "/dashboard" ? pathname === href : pathname.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={cn("flex h-9 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors", active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground")}>
            <Icon className="size-4" aria-hidden="true" />{label}
          </Link>
        );
      })}
    </nav>
  );
}

const MODES = { live: "Live updates on", polling: "Updating every few seconds", connecting: "Connecting" };

function UpdateMode() {
  const mode = useLiveStore((s) => s.mode);
  return (
    <p className="hidden shrink-0 items-center gap-2 text-xs text-muted-foreground lg:flex">
      <span aria-hidden="true" className={cn("size-2 rounded-full", mode === "live" ? "bg-good" : "bg-input")} />{MODES[mode]}
    </p>
  );
}

function ApprovalBanner() {
  const latest = useLiveStore((s) => s.latest);
  const pathname = usePathname();
  const { data } = useResource("/approvals", { interval: 15_000, version: latest });
  const elsewhere = data?.filter((a) => pathname !== `/dashboard/tasks/${a.taskId}`) ?? [];
  if (!elsewhere.length) return null;
  return (
    <div role="status" className="border-b border-warning bg-card px-4 py-2 text-sm sm:px-7">
      <Hand className="mr-2 inline size-4 text-warning" aria-hidden="true" />
      {elsewhere.length === 1 ? "A task needs your approval." : `${elsewhere.length} requests need your approval.`}{" "}
      <Link className="font-bold underline underline-offset-2" href={`/dashboard/tasks/${elsewhere[0].taskId}`}>Review</Link>
    </div>
  );
}

export function AppShell({ user, children }) {
  return (
    <div className="min-h-dvh">
      <Realtime />
      <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur-xl">
        <div className="mx-auto max-w-7xl px-4 sm:px-7">
          <div className="grid grid-cols-[1fr_auto] items-center gap-4 pt-3 pb-1.5 md:grid-cols-[1fr_minmax(0,28rem)_1fr]">
            <Link href="/dashboard" className="justify-self-start"><Logo className="max-[26rem]:[&>span]:hidden" /></Link>
            <TaskSearch />
            <div className="flex items-center gap-2 justify-self-end">
              <Button asChild className="max-sm:size-9 max-sm:p-0"><Link href="/dashboard/command"><Plus /><span className="max-sm:sr-only">New task</span></Link></Button>
              <ThemeToggle />
              <ProfileMenu user={user} />
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 pb-1.5"><Tabs /><UpdateMode /></div>
        </div>
      </header>
      <ApprovalBanner />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-7 sm:py-8">{children}</main>
    </div>
  );
}
