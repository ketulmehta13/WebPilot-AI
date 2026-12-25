"use client";

import { LogOut, Settings } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { useLiveStore } from "@/store/live";

const initials = (name) => name.trim().split(/\s+/).filter((_, i, all) => i === 0 || i === all.length - 1).map((w) => [...w][0]).join("").toUpperCase();

const MODES = { live: "Live updates on", polling: "Updating every few seconds", connecting: "Connecting" };

export function ProfileMenu({ user }) {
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
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Your account">
          <span aria-hidden="true" className="grid size-10 place-items-center rounded-xl bg-primary text-xs font-bold text-primary-foreground">{initials(user.name)}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-60">
        <DropdownMenuLabel>
          <p className="truncate font-bold">{user.name}</p>
          <p className="truncate text-xs font-normal text-muted-foreground">{user.email}</p>
          <p className="mt-1 text-xs font-normal text-muted-foreground">{MODES[mode]}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link href="/dashboard/settings"><Settings />Settings</Link></DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={signOut}><LogOut />Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
