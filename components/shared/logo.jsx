import { cn } from "@/lib/utils";

/** A course line between two waypoints. */
export function Logo({ className }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-bold", className)}>
      <svg viewBox="0 0 28 20" className="h-5 w-7" aria-hidden="true">
        <path d="M5 15 L13 6 L23 6" fill="none" stroke="var(--primary)" strokeWidth="2" />
        <path d="M5 11.5 L8.5 17.5 L1.5 17.5 Z" fill="var(--background)" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="23" cy="6" r="3.2" fill="var(--primary)" />
      </svg>
      WebPilot AI
    </span>
  );
}
