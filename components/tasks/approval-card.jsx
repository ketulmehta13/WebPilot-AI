"use client";

import { Hand } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

export function ApprovalCard({ approval, onDecided }) {
  const [sending, setSending] = useState(null);
  const [left, setLeft] = useState(null);

  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.round((new Date(approval.expiresAt) - Date.now()) / 1000)));
    const start = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => { clearTimeout(start); clearInterval(timer); };
  }, [approval.expiresAt]);

  async function decide(decision) {
    setSending(decision);
    try {
      await api(`/tasks/${approval.taskId}/approvals/${approval.id}`, { method: "POST", body: { decision } });
    } catch (error) {
      toast.error(error.message);
    }
    await onDecided();
    setSending(null);
  }

  return (
    <section aria-label="Approval needed" className="panel animate-fade-up p-5 ring-2 ring-warning/50">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-warning-text"><Hand className="size-4" aria-hidden="true" />Approval needed</h2>
      <p className="mt-2 text-lg font-semibold break-words">{approval.description}</p>
      <p className="mt-1 text-sm text-muted-foreground">{approval.reason}</p>
      {approval.url && <p className="mt-1 font-mono text-xs break-all text-muted-foreground">{approval.url}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button disabled={!!sending || left === 0} onClick={() => decide("approved")}>Approve</Button>
        <Button variant="outline" disabled={!!sending || left === 0} onClick={() => decide("rejected")}>Reject</Button>
        <span className="text-xs tabular-nums text-muted-foreground">
          {left === 0 ? "Expired" : left != null && `Expires in ${left >= 3600 ? `${Math.floor(left / 3600)} h ${Math.floor((left % 3600) / 60)} min` : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}`}
        </span>
      </div>
    </section>
  );
}
