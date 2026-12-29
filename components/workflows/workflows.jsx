"use client";

import { CalendarClock, Pencil, Play, Plus, Repeat, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DateTime } from "@/components/shared/date-time";
import { Field } from "@/components/shared/field";
import { Empty, LoadError, PageHeader, Pager, Cards } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api";
import { submitOnce } from "@/lib/idempotency";
import { startTask } from "@/lib/start-task";
import { describeSchedule } from "@/lib/schedule";
import { ScheduleForm } from "./schedule-form";
import { WorkflowForm } from "./workflow-form";

/** A task template with its blanks marked. */
const Template = ({ text }) => text.split(/\{\{\s*(\w+)\s*\}\}/).map((part, i) => (i % 2 ? <span key={i} className="rounded bg-accent px-1.5 py-0.5 text-accent-foreground">{part}</span> : part));

export function Workflows() {
  const [page, setPage] = useState(1);
  const { data, error, reload } = useResource(`/workflows?page=${page}`);
  const [dialog, setDialog] = useState(null); // { type: "edit" | "run" | "schedule", workflow }
  const close = () => setDialog(null);
  const create = <Button onClick={() => setDialog({ type: "edit" })}><Plus />New workflow</Button>;

  async function remove(workflow) {
    if (!window.confirm(`Delete the workflow “${workflow.name}”? Tasks it already ran are kept.`)) return;
    await api(`/workflows/${workflow.id}`, { method: "DELETE" }).catch((e) => toast.error(e.message));
    reload();
  }

  return (
    <div className="stagger space-y-6">
      <PageHeader title="Workflows" action={data?.items.length > 0 && create}>Save a task you repeat, with blanks to fill in on each run.</PageHeader>
      {error && <LoadError error={error} onRetry={reload} />}
      {!data && !error && <Cards />}
      {data?.items.length === 0 && <Empty title="No workflows yet" icon={Repeat} action={create}>For example: “Find the current price of {"{{product}}"} on three shops”.</Empty>}
      {data?.items.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.items.map((w) => (
            <li key={w.id} className="flex flex-col justify-between gap-5 panel card-hover p-5">
              <div className="min-w-0">
                <div className="mb-3 flex items-center gap-3">
                  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-link"><Repeat className="size-4" /></span>
                  <h2 className="min-w-0 text-base font-semibold break-words">{w.name}</h2>
                </div>
                <p className="line-clamp-2 text-sm text-muted-foreground">{w.description || <Template text={w.promptTemplate} />}</p>
                <p className="mt-2 text-xs text-muted-foreground">{w.runCount ? <>Run {w.runCount} {w.runCount === 1 ? "time" : "times"}, last <DateTime value={w.lastRunAt} /></> : "Not run yet"}</p>
                {w.schedule && (
                  <p className="mt-3 text-sm">
                    <CalendarClock className="mr-1.5 inline size-4 text-link" aria-hidden="true" />{describeSchedule(w.schedule)}
                    {w.schedule.overdue
                      ? <span className="block text-xs text-warning-text">Due since <DateTime value={w.schedule.nextRunAt} />. Runs once when the task runner is back.</span>
                      : <span className="block text-xs text-muted-foreground">Next: <DateTime value={w.schedule.nextRunAt} /></span>}
                  </p>
                )}
                {w.schedule?.lastError && <p className="mt-1 text-xs text-warning-text">{w.schedule.lastError}</p>}
              </div>
              <div className="flex items-center gap-1">
              <Button size="sm" onClick={() => setDialog({ type: "run", workflow: w })}><Play />Run</Button>
              <Button size="sm" variant="ghost" className="mr-auto" aria-label={`Schedule ${w.name}`} onClick={() => setDialog({ type: "schedule", workflow: w })}><CalendarClock />Schedule</Button>
              <Button size="icon-sm" variant="ghost" aria-label={`Edit ${w.name}`} onClick={() => setDialog({ type: "edit", workflow: w })}><Pencil /></Button>
              <Button size="icon-sm" variant="ghost" aria-label={`Delete ${w.name}`} onClick={() => remove(w)}><Trash2 /></Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && <Pager page={data.page} pages={data.pages} onPage={setPage} />}
      <Dialog open={!!dialog} onOpenChange={(open) => !open && close()}>
        <DialogContent>
          {dialog?.type === "edit" && (
            <>
              <DialogHeader><DialogTitle>{dialog.workflow ? "Edit workflow" : "New workflow"}</DialogTitle><DialogDescription className="sr-only">Workflow details</DialogDescription></DialogHeader>
              <WorkflowForm workflow={dialog.workflow} onCancel={close} onSaved={() => { close(); reload(); }} />
            </>
          )}
          {dialog?.type === "schedule" && <ScheduleForm workflow={dialog.workflow} onSaved={() => { close(); reload(); }} />}
          {dialog?.type === "run" && <RunForm workflow={dialog.workflow} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RunForm({ workflow }) {
  const router = useRouter();
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function run(event) {
    event.preventDefault();
    const variables = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try {
      const task = await submitOnce(JSON.stringify([workflow.id, variables]), (idempotencyKey) =>
        startTask(`/workflows/${workflow.id}/run`, { body: { variables }, idempotencyKey }));
      router.push(`/dashboard/tasks/${task.id}`);
    } catch (error) {
      setBusy(false);
      setErrors(error.fields ?? {});
      if (!workflow.variables.some((v) => error.fields?.[v.name])) toast.error(error.message);
    }
  }
  return (
    <form onSubmit={run} noValidate className="space-y-4">
      <DialogHeader><DialogTitle>Run “{workflow.name}”</DialogTitle><DialogDescription>{workflow.promptTemplate}</DialogDescription></DialogHeader>
      {workflow.variables.map((v) => (
        <Field key={v.name} label={v.label} error={errors[v.name] && { message: errors[v.name] }}>
          {(p) => <Input {...p} name={v.name} defaultValue={v.defaultValue} maxLength={500} />}
        </Field>
      ))}
      <div className="flex justify-end"><Button type="submit" disabled={busy}><Play />Run workflow</Button></div>
    </form>
  );
}
