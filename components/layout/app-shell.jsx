"use client";

import { AppWindow, ChartColumn, ChevronRight, Hand, History, LayoutDashboard, Menu, Plus, Repeat, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/shared/avatar";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useResource } from "@/hooks/use-resource";
import { cn } from "@/lib/utils";
import { useLiveStore } from "@/store/live";
import { ProfileMenu } from "./profile-menu";
import { Realtime } from "./realtime";
import { RunnerStatus } from "./runner-status";

const SETTINGS = { href: "/dashboard/settings", label: "Settings", icon: Settings };
const GROUPS = [
  { title: "Workspace", items: [
    { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
    { href: "/dashboard/command", label: "New task", icon: Plus },
    { href: "/dashboard/browser", label: "Browsers", icon: AppWindow },
    { href: "/dashboard/history", label: "History", icon: History },
  ] },
  { title: "Automate", items: [
    { href: "/dashboard/workflows", label: "Workflows", icon: Repeat },
    { href: "/dashboard/analytics", label: "Analytics", icon: ChartColumn },
  ] },
];
const isActive = (pathname, href) => (href === "/dashboard" ? pathname === href : pathname.startsWith(href));

/** The path shown in the top bar, such as Workspace > History > Task. */
function crumbsFor(pathname) {
  if (pathname.startsWith("/dashboard/tasks/")) return [{ label: "Workspace" }, { label: "History", href: "/dashboard/history" }, { label: "Task" }];
  for (const { title, items } of GROUPS) {
    const item = items.find((i) => isActive(pathname, i.href));
    if (item) return [{ label: title }, { label: item.label }];
  }
  return [{ label: "Settings" }];
}

/** `rail`: only icons between 768 and 1279 px. The drawer on phones always shows the labels. */
function Sidebar({ user, rail, onNavigate }) {
  const pathname = usePathname();
  const label = rail && "max-xl:sr-only";
  const item = ({ href, label: text, icon: Icon }) => {
    const active = isActive(pathname, href);
    return (
      <Link key={href} href={href} onClick={onNavigate} title={rail ? text : undefined} aria-current={active ? "page" : undefined}
        className={cn("relative flex min-h-9 pointer-coarse:min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150", rail && "max-xl:justify-center max-xl:px-0",
          active ? "bg-sidebar-active text-sidebar-active-foreground before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-primary" : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground")}>
        <Icon className="size-4 shrink-0" aria-hidden="true" /><span className={cn(label)}>{text}</span>
      </Link>
    );
  };
  return (
    <div className="flex min-h-full min-w-0 flex-1 flex-col">
      <Link href="/dashboard" onClick={onNavigate} className={cn("mb-6 px-2", rail && "max-xl:mx-auto max-xl:px-0")}><Logo textClassName={cn(label)} /></Link>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-6">
        {GROUPS.map(({ title, items }) => (
          <div key={title} className="space-y-0.5">
            <p className={cn("mb-1.5 px-3 text-xs font-medium text-muted-foreground", label)}>{title}</p>
            {items.map(item)}
          </div>
        ))}
        <div className="mt-auto">{item(SETTINGS)}</div>
      </nav>
      <Link href="/dashboard/settings" onClick={onNavigate} title={rail ? user.name : undefined}
        className={cn("mt-3 flex items-center gap-3 rounded-xl p-2 shadow-hairline transition-colors hover:bg-secondary/70", rail && "max-xl:mx-auto max-xl:shadow-none")}>
        <Avatar name={user.name} />
        <span className={cn("min-w-0", label)}>
          <span className="block truncate text-sm font-medium">{user.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
        </span>
      </Link>
    </div>
  );
}

function TopBar({ user }) {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState(null); // the page the drawer was opened on: it closes when the page changes
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const read = () => setScrolled(window.scrollY > 8);
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, []);
  const crumbs = crumbsFor(pathname);

  return (
    <header className={cn("sticky top-0 z-20 flex h-14 items-center gap-2 border-b px-4 transition-colors duration-200 md:px-6 xl:px-8", scrolled ? "bg-background/75 backdrop-blur-xl" : "border-transparent")}>
      <Sheet open={openOn === pathname} onOpenChange={(open) => setOpenOn(open ? pathname : null)}>
        <SheetTrigger asChild><Button variant="ghost" size="icon" className="-ml-2 md:hidden" aria-label="Open menu"><Menu /></Button></SheetTrigger>
        <SheetContent side="left" className="overflow-y-auto p-4">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Main navigation</SheetDescription>
          <Sidebar user={user} onNavigate={() => setOpenOn(null)} />
        </SheetContent>
      </Sheet>
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
        <ol className="flex items-center gap-1.5 text-sm">
          {crumbs.map(({ label, href }, i) => {
            const last = i === crumbs.length - 1;
            return (
              <li key={label} className={cn("flex items-center gap-1.5", last ? "min-w-0" : "text-muted-foreground max-sm:hidden")}>
                {i > 0 && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground max-sm:hidden" aria-hidden="true" />}
                {href ? <Link href={href} className="hover:text-foreground">{label}</Link> : <span className={cn("truncate", last && "font-medium")} aria-current={last ? "page" : undefined}>{label}</span>}
              </li>
            );
          })}
        </ol>
      </nav>
      <ThemeToggle className="max-md:hidden" />
      <ProfileMenu user={user} />
    </header>
  );
}

function ApprovalBanner() {
  const latest = useLiveStore((s) => s.latest);
  const pathname = usePathname();
  const { data } = useResource("/approvals", { interval: 15_000, version: latest });
  const elsewhere = data?.filter((a) => pathname !== `/dashboard/tasks/${a.taskId}`) ?? [];
  if (!elsewhere.length || pathname === "/dashboard") return null; // the overview lists them itself
  return (
    <div role="status" className="panel animate-fade-up mb-6 flex items-center gap-3 px-5 py-3 text-sm ring-1 ring-warning/50">
      <Hand className="size-4 shrink-0 text-warning-text" aria-hidden="true" />
      <span className="flex-1">{elsewhere.length === 1 ? "A task needs your approval." : `${elsewhere.length} requests need your approval.`}</span>
      <Link className="link" href={`/dashboard/tasks/${elsewhere[0].taskId}`}>Review</Link>
    </div>
  );
}

const WIDE = ["/dashboard", "/dashboard/analytics"];

export function AppShell({ user, children }) {
  const pathname = usePathname();
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[4.5rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)]">
      <Realtime />
      <aside className="sticky top-0 hidden h-dvh overflow-y-auto border-r bg-sidebar px-3 py-4 md:flex"><Sidebar user={user} rail /></aside>
      <div className="relative isolate min-w-0">
        <TopBar user={user} />
        <main className={cn("mx-auto px-4 pt-4 pb-12 md:px-6 xl:px-8", WIDE.includes(pathname) ? "max-w-7xl" : "max-w-6xl")}><RunnerStatus /><ApprovalBanner />{children}</main>
      </div>
    </div>
  );
}
