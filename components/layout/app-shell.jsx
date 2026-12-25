"use client";

import { AppWindow, ChartColumn, Hand, History, LayoutDashboard, Menu, Plus, Repeat, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useResource } from "@/hooks/use-resource";
import { cn } from "@/lib/utils";
import { useLiveStore } from "@/store/live";
import { ProfileMenu } from "./profile-menu";
import { Realtime } from "./realtime";

const NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/command", label: "New task", icon: Plus },
  { href: "/dashboard/browser", label: "Browsers", icon: AppWindow },
  { href: "/dashboard/history", label: "History", icon: History },
  { href: "/dashboard/workflows", label: "Workflows", icon: Repeat },
  { href: "/dashboard/analytics", label: "Analytics", icon: ChartColumn },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

function Nav({ onNavigate }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="space-y-1">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = href === "/dashboard" ? pathname === href : pathname.startsWith(href);
        return (
          <Link key={href} href={href} onClick={onNavigate} aria-current={active ? "page" : undefined}
            className={cn("flex items-center min-h-10 gap-3 rounded-xl px-3 text-sm font-medium transition-colors duration-150", active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground")}>
            <Icon className={cn("size-4", active && "text-link")} aria-hidden="true" />{label}
          </Link>
        );
      })}
    </nav>
  );
}

function ApprovalBanner() {
  const latest = useLiveStore((s) => s.latest);
  const pathname = usePathname();
  const { data } = useResource("/approvals", { interval: 15_000, version: latest });
  const elsewhere = data?.filter((a) => pathname !== `/dashboard/tasks/${a.taskId}`) ?? [];
  if (!elsewhere.length) return null;
  return (
    <div role="status" className="mb-6 rounded-xl border border-warning bg-card px-5 py-3 text-sm">
      <Hand className="mr-2 inline size-4 text-warning" aria-hidden="true" />
      {elsewhere.length === 1 ? "A task needs your approval." : `${elsewhere.length} requests need your approval.`}{" "}
      <Link className="font-bold underline underline-offset-2" href={`/dashboard/tasks/${elsewhere[0].taskId}`}>Review</Link>
    </div>
  );
}

export function AppShell({ user, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <Realtime />
      <aside className="sticky top-0 hidden h-dvh overflow-y-auto border-r bg-sidebar p-4 lg:block">
        <Link href="/dashboard" className="mb-7 block px-1"><Logo /></Link>
        <Nav />
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b bg-background/85 px-4 py-2.5 backdrop-blur-xl sm:px-8 lg:static lg:justify-end lg:border-0 lg:bg-transparent lg:pt-4 lg:pb-0 lg:backdrop-blur-none">
          <div className="flex items-center gap-2 lg:hidden">
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild><Button variant="ghost" size="icon" aria-label="Open menu"><Menu /></Button></SheetTrigger>
              <SheetContent side="left" className="p-4">
                <SheetTitle className="mb-4 px-3">Menu</SheetTitle>
                <SheetDescription className="sr-only">Main navigation</SheetDescription>
                <Nav onNavigate={() => setOpen(false)} />
              </SheetContent>
            </Sheet>
            <Link href="/dashboard"><Logo /></Link>
          </div>
          <div className="flex items-center gap-2"><ThemeToggle /><ProfileMenu user={user} /></div>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8 lg:pt-4"><ApprovalBanner />{children}</main>
      </div>
    </div>
  );
}
