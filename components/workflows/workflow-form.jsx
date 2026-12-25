"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Field } from "@/components/shared/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, applyFieldErrors } from "@/lib/api";
import { domainsText } from "@/lib/validations/common";
import { PLACEHOLDER, workflowSchema } from "@/lib/validations/workflow";

const placeholders = (template) => [...new Set([...template.matchAll(PLACEHOLDER)].map((m) => m[1]))];
const labelFor = (name) => name.replaceAll("_", " ").replace(/^./, (c) => c.toUpperCase());

const schema = z.object({
  name: workflowSchema.shape.name,
  description: z.string().trim().max(500),
  promptTemplate: workflowSchema.shape.promptTemplate,
  startUrl: workflowSchema.shape.startUrl,
  allowedDomains: domainsText,
  defaults: z.record(z.string(), z.string().max(500)),
});

/** Variables are read from the {{placeholders}} in the text, so the two cannot get out of step. */
export function WorkflowForm({ workflow, onSaved, onCancel }) {
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: workflow?.name ?? "",
      description: workflow?.description ?? "",
      promptTemplate: workflow?.promptTemplate ?? "",
      startUrl: workflow?.startUrl ?? "",
      allowedDomains: workflow?.allowedDomains.join(", ") ?? "",
      defaults: Object.fromEntries(workflow?.variables.map((v) => [v.name, v.defaultValue]) ?? []),
    },
  });
  const { register, handleSubmit, control, formState: { errors, isSubmitting } } = form;
  const names = placeholders(useWatch({ control, name: "promptTemplate" }));

  const submit = handleSubmit(async ({ defaults, ...values }) => {
    const variables = placeholders(values.promptTemplate).map((name) => ({ name, label: labelFor(name), defaultValue: defaults[name] ?? "" }));
    try {
      await api(workflow ? `/workflows/${workflow.id}` : "/workflows", { method: workflow ? "PUT" : "POST", body: { ...values, variables } });
      toast.success("Workflow saved");
      onSaved();
    } catch (error) {
      if (!applyFieldErrors(error, form)) toast.error(error.message);
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Name" error={errors.name}>{(p) => <Input {...p} {...register("name")} />}</Field>
      <Field label="Description (optional)" error={errors.description}>{(p) => <Input {...p} {...register("description")} />}</Field>
      <Field label="Task" error={errors.promptTemplate ?? errors.variables} hint="Write {{city}} or {{product_name}} where the value should be asked for on each run.">
        {(p) => <Textarea {...p} {...register("promptTemplate")} rows={5} />}
      </Field>
      {names.length > 0 && (
        <fieldset className="space-y-3 rounded-xl p-4 shadow-hairline">
          <legend className="px-1 text-sm font-medium">Default values (optional)</legend>
          {names.map((name) => <Field key={name} label={labelFor(name)}>{(p) => <Input {...p} {...register(`defaults.${name}`)} />}</Field>)}
        </fieldset>
      )}
      <Field label="Start page (optional)" error={errors.startUrl}>{(p) => <Input {...p} {...register("startUrl")} type="url" placeholder="https://example.com" />}</Field>
      <Field label="Only visit these sites (optional)" error={errors.allowedDomains?.[0] ?? errors.allowedDomains}>{(p) => <Input {...p} {...register("allowedDomains")} placeholder="example.com" />}</Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
        <Button type="submit" disabled={isSubmitting}>Save workflow</Button>
      </div>
    </form>
  );
}
