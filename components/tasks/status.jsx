import { Ban, Check, CircleDashed, Hand, Loader2, Pause, X } from "lucide-react";
import { cn } from "@/lib/utils";

const STATUS = {
  pending: { label: "Not sent yet", icon: CircleDashed, tone: "text-warning" },
  queued: { label: "Queued", icon: CircleDashed, tone: "text-muted-foreground" },
  running: { label: "Running", icon: Loader2, tone: "text-primary", spin: true },
  paused: { label: "Paused", icon: Pause, tone: "text-muted-foreground" },
  awaiting_approval: { label: "Needs approval", icon: Hand, tone: "text-warning" },
  completed: { label: "Completed", icon: Check, tone: "text-good" },
  failed: { label: "Failed", icon: X, tone: "text-destructive" },
  cancelled: { label: "Cancelled", icon: Ban, tone: "text-muted-foreground" },
};

export const statusLabel = (status) => STATUS[status].label;

export function TaskStatus({ status, className }) {
  const { label, icon: Icon, tone, spin } = STATUS[status];
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 text-sm font-bold", tone, className)}>
      <Icon className={cn("size-4", spin && "animate-spin")} aria-hidden="true" />{label}
    </span>
  );
}

const VERDICT = {
  passed: ["Verified", "text-good"],
  partial: ["Partly verified", "text-warning"],
  failed: ["Not achieved", "text-destructive"],
};

export function Verdict({ status }) {
  if (!status) return null;
  const [label, tone] = VERDICT[status];
  return <span className={cn("text-sm font-bold", tone)}>{label}</span>;
}
