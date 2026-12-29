"use client";

import { Ban, Pause, Play, Plus, RotateCw, Trash2, Zap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { RouteLine } from "@/components/agents/route-line";
import { BrowserViewport } from "@/components/browser/viewport";
import { DateTime } from "@/components/shared/date-time";
import { LoadError } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { useTask } from "@/hooks/use-task";
import { api } from "@/lib/api";
import { isTerminal } from "@/lib/constants";
import { submitOnce } from "@/lib/idempotency";
import { startTask } from "@/lib/start-task";
import { ApprovalCard } from "./approval-card";
import { ChangesView } from "./changes-view";
import { EventLog } from "./event-log";
import { ResultView } from "./result-view";
import { TaskStatus } from "./status";
import { WaitNote } from "./wait-note";

export function TaskView({ id }) {
  const { detail, events, error, refresh } = useTask(id);
  const status = detail?.task.status;
  const before = useRef(null);
  const [justFinished, setJustFinished] = useState(false);
  useEffect(() => {
    if (before.current && before.current !== "completed" && status === "completed") {
      setJustFinished(true);
      toast.success("Task completed");
    }
    before.current = status;
  }, [status]);

  if (!detail) return error ? <LoadError error={error} onRetry={refresh} /> : <Loading />;
  const { task, executions, approvals, session, result, changes, queue } = detail;
  const finished = isTerminal(task.status);
  const quick = task.mode === "quick";
  const hasLeft = !quick || task.plan; // Quick mode has no browser picture
  const waiting = approvals.find((a) => a.status === "pending");

  return (
    <div className="stagger space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-80">
          <h1 className="text-title break-words">{task.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Created <DateTime value={task.createdAt} /></p>
          {quick && <p className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground"><Badge tone="active"><Zap className="size-3.5" aria-hidden="true" />Quick mode</Badge>The full engine was offline, so pages were read without a browser.</p>}
        </div>
        <Controls task={task} refresh={refresh} />
      </header>

      {error && <LoadError error={error} onRetry={refresh} />}
      {task.dispatchError && task.status === "pending" && !task.waking && (
        <p role="alert" className="panel p-5 text-sm">
          The task is saved but has not started. {task.dispatchError} It starts by itself once the engine is back.
        </p>
      )}
      {waiting && !finished && <ApprovalCard key={waiting.id} approval={waiting} onDecided={refresh} />}
      {task.error && (
        <p role="alert" className="panel p-5 text-sm"><strong className="text-destructive-text">Failed.</strong> {task.error.message}</p>
      )}
      {changes && <ChangesView changes={changes} />}
      {result && <ResultView result={result} />}

      <section aria-label="Progress" className="panel p-5">
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <TaskStatus status={task.status} draw={justFinished} />
          <p aria-live="polite" className="min-w-0 flex-1 basis-60 truncate text-sm text-muted-foreground">{!finished && task.currentAction}</p>
          <span className="text-sm tabular-nums">{task.progress}%</span>
        </div>
        <WaitNote task={task} queue={queue} events={events} />
        <Progress value={task.progress} aria-label="Task progress" className="mb-6 h-1.5" />
        <RouteLine executions={executions} current={task.currentAgent} />
      </section>

      <div className={cn("grid gap-6", hasLeft && "lg:grid-cols-[3fr_2fr]")}>
        {hasLeft && <div className="space-y-6">
          {!quick && <BrowserViewport taskId={task.id} screenshotId={session?.screenshotId} url={session?.url ?? task.currentUrl} title={session?.title} />}
          {task.plan && <PlanPanel plan={task.plan} />}
        </div>}
        <EventLog events={events} live={!finished} />
      </div>
      {task.prompt !== task.title && (
        <details className="panel p-5 text-sm">
          <summary className="cursor-pointer font-semibold">Full task description</summary>
          <p className="mt-2 max-w-prose whitespace-pre-wrap">{task.prompt}</p>
        </details>
      )}
    </div>
  );
}

/** Same shape as the page: title, progress, browser and log. */
function Loading() {
  return (
    <div role="status" aria-label="Loading" className="space-y-6">
      <div className="space-y-2"><Skeleton className="h-9 w-2/3" /><Skeleton className="h-4 w-40" /></div>
      <div className="panel space-y-5 p-5"><Skeleton className="h-6 w-28 rounded-full" /><Skeleton className="h-1.5 w-full" /><Skeleton className="h-10 w-full" /></div>
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Skeleton className="aspect-[8/5] w-full rounded-2xl" />
        <div className="panel space-y-4 p-5">{[80, 60, 70, 50, 65].map((width) => <Skeleton key={width} className="h-4" style={{ width: `${width}%` }} />)}</div>
      </div>
    </div>
  );
}

function PlanPanel({ plan }) {
  return (
    <section className="panel p-5 text-sm">
      <h2 className="text-section">Plan</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5">{plan.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      <h3 className="mt-4 font-semibold">Done when</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5">{plan.successCriteria.map((c) => <li key={c}>{c}</li>)}</ul>
    </section>
  );
}

function Controls({ task, refresh }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function act(action, message) {
    setBusy(true);
    try {
      await api(`/tasks/${task.id}/${action}`, { method: "POST" });
      if (message) toast(message);
    } catch (error) {
      toast.error(error.message);
    }
    await refresh();
    setBusy(false);
  }
  async function remove() {
    if (!window.confirm("Delete this task with its log, screenshots and report? This cannot be undone.")) return;
    try {
      await api(`/tasks/${task.id}`, { method: "DELETE" });
      router.replace("/dashboard/history");
    } catch (error) {
      toast.error(error.message);
    }
  }

  async function rerun() {
    setBusy(true);
    try {
      const next = await submitOnce(`rerun-${task.id}`, (idempotencyKey) => startTask(`/tasks/${task.id}/rerun`, { idempotencyKey }));
      router.push(`/dashboard/tasks/${next.id}`);
    } catch (error) {
      toast.error(error.message);
      setBusy(false);
    }
  }

  if (isTerminal(task.status)) {
    return (
      <div className="flex flex-wrap gap-2">
        <Button asChild><Link href="/dashboard/command"><Plus />New task</Link></Button>
        <Button variant="secondary" disabled={busy} onClick={rerun}><RotateCw />{task.status === "failed" ? "Retry" : "Run again"}</Button>
        <Button variant="ghost" onClick={remove}><Trash2 />Delete</Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      {task.status === "pending" && task.dispatchError && !task.waking && <Button disabled={busy} onClick={() => act("retry")}><RotateCw />Send again</Button>}
      {task.mode !== "quick" && ["queued", "running"].includes(task.status) && <Button variant="outline" disabled={busy} onClick={() => act("pause", "Pausing after the current step")}><Pause />Pause</Button>}
      {task.status === "paused" && <Button disabled={busy} onClick={() => act("resume")}><Play />Resume</Button>}
      <Button variant="outline" disabled={busy} onClick={() => act("cancel", "Cancelling")}><Ban />Cancel task</Button>
    </div>
  );
}
