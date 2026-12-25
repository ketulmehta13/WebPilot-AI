import { cn } from "@/lib/utils";

const initials = (name) => name.trim().split(/\s+/).filter((_, i, all) => i === 0 || i === all.length - 1).map((w) => [...w][0]).join("").toUpperCase();

export function Avatar({ name, className }) {
  return <span aria-hidden="true" className={cn("grid size-8 shrink-0 place-items-center rounded-full bg-primary-fill text-xs font-semibold text-primary-foreground", className)}>{initials(name)}</span>;
}
