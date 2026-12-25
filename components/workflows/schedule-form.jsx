"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/shared/field";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { WEEKDAYS } from "@/lib/schedule";
import { cn } from "@/lib/utils";

const WEEK = [1, 2, 3, 4, 5, 6, 0];

export function ScheduleForm({ workflow, onSaved }) {
  const { schedule } = workflow;
  const [days, setDays] = useState(schedule?.days ?? [1, 2, 3, 4, 5]);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const timezone = schedule?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

  async function send(method, body, message) {
    setBusy(true);
    try {
      await api(`/workflows/${workflow.id}/schedule`, { method, body });
      toast.success(message);
      onSaved();
    } catch (error) {
      setBusy(false);
      setErrors(error.fields ?? {});
      if (!error.fields) toast.error(error.message);
    }
  }
  function save(event) {
    event.preventDefault();
    const { time, ...variables } = Object.fromEntries(new FormData(event.currentTarget));
    send("PUT", { days, time, timezone, variables: Object.fromEntries(Object.entries(variables).map(([k, v]) => [k.slice(4), v])) }, "Schedule saved");
  }
  const toggle = (day) => setDays((now) => (now.includes(day) ? now.filter((d) => d !== day) : [...now, day]));

  return (
    <form onSubmit={save} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>Schedule “{workflow.name}”</DialogTitle>
        <DialogDescription>The task starts by itself. If a step needs your approval, it waits for you for up to a day.</DialogDescription>
      </DialogHeader>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Days</legend>
        <div className="flex flex-wrap gap-1.5">
          {WEEK.map((day) => (
            <button key={day} type="button" aria-pressed={days.includes(day)} onClick={() => toggle(day)}
              className={cn("h-10 min-w-11 pointer-coarse:h-11 rounded-xl border px-2 text-sm font-medium", days.includes(day) ? "border-primary-fill bg-primary-fill text-primary-foreground" : "border-input bg-card hover:bg-accent")}>
              {WEEKDAYS[day]}
            </button>
          ))}
        </div>
        {errors.days && <p role="alert" className="mt-1.5 text-sm text-destructive-text">{errors.days}</p>}
      </fieldset>
      <Field label="Time" hint={`Timezone: ${timezone}`} error={(errors.time ?? errors.timezone) && { message: errors.time ?? errors.timezone }}>
        {(p) => <Input {...p} name="time" type="time" defaultValue={schedule?.time ?? "09:00"} className="w-36" />}
      </Field>
      {workflow.variables.map((v) => (
        <Field key={v.name} label={v.label} error={errors[v.name] && { message: errors[v.name] }}>
          {(p) => <Input {...p} name={`var-${v.name}`} defaultValue={schedule?.variables[v.name] ?? v.defaultValue} maxLength={500} />}
        </Field>
      ))}
      <div className="flex justify-end gap-2">
        {schedule && <Button type="button" variant="outline" disabled={busy} onClick={() => send("DELETE", undefined, "Schedule removed")}>Remove schedule</Button>}
        <Button type="submit" disabled={busy}>Save schedule</Button>
      </div>
    </form>
  );
}
