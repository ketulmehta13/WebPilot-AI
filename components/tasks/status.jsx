import { Ban, Check, CircleDashed, Hand, Pause, X } from "lucide-react";
import { cn } from "@/lib/utils";

const TONES = {
  good: "bg-good/12 text-good-text",
  warning: "bg-warning/12 text-warning-text",
  bad: "bg-destructive/12 text-destructive-text",
  active: "bg-primary/12 text-link",
  neutral: "bg-secondary text-foreground/75",
};

const STATUS = {
  pending: { label: "Not sent yet", icon: CircleDashed, tone: "warning" },
  queued: { label: "Queued", icon: CircleDashed, tone: "neutral" },
  running: { label: "Running", tone: "active" },
  paused: { label: "Paused", icon: Pause, tone: "neutral" },
  awaiting_approval: { label: "Needs approval", icon: Hand, tone: "warning" },
  completed: { label: "Completed", icon: Check, tone: "good" },
  failed: { label: "Failed", icon: X, tone: "bad" },
  cancelled: { label: "Cancelled", icon: Ban, tone: "neutral" },
};

export const statusLabel = (status) => STATUS[status].label;

function Pill({ tone, className, children }) {
  return <span className={cn("inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium", TONES[tone], className)}>{children}</span>;
}

/** `draw`: the check mark draws itself, for a task that finishes while the user watches. */
export function TaskStatus({ status, draw, className }) {
  const { label, icon: Icon, tone } = STATUS[status];
  return (
    <Pill tone={tone} className={className}>
      {Icon ? <Icon className={cn("size-3.5", draw && status === "completed" && "check-draw")} aria-hidden="true" /> : <span className="dot-running" aria-hidden="true" />}{label}
    </Pill>
  );
}

const VERDICT = { passed: ["Verified", "good"], partial: ["Partly verified", "warning"], failed: ["Not achieved", "bad"] };

export function Verdict({ status }) {
  if (!status) return null;
  const [label, tone] = VERDICT[status];
  return <Pill tone={tone}>{label}</Pill>;
}
