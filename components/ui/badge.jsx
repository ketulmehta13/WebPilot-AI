import { cn } from "@/lib/utils";

const TONES = {
  good: "bg-good/12 text-good-text",
  warning: "bg-warning/12 text-warning-text",
  bad: "bg-destructive/12 text-destructive-text",
  active: "bg-primary/12 text-link",
  neutral: "bg-secondary text-foreground/75",
};

export function Badge({ tone = "neutral", className, children }) {
  return <span data-slot="badge" data-tone={tone} className={cn("inline-flex w-fit shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", TONES[tone], className)}>{children}</span>;
}
