import { Ban, Check, CircleDashed, Hand, Pause, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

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

/** `draw`: the check mark draws itself, for a task that finishes while the user watches. */
export function TaskStatus({ status, draw, className }) {
  const { label, icon: Icon, tone } = STATUS[status];
  return (
    <Badge tone={tone} className={className}>
      {Icon ? <Icon className={cn("size-3.5", draw && status === "completed" && "check-draw")} aria-hidden="true" /> : <span className="dot-running" aria-hidden="true" />}{label}
    </Badge>
  );
}

const VERDICT = { passed: ["Verified", "good"], partial: ["Partly verified", "warning"], failed: ["Not achieved", "bad"] };

export function Verdict({ status }) {
  if (!status) return null;
  const [label, tone] = VERDICT[status];
  return <Badge tone={tone}>{label}</Badge>;
}
