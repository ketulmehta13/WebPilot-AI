"use client";

import { AppWindow, ChartColumn, Hand, History, LayoutDashboard, LogOut, Menu, Plus, Repeat, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useLiveStore } from "@/store/live";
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
    <nav aria-label="Main" className="space-y-0.5">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = href === "/dashboard" ? pathname === href : pathname.startsWith(href);
        return (
          <Link key={href} href={href} onClick={onNavigate} aria-current={active ? "page" : undefined}
            className={cn("flex items-center gap-3 rounded-md px-3 py-2 text-sm", active ? "bg-accent font-bold" : "text-muted-foreground hover:bg-accent hover:text-foreground")}>
            <Icon className={cn("size-4", active && "text-primary")} aria-hidden="true" />{label}
          </Link>
        );
      })}
    </nav>
  );
}

const MODES = { live: "Live updates on", polling: "Updating every few seconds", connecting: "Connecting" };

function Account({ user }) {
  const mode = useLiveStore((s) => s.mode);
  async function signOut() {
    try {
      await api("/auth/logout", { method: "POST" });
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
    } catch (error) {
      toast.error(error.message);
    }
  }
  return (
    <div className="space-y-3 border-t pt-4 text-sm">
      <p className="flex items-center gap-2 px-3 text-xs text-muted-foreground">
        <span aria-hidden="true" className={cn("size-2 rounded-full", mode === "live" ? "bg-good" : "bg-input")} />{MODES[mode]}
      </p>
      <div className="flex items-center gap-1 pl-3">
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{user.name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </div>
        <ThemeToggle />
        <Button variant="ghost" size="icon" aria-label="Sign out" onClick={signOut}><LogOut /></Button>
      </div>
    </div>
  );
}

function ApprovalBanner() {
  const latest = useLiveStore((s) => s.latest);
  const pathname = usePathname();
  const { data } = useResource("/approvals", { interval: 15_000, version: latest });
  const elsewhere = data?.filter((a) => pathname !== `/dashboard/tasks/${a.taskId}`) ?? [];
  if (!elsewhere.length) return null;
  return (
    <div role="status" className="border-b border-warning bg-card px-4 py-2 text-sm sm:px-8">
      <Hand className="mr-2 inline size-4 text-warning" aria-hidden="true" />
      {elsewhere.length === 1 ? "A task needs your approval." : `${elsewhere.length} requests need your approval.`}{" "}
      <Link className="font-bold underline underline-offset-2" href={`/dashboard/tasks/${elsewhere[0].taskId}`}>Review</Link>
    </div>
  );
}

export function AppShell({ user, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <Realtime />
      <aside className="sticky top-0 hidden h-dvh flex-col justify-between border-r p-4 lg:flex">
        <div><Link href="/dashboard" className="mb-6 block px-3 pt-1"><Logo /></Link><Nav /></div>
        <Account user={user} />
      </aside>
      <div className="min-w-0">
        <header className="flex items-center justify-between border-b px-4 py-3 lg:hidden">
          <Link href="/dashboard"><Logo /></Link>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild><Button variant="ghost" size="icon" aria-label="Open menu"><Menu /></Button></SheetTrigger>
            <SheetContent className="flex flex-col justify-between p-4">
              <div><SheetTitle className="mb-4 px-3">Menu</SheetTitle><SheetDescription className="sr-only">Main navigation and account</SheetDescription><Nav onNavigate={() => setOpen(false)} /></div>
              <Account user={user} />
            </SheetContent>
          </Sheet>
        </header>
        <ApprovalBanner />
        <main className="mx-auto max-w-6xl p-4 sm:p-8">{children}</main>
      </div>
    </div>
  );
}
